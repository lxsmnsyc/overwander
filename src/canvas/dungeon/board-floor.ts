import { BOARD_CELLS, BOARD_CENTER } from '../overworld/board';
import { SPRITE_DIRECTIONS } from '../sprites/sheet';
import Biome from '../../data/ids/biome';
import Decoration from '../../data/overworld/decoration';
import Landmark from '../../data/overworld/landmark';
import { type Direction, moveCell, turnBack } from '../../data/overworld/dungeon-floors';
import { DungeonKind } from '../../model/dungeon-record';
import { findKeyPartner, getPartnerNpc } from '../../overworld/npcs/partners';
import type { DungeonWalk } from '../../game/dungeon/store';
import type { BoardGround } from '../../overworld/board/ground';
import { PuzzleTheme } from '../../overworld/dungeon/puzzles/index';
import {
  isBarrierShut,
  readBoulderRoom,
  readBoulderState,
} from '../../overworld/dungeon/puzzles/boulders';
import { type BoulderMarkLook, findBoulderMark } from './painters/boulders';
import { readLedgeGround } from '../../overworld/dungeon/puzzles/ledges';
import { type FloorLook, getFoeSheet, isRock } from './look';

/**
 * A dungeon floor as the board's own chunk view draws it: the same
 * props a world chunk hands `ChunkCanvas`, read off the walk instead of
 * the world.
 *
 * The ground is the cave layer's rule. A floor cell is cave ground in
 * the look's country, paved where the look is. A rock cell is a `wall`
 * a level up and bare, so the terrain sheet rings it with its cliff, the
 * laid-back board stands the ring up as a face from the floor to the
 * rock's top, and floor meets wall through the ring's edge tiles as a
 * cave passage does. Off the grid is rock.
 *
 * What stands on the floor goes through the board's landmarks: the
 * stairs and the entry are cave mouths, a stash is an item cache (dug
 * once it is had), and each foe still standing is a trainer in its own
 * coat, facing the way the floor says. A beaten foe is left out: it no
 * longer stands in anybody's way.
 *
 * What a puzzle room stands up goes through the terrain too, never as a
 * picture laid over it. A ledge room's trench is ground half a level
 * down in another country's earth, so its rims are the sheet's cliffs,
 * its edge is the sheet's blend, and its ramps are seams the board draws
 * as slopes. A boulder is the board's own scenery, standing
 * where the walker's state puts it, so it sorts behind walls and people
 * and takes the board's light. A boulder room's holes, switches and
 * barriers are marks laid into the floor itself, under everything that
 * stands, each inside its own cell.
 */

/**
 * How far a ledge drops, in terrace levels. Half a level, so a ledge's
 * cliff stands half as tall as the rock walls and reads as a lip in the
 * floor rather than as another wall
 */
const LEDGE_DROP = 0.5;

/** Cells of ground read past the board's edge, as the world's window reads them */
export const FLOOR_BOARD_MARGIN = 4;

/**
 * Where on the board's own coordinates each floor is laid, far from any
 * world cell and from every other floor. The board's scene keeps the
 * ground it built by those coordinates, so two floors laid at the same
 * cells would show each other's rock
 */
const FLOOR_PLACE = -10_000_000;
const FLOOR_STRIDE = 10_000;
const placed = new Map<string, number>();

/** The column a floor is laid at, the same for as long as the page lives */
function findFloorPlace(id: string): number {
  let place = placed.get(id);

  if (place == null) {
    place = FLOOR_PLACE - placed.size * FLOOR_STRIDE;
    placed.set(id, place);
  }
  return place;
}

