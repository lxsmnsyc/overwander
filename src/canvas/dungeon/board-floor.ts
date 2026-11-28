import { BOARD_CELLS, BOARD_CENTER } from '../overworld/board';
import { SPRITE_DIRECTIONS } from '../sprites/sheet';
import Landmark from '../../data/overworld/landmark';
import type { Direction } from '../../data/overworld/dungeon-floors';
import type { DungeonWalk } from '../../game/dungeon/store';
import type { BoardGround } from '../../overworld/board/ground';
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
 */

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
}

/** The world facing a floor direction is, as an index into `SPRITE_DIRECTIONS` */
const WORLD_FACING: Record<Direction, number> = {
  0: SPRITE_DIRECTIONS.indexOf('Up'),
  1: SPRITE_DIRECTIONS.indexOf('Right'),
  2: SPRITE_DIRECTIONS.indexOf('Down'),
  3: SPRITE_DIRECTIONS.indexOf('Left'),
};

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
  const ground: BoardGround = {
    margin: FLOOR_BOARD_MARGIN,
    role: (x, y) => (rock(x, y) ? 'wall' : 'ground'),
    biome: (x, y) => (rock(x, y) ? look.rock : look.ground),
    shelf: () => false,
    road: (x, y) => look.paved && !rock(x, y),
    route: () => false,
    town: () => false,
    level: (x, y) => (rock(x, y) ? 1 : 0),
    seam: () => false,
    bare: (x, y) => rock(x, y),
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
  };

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
  return board;
}
