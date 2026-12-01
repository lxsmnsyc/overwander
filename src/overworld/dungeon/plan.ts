import type AleaRNG from '../../core/alea';
import type { FloorShape } from '../../data/overworld/dungeon-floors';
import type { FloorDoorKind, FloorRoom, Rect } from './floor';
import { type RoomSize, canHoldPuzzle, rollInt, shuffle } from './layout';

/** What a side branch's last room holds. */
export type BranchEnd = 'stash' | 'trainer' | 'key';

/** A room of the plan, standing in one leaf of the partition. Its index is the room's id. */
export interface PlanRoom {
  leaf: number;
  role: FloorRoom['role'];
  /** Puzzle rooms on the main path gate the way on; the one on a branch guards a stash. */
  gate: boolean;
  end: BranchEnd | null;
}

/** A way between two rooms. `a` is the room nearer the entry. */
export interface PlanLink {
  a: number;
  b: number;
  kind: 'path' | 'branch' | 'loop';
  door: FloorDoorKind | null;
  /** For a lock, the room whose key opens it. */
  key: number | null;
}

/** The floor as a graph, before any cell is laid: the main path in order, its branches and loops. */
export interface PathPlan {
  rooms: PlanRoom[];
  links: PlanLink[];
  path: number[];
}

export interface PlanOptions {
  shape: FloorShape;
  /** Puzzle rooms are planned only when the floor has a theme. */
  puzzles: boolean;
  /** Deeper floors add a puzzle room on a branch, guarding a stash. */
  branchPuzzle: boolean;
  /** Room fights that may stand at a branch's end. */
  trainers: number;
  /**
   * Every side branch ends in one of the room fights: no stash or key,
   * and no more branches than `trainers`, the branch puzzle's room included
   */
  trainerEnds?: boolean;
  /** The theme's puzzle room size, when it has its own */
  puzzleSize?: RoomSize;
  /**
   * A leaf kept whole for the theme's large room: the main path runs
   * through it, it holds the floor's one puzzle room, and no branch
   * puzzle is added
   */
  reserved?: number;
}

const FIELD_MOVES: FloorDoorKind[] = ['cut', 'smash', 'surf'];

/** Draws the path plan over the partition's leaves, or null when the leaves cannot fit one. */
export function planFloor(
  rng: AleaRNG,
  leaves: Rect[],
  neighbours: number[][],
  options: PlanOptions,
): PathPlan | null {
  const { shape } = options;
  const length = rollInt(rng, shape.path[0], shape.path[1]);
  const reserved = options.reserved ?? -1;
  const leafPath = findLeafPath(rng, neighbours, length, reserved);
  if (!leafPath) {
    return null;
  }

  // The main path: the entry first, the stairs' guard last, gate puzzles between
  let gates = new Set<number>();
  if (options.puzzles && reserved >= 0) {
    gates.add(leafPath.indexOf(reserved));
  } else if (options.puzzles) {
    gates = pickGates(rng, leaves, leafPath, shape.gates, options.puzzleSize);
  }
  if (options.puzzles && gates.size === 0) {
    return null;
  }
  const rooms: PlanRoom[] = [];
  const links: PlanLink[] = [];
  const path: number[] = [];
  const used = new Set<number>(leafPath);
  for (let index = 0; index < leafPath.length; index++) {
    let role: FloorRoom['role'] = 'plain';
    if (index === 0) {
      role = 'entry';
    } else if (index === leafPath.length - 1) {
      role = 'guard';
    } else if (gates.has(index)) {
      role = 'puzzle';
    }
    rooms.push({ leaf: leafPath[index], role, gate: role === 'puzzle', end: null });
    path.push(index);
    if (index > 0) {
      links.push({ a: index - 1, b: index, kind: 'path', door: null, key: null });
    }
  }

  // A puzzle on a branch guards a stash room behind it
  const hosts: number[] = [];
  for (let index = 0; index < path.length - 1; index++) {
    if (rooms[index].role !== 'puzzle') {
      hosts.push(index);
    }
  }
  // With trainer ends, the room behind the branch puzzle takes one of the fights
  let trainers = options.trainers;
  if (options.branchPuzzle && reserved < 0 && (!options.trainerEnds || trainers > 0)) {
    const before = rooms.length;
    addPuzzleBranch(rng, leaves, neighbours, rooms, links, used, hosts, options.puzzleSize);
    if (options.trainerEnds && rooms.length > before) {
      rooms[rooms.length - 1].end = 'trainer';
      trainers--;
    }
  }

  // One or two loops, between rooms with no gate between them. They take their leaves before
  // the branches do, but are routed after them, since a loop can be left out and a branch cannot.
  const loops: PlanLink[] = [];
  addLoops(rng, neighbours, rooms, loops, path, used);
  if (loops.length === 0) {
    return null;
  }

  // Side branches off the path, each a single room
  const branches: PlanLink[] = [];
  const rolled = rollInt(rng, shape.branches[0], shape.branches[1]);
  const wanted = options.trainerEnds ? Math.min(rolled, trainers) : rolled;
  for (const host of shuffle(rng, [...hosts, ...hosts])) {
    if (branches.length >= wanted) {
      break;
    }
    const leaf = pickFreeNeighbour(rng, neighbours[rooms[host].leaf], used);
    if (leaf < 0) {
      continue;
    }
    used.add(leaf);
    const link: PlanLink = { a: host, b: rooms.length, kind: 'branch', door: null, key: null };
    branches.push(link);
    links.push(link);
    rooms.push({ leaf, role: 'branch', gate: false, end: 'stash' });
  }
  if (options.trainerEnds) {
    fillTrainerEnds(rng, rooms, branches);
  } else {
    fillBranchEnds(rng, rooms, branches, trainers);
  }
  links.push(...loops);
  return { rooms, links, path };
}