export interface FloorBoard {
  /** The player's cell as the board places it, which it chases at walking pace */
  at: [number, number];
  /** The board's cell 0, as the board places it */
  origin: [number, number];
  /** What to take off a board coordinate to read it as a floor cell */
  place: number;
  ground: BoardGround;
  landmarks: Map<number, Landmark>;
  /** A foe's coat by board cell */
  coats: Map<number, string>;
  /** Which way each foe faces, as an index of `SPRITE_DIRECTIONS` in the world */
  facings: Map<number, number>;
  /** Stashes already had, which draw as an emptied cache */
  dug: Set<number>;
  /** The board cell of each foe, for marking one that calls out */
  foes: Map<string, number>;
  /** The boulders in the puzzle rooms, as scenery by board cell */
  decorations: Map<number, Decoration>;
}

/** The world facing a floor direction is, as an index into `SPRITE_DIRECTIONS` */
const WORLD_FACING: Record<Direction, number> = {
  0: SPRITE_DIRECTIONS.indexOf('Up'),
  1: SPRITE_DIRECTIONS.indexOf('Right'),
  2: SPRITE_DIRECTIONS.indexOf('Down'),
  3: SPRITE_DIRECTIONS.indexOf('Left'),
};

/**
 * How each hole, switch and barrier of the boulder rooms shows now: the
 * walker's state in the room they stand in, how it was built in the rest.
 * Named as a whole, so the board repaints its floor when one changes
 */
function readBoulderMarks(walk: DungeonWalk): {
  looks: Map<number, BoulderMarkLook>;
  name: string;
} {
  const looks = new Map<number, BoulderMarkLook>();
  const names: string[] = [];

  for (const [index, puzzle] of walk.floor.puzzles.entries()) {
    if (puzzle.theme !== PuzzleTheme.Boulders || puzzle.built.extra == null) {
      continue;
    }

    const layout = readBoulderRoom(puzzle.built);
    const state = readBoulderState(
      puzzle.built,
      walk.puzzle?.index === index ? walk.puzzle.state : null,
    );
    const shut = isBarrierShut(layout, state.boulders);

    for (const pit of layout.pits) {
      looks.set(pit, state.filled.includes(pit) ? 'pit-filled' : 'pit');
    }
    const pressed: number[] = [];

    for (const held of layout.switches) {
      const down = state.boulders.includes(held);

      looks.set(held, down ? 'switch-held' : 'switch');
      if (down) {
        pressed.push(held);
      }
    }
    for (const barrier of layout.barriers) {
      looks.set(barrier, shut ? 'barrier-shut' : 'barrier-open');
    }
    names.push(`${index}:${state.filled.join(',')}:${pressed.join(',')}:${shut ? 's' : 'o'}`);
  }
  return { looks, name: names.join('|') };
}

