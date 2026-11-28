import type AleaRNG from '../../core/alea';
import { LEAF_MIN, LEAF_STOP, PLAIN_ROOM, PUZZLE_ROOM } from '../../data/overworld/dungeon-floors';
import type { FloorRoom, Rect } from './floor';

/** A room as the layout placed it: its blocks, and its cells once a row or column may be trimmed. */
export interface PlacedRoom {
  blocks: Rect;
  cells: Rect;
}

export function rollInt(rng: AleaRNG, min: number, max: number): number {
  return min + Math.floor(rng.random() * (max - min + 1));
}

export function shuffle<T>(rng: AleaRNG, list: T[]): T[] {
  for (let at = list.length - 1; at > 0; at--) {
    const swap = Math.floor(rng.random() * (at + 1));
    const kept = list[at];
    list[at] = list[swap];
    list[swap] = kept;
  }
  return list;
}

/** Splits the floor's rectangle of blocks by a binary partition into leaves, each to hold at most one room. */
export function partitionFloor(rng: AleaRNG, width: number, height: number): Rect[] {
  const leaves: Rect[] = [];
  const pending: Rect[] = [{ x: 0, y: 0, w: width, h: height }];

  for (let leaf = pending.pop(); leaf; leaf = pending.pop()) {
    // A small enough leaf may stop early, so some leaves stay big enough for a puzzle room
    const acrossX = leaf.w >= LEAF_MIN * 2;
    const acrossY = leaf.h >= LEAF_MIN * 2;
    const small = leaf.w <= LEAF_STOP && leaf.h <= LEAF_STOP;
    if ((!acrossX && !acrossY) || (small && rng.random() < 0.35)) {
      leaves.push(leaf);
      continue;
    }

    // Cut across the longer side, at a point that leaves both halves at least LEAF_MIN
    const vertical =
      acrossX && (!acrossY || leaf.w > leaf.h || (leaf.w === leaf.h && rng.random() < 0.5));
    if (vertical) {
      const cut = rollInt(rng, LEAF_MIN, leaf.w - LEAF_MIN);
      pending.push({ x: leaf.x, y: leaf.y, w: cut, h: leaf.h });
      pending.push({ x: leaf.x + cut, y: leaf.y, w: leaf.w - cut, h: leaf.h });
    } else {
      const cut = rollInt(rng, LEAF_MIN, leaf.h - LEAF_MIN);
      pending.push({ x: leaf.x, y: leaf.y, w: leaf.w, h: cut });
      pending.push({ x: leaf.x, y: leaf.y + cut, w: leaf.w, h: leaf.h - cut });
    }
  }
  return leaves;
}

/** For each leaf, the leaves that share a stretch of its edge. */
export function findNeighbours(leaves: Rect[]): number[][] {
  const neighbours: number[][] = [];
  for (const _ of leaves) {
    neighbours.push([]);
  }
  for (let a = 0; a < leaves.length; a++) {
    for (let b = a + 1; b < leaves.length; b++) {
      const one = leaves[a];
      const two = leaves[b];
      const overlapY = Math.min(one.y + one.h, two.y + two.h) - Math.max(one.y, two.y);
      const overlapX = Math.min(one.x + one.w, two.x + two.w) - Math.max(one.x, two.x);
      const sideBySide = (one.x + one.w === two.x || two.x + two.w === one.x) && overlapY > 0;
      const stacked = (one.y + one.h === two.y || two.y + two.h === one.y) && overlapX > 0;
      if (sideBySide || stacked) {
        neighbours[a].push(b);
        neighbours[b].push(a);
      }
    }
  }
  return neighbours;
}

/** Whether a leaf has room for the smallest puzzle room and a block of rock round it. */
export function canHoldPuzzle(leaf: Rect): boolean {
  return (leaf.w - 2) * 2 >= PUZZLE_ROOM[0] && (leaf.h - 2) * 2 >= PUZZLE_ROOM[2];
}

/**
 * Places a room inside its leaf, a block of rock clear of every edge. With `fine`, an odd size
 * trims one line of cells off a side; without it, the room is whole blocks.
 */
export function placeRoom(
  rng: AleaRNG,
  leaf: Rect,
  role: FloorRoom['role'],
  fine: boolean,
): PlacedRoom {
  const sizes = role === 'puzzle' ? PUZZLE_ROOM : PLAIN_ROOM;
  const [w, trimX] = rollSide(rng, sizes[0], sizes[1], leaf.w - 2, fine);
  const [h, trimY] = rollSide(rng, sizes[2], sizes[3], leaf.h - 2, fine);
  const bw = (w + trimX) / 2;
  const bh = (h + trimY) / 2;
  const blocks = {
    x: leaf.x + 1 + Math.floor(rng.random() * (leaf.w - 2 - bw + 1)),
    y: leaf.y + 1 + Math.floor(rng.random() * (leaf.h - 2 - bh + 1)),
    w: bw,
    h: bh,
  };

  // A trimmed line comes off either side at random
  const shiftX = trimX > 0 && rng.random() < 0.5 ? 1 : 0;
  const shiftY = trimY > 0 && rng.random() < 0.5 ? 1 : 0;
  const cells = { x: blocks.x * 2 + shiftX, y: blocks.y * 2 + shiftY, w, h };
  return { blocks, cells };
}

/** One side of a room in cells and how many cells were trimmed off its blocks. */
function rollSide(
  rng: AleaRNG,
  min: number,
  max: number,
  blocks: number,
  fine: boolean,
): [number, number] {
  const most = Math.min(max, blocks * 2);
  const size = rollInt(rng, Math.min(min, most), most);
  if (fine && size % 2 === 1) {
    return [size, 1];
  }

  // Whole blocks round up, unless that passes the largest size
  const whole = Math.ceil(size / 2) * 2 > most ? Math.floor(most / 2) * 2 : Math.ceil(size / 2) * 2;
  return [whole, 0];
}