/**
 * A simple path of `length` leaves through the neighbour graph, by a depth-first search with a
 * budget. With `through`, the path passes that leaf somewhere between its two ends.
 */
function findLeafPath(
  rng: AleaRNG,
  neighbours: number[][],
  length: number,
  through: number,
): number[] | null {
  let budget = 4000;
  const path: number[] = [];
  const on = new Set<number>();

  function extend(): boolean {
    if (path.length === length) {
      return through < 0 || (on.has(through) && path[0] !== through && path.at(-1) !== through);
    }
    for (const next of shuffle(rng, [...neighbours[path[path.length - 1]]])) {
      if (on.has(next) || --budget < 0) {
        continue;
      }
      path.push(next);
      on.add(next);
      if (extend()) {
        return true;
      }
      path.pop();
      on.delete(next);
    }
    return false;
  }

  for (const start of shuffle(rng, Array.from(neighbours.keys()))) {
    path.push(start);
    on.add(start);
    if (extend()) {
      return path;
    }
    path.pop();
    on.delete(start);
    if (budget < 0) {
      return null;
    }
  }
  return null;
}

/** Path indices for the gate puzzles: never the entry or the guard, never side by side. */
function pickGates(
  rng: AleaRNG,
  leaves: Rect[],
  leafPath: number[],
  wanted: number,
  size?: RoomSize,
): Set<number> {
  const gates = new Set<number>();
  const candidates: number[] = [];
  for (let index = 1; index < leafPath.length - 1; index++) {
    if (canHoldPuzzle(leaves[leafPath[index]], size)) {
      candidates.push(index);
    }
  }
  for (const index of shuffle(rng, candidates)) {
    if (gates.size >= wanted) {
      break;
    }
    if (!gates.has(index - 1) && !gates.has(index + 1)) {
      gates.add(index);
    }
  }
  return gates;
}

function pickFreeNeighbour(rng: AleaRNG, around: number[], used: Set<number>): number {
  for (const leaf of shuffle(rng, [...around])) {
    if (!used.has(leaf)) {
      return leaf;
    }
  }
  return -1;
}