/** Read a walk into what the board draws */
export function readFloorBoard(walk: DungeonWalk, look: FloorLook): FloorBoard {
  const { floor } = walk;
  const atX = walk.cell % floor.width;
  const atY = Math.floor(walk.cell / floor.width);
  const originX = atX - BOARD_CENTER;
  const originY = atY - BOARD_CENTER;
  /** A board cell's index for a floor cell, or null off the board */
  const seatOf = (cell: number): number | null => {
    const x = (cell % floor.width) - originX;
    const y = Math.floor(cell / floor.width) - originY;

    return x < 0 || y < 0 || x >= BOARD_CELLS || y >= BOARD_CELLS ? null : y * BOARD_CELLS + x;
  };
  const rock = (x: number, y: number): boolean => isRock(floor, originX + x, originY + y);
  // A board cell's floor cell; off the grid it is rock, which nothing below asks about
  const cellAt = (x: number, y: number): number => (originY + y) * floor.width + originX + x;
  const terraces = readLedgeGround(floor);
  // A trench floor is another country's ground, so the sheet blends its edge and it reads as low ground
  const trench = look.ground === Biome.Volcano ? Biome.Mountain : Biome.Volcano;
  const marks = readBoulderMarks(walk);
  const ground: BoardGround = {
    margin: FLOOR_BOARD_MARGIN,
    role: (x, y) => (rock(x, y) ? 'wall' : 'ground'),
    biome: (x, y) => {
      if (rock(x, y)) {
        return look.rock;
      }
      return terraces.levels.has(cellAt(x, y)) ? trench : look.ground;
    },
    shelf: () => false,
    road: (x, y) => look.paved && !rock(x, y),
    route: () => false,
    town: () => false,
    level: (x, y) => (rock(x, y) ? 1 : (terraces.levels.get(cellAt(x, y)) ?? 0) * LEDGE_DROP),
    seam: (x, y) => !rock(x, y) && terraces.ramps.has(cellAt(x, y)),
    bare: (x, y) => rock(x, y),
    mark: (x, y) => {
      const mark = rock(x, y) ? undefined : marks.looks.get(cellAt(x, y));

      return mark == null ? null : findBoulderMark(mark);
    },
    marks: marks.name,
  };
  const place = findFloorPlace(floor.id);
  const board: FloorBoard = {
    at: [place + atX, atY],
    origin: [place + originX, originY],
    place,
    ground,
    landmarks: new Map(),
    coats: new Map(),
    facings: new Map(),
    dug: new Set(),
    foes: new Map(),
    decorations: new Map(),
  };

  // Each boulder where the walker's pushes left it, or where it starts in a room they are not in
  for (const [index, puzzle] of floor.puzzles.entries()) {
    if (puzzle.theme !== PuzzleTheme.Boulders || puzzle.built.extra == null) {
      continue;
    }

    const state = walk.puzzle?.index === index ? walk.puzzle.state : null;

    for (const boulder of readBoulderState(puzzle.built, state).boulders) {
      const seat = seatOf(boulder);

      if (seat != null) {
        board.decorations.set(seat, Decoration.LooseBoulder);
      }
    }
  }

  for (const cell of [floor.entry, floor.stairs]) {
    const seat = cell == null ? null : seatOf(cell);

    if (seat != null) {
      board.landmarks.set(seat, Landmark.CaveMouth);
    }
  }
  for (const stash of floor.stashes) {
    const seat = seatOf(stash.cell);

    if (seat != null) {
      board.landmarks.set(seat, Landmark.ItemCache);
      if (walk.claimed.has(stash.id)) {
        board.dug.add(seat);
      }
    }
  }
  for (const foe of floor.foes) {
    const seat = seatOf(foe.cell);

    if (seat != null && !walk.beaten.has(foe.id)) {
      board.landmarks.set(seat, Landmark.Trainer);
      board.coats.set(seat, getFoeSheet(walk.run.ref.kind, floor, foe));
      board.facings.set(seat, WORLD_FACING[foe.facing]);
      board.foes.set(foe.id, seat);
    }
  }
  placePartner(walk, board, seatOf);
  return board;
}

/**
 * The Companion Trail's partner, one step behind the player and facing
 * the way they face, so the two walk the trail together. Left out where
 * that cell is rock, off the grid, or taken by a foe or a landmark
 */
function placePartner(
  walk: DungeonWalk,
  board: FloorBoard,
  seatOf: (cell: number) => number | null,
): void {
  const { floor, run } = walk;

  if (run.ref.kind !== DungeonKind.CompanionTrail) {
    return;
  }

  // The gate's own partner, which the server checked the run was opened with
  const partner = findKeyPartner(run.ref.key);

  if (partner == null) {
    return;
  }

  // The cell behind, on the same row or column: a step back that wraps a row is no step
  const behind = moveCell(walk.cell, turnBack(walk.facing), floor.width);
  const sameRow = Math.floor(behind / floor.width) === Math.floor(walk.cell / floor.width);
  const straight = walk.facing === 0 || walk.facing === 2 || sameRow;
  const x = behind % floor.width;
  const y = Math.floor(behind / floor.width);
  const seat = behind < 0 || !straight || isRock(floor, x, y) ? null : seatOf(behind);

  if (seat == null || board.landmarks.has(seat)) {
    return;
  }
  board.landmarks.set(seat, Landmark.Trainer);
  board.coats.set(seat, getPartnerNpc(partner).sheet);
  board.facings.set(seat, WORLD_FACING[walk.facing]);
}