function addPuzzleBranch(
  rng: AleaRNG,
  leaves: Rect[],
  neighbours: number[][],
  rooms: PlanRoom[],
  links: PlanLink[],
  used: Set<number>,
  hosts: number[],
  size?: RoomSize,
): void {
  for (const host of shuffle(rng, [...hosts])) {
    for (const leaf of shuffle(rng, [...neighbours[rooms[host].leaf]])) {
      if (used.has(leaf) || !canHoldPuzzle(leaves[leaf], size)) {
        continue;
      }
      const beyond = pickFreeNeighbour(rng, neighbours[leaf], new Set([...used, leaf]));
      if (beyond < 0) {
        continue;
      }
      used.add(leaf);
      used.add(beyond);
      const puzzle = rooms.length;
      rooms.push({ leaf, role: 'puzzle', gate: false, end: null });
      rooms.push({ leaf: beyond, role: 'branch', gate: false, end: 'stash' });
      links.push({ a: host, b: puzzle, kind: 'branch', door: null, key: null });
      links.push({ a: puzzle, b: puzzle + 1, kind: 'branch', door: null, key: null });
      return;
    }
  }
}

/** Branch ends when every branch holds a fight: a trainer at each, and field-move blocks on some */
function fillTrainerEnds(rng: AleaRNG, rooms: PlanRoom[], branches: PlanLink[]): void {
  for (const link of branches) {
    rooms[link.b].end = 'trainer';
    if (rng.random() < 0.3) {
      link.door = FIELD_MOVES[Math.floor(rng.random() * FIELD_MOVES.length)];
    }
  }
}

/** Branch ends: trainers while the budget lasts, a key for a locked branch, field-move blocks on some stashes. */
function fillBranchEnds(
  rng: AleaRNG,
  rooms: PlanRoom[],
  branches: PlanLink[],
  trainers: number,
): void {
  let left = trainers;
  const stashes: PlanLink[] = [];
  for (const link of branches) {
    if (left > 0 && rng.random() < 0.4) {
      rooms[link.b].end = 'trainer';
      left--;
    } else {
      stashes.push(link);
    }
  }

  // A key on one stash branch opens the lock on another, both on this floor
  let first = 0;
  if (stashes.length >= 2 && rng.random() < 0.5) {
    rooms[stashes[0].b].end = 'key';
    stashes[1].door = 'lock';
    stashes[1].key = stashes[0].b;
    first = 2;
  }

  // Field moves close side branches only, never the main path
  for (const link of stashes.slice(first)) {
    if (rng.random() < 0.3) {
      link.door = FIELD_MOVES[Math.floor(rng.random() * FIELD_MOVES.length)];
    }
  }
}

function addLoops(
  rng: AleaRNG,
  neighbours: number[][],
  rooms: PlanRoom[],
  links: PlanLink[],
  path: number[],
  used: Set<number>,
): void {
  // A loop's two rooms sit in the same stretch between gates, so no loop walks round a gate
  const stretch: number[] = [];
  let gates = 0;
  for (const room of path) {
    if (rooms[room].gate) {
      gates++;
    }
    stretch.push(gates);
  }

  // A loop is a corridor between two path rooms that are not next on the path, or a detour
  // through a free leaf beside both. The guard room keeps one doorway, so its stairs keep their corner.
  const loops: [a: number, b: number, leaf: number][] = [];
  for (let i = 0; i < path.length - 1; i++) {
    const near = new Set(neighbours[rooms[i].leaf]);
    for (let j = i + 1; j < path.length - 1; j++) {
      if (rooms[i].gate || rooms[j].gate || stretch[i] !== stretch[j]) {
        continue;
      }
      if (j > i + 1 && near.has(rooms[j].leaf)) {
        loops.push([i, j, -1]);
      }
      for (const leaf of neighbours[rooms[j].leaf]) {
        if (near.has(leaf) && !used.has(leaf)) {
          loops.push([i, j, leaf]);
        }
      }
    }
  }
  const wanted = rollInt(rng, 1, 2);
  let added = 0;
  for (const [a, b, leaf] of shuffle(rng, loops)) {
    if (added >= wanted) {
      break;
    }
    if (leaf < 0) {
      links.push({ a, b, kind: 'loop', door: null, key: null });
      added++;
      continue;
    }
    if (used.has(leaf)) {
      continue;
    }
    used.add(leaf);
    const detour = rooms.length;
    rooms.push({ leaf, role: 'plain', gate: false, end: null });
    links.push({ a, b: detour, kind: 'loop', door: null, key: null });
    links.push({ a: detour, b, kind: 'loop', door: null, key: null });
    added++;
  }
}
