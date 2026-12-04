import { BOARD_CELLS, BOARD_CENTER } from '../overworld/board';
import type { SpawnCoat } from '../overworld/scenery';
import { SPRITE_DIRECTIONS } from '../sprites/sheet';
import Decoration from '../../data/overworld/decoration';
import Landmark from '../../data/overworld/landmark';
import { type Direction, FloorTile, isTile } from '../../data/overworld/dungeon-floors';
import { DungeonKind } from '../../model/dungeon-record';
import type { Species } from '../../data/ids/species';
import { findKeyBiome, findLairLegend, rollLairHorde } from '../../overworld/dungeon/lair';
import { findKeyPartner, getPartnerNpc } from '../../overworld/npcs/partners';
import type { DungeonWalk } from '../../game/dungeon/store';
import { findPuzzleAt, readRoomState } from '../../game/dungeon/rules';
import type { MotionPose, MotionView } from '../../game/dungeon/motion';
import type { BoardGround, BoardSolid, CellMark } from '../../overworld/board/ground';
import { isBlockKind, mapDoorCells } from '../../overworld/dungeon/doors/index';
import type { Floor, FloorDoor, FloorFoe } from '../../overworld/dungeon/floor';
import type { FloorSkin } from './skins';
import { PuzzleTheme } from '../../overworld/dungeon/puzzles/index';
import {
  isBarrierShut,
  readBoulderRoom,
  readBoulderState,
} from '../../overworld/dungeon/puzzles/boulders';
import { type BoulderMarkLook, findBoulderMark } from './painters/boulders';
import { findBarrierMark, findButtonMark } from './painters/barriers';
import { findArrowMark, findSpinnerMark, findStopMark } from './painters/conveyors';
import { type FlightPart, findFlightMark, findMatMark } from './painters/flight';
import { findStairMark, findStairSolid } from './painters/stairs';
import readPeakLevels from './peak';
import { type ColumnSide, findColumnSolid } from './painters/columns';
import { UPRIGHT_EXTRA } from '../overworld/terrain-cell';
import { findLedgeMark } from './painters/ledges';
import {
  LEDGE_DROP,
  readLedgeCells,
  readLedgeCorner,
} from '../../overworld/dungeon/puzzles/ledges';
import { findCurrentMark, findSandbarMark } from './painters/currents';
import { findCrackedMark } from './painters/cracked';
import { type DoorLook, findDoorMark, findKeyMark } from './painters/doors';
import { findPadMark } from './painters/pads';
import { findIceMark } from './painters/ice';
import { readBarrierState } from '../../overworld/dungeon/puzzles/barriers';
import {
  readLaneDirection,
  readSpinnerFacing,
  readSpinnerTurns,
} from '../../overworld/dungeon/puzzles/conveyors';
import { isExitOpen, readCrackedState } from '../../overworld/dungeon/puzzles/cracked';
import { findClueRocks } from '../../overworld/dungeon/puzzles/clues';
import { readApproachLevels, readApproachWalls } from '../../overworld/dungeon/approach';
import { readStoneRoom, readStoneState } from '../../overworld/dungeon/puzzles/stones';
import { type FloorLook, getFoeSheet, isRock, readSkinAt } from './look';
import readRunner from './runner';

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
 * The stairs and the entry are set into the wall north of them: marks on
 * the floor cell (the steps) and on the rock's face (the opening), so the
 * rock's texture runs round it. What stands on the floor goes through the
 * board's landmarks: a stash is an item cache (dug
 * once it is had), and each foe still standing is a trainer in its own
 * coat, facing the way the floor says. A Companion Trail's partner is
 * handed over as the board's follower rather than stood on a cell. A beaten foe is left out: it no
 * longer stands in anybody's way.
 *
 * What a puzzle room stands up goes through the terrain too, never as a
 * picture laid over it. A ledge room's planks, void and ramps are marks laid
 * into the floor by the ledge painter. A boulder is the board's own scenery, standing
 * where the walker's state puts it, so it sorts behind walls and people
 * and takes the board's light. A boulder room's holes, switches and
 * barriers are marks laid into the floor itself, under everything that
 * stands, each inside its own cell.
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

/** Who leads each lair foe, kept for the run, since the board is read at every step */
const LAIR_LEADS = new Map<string, Species | null>();

/**
 * Who stands in a lair foe's cell: the lair's legendary for the one at
 * the end, the species that leads the horde for the rest. Null at any
 * other kind of dungeon, where foes are trainers
 */
function readLairLead(walk: DungeonWalk, foe: FloorFoe): Species | null {
  const { run } = walk;

  if (run.ref.kind !== DungeonKind.Lair) {
    return null;
  }

  const id = `${run.seedKey}:${foe.id}`;

  if (!LAIR_LEADS.has(id)) {
    const biome = findKeyBiome(run.ref.key, run.ref.windowAt);
    let lead: Species | null = null;

    if (foe.tier === 'boss') {
      lead = findLairLegend(run.ref.key, run.ref.windowAt);
    } else if (biome != null) {
      lead = rollLairHorde(biome, run.seedKey, foe, run.floor)[0]?.[0] ?? null;
    }

    LAIR_LEADS.set(id, lead);
  }
  return LAIR_LEADS.get(id) ?? null;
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
  /** The wild pokemon standing in a lair foe's place, by board cell */
  spawns: Map<number, SpawnCoat>;
  /** Which way each foe faces, as an index of `SPRITE_DIRECTIONS` in the world */
  facings: Map<number, number>;
  /** Stashes already had, which draw as an emptied cache */
  dug: Set<number>;
  /** The board cell of each foe, for marking one that calls out */
  foes: Map<string, number>;
  /** The boulders in the puzzle rooms, as scenery by board cell */
  decorations: Map<number, Decoration>;
  /** The partner walking behind the player, in the board's cells, on a Companion Trail only */
  follower: { at: [number, number]; sheet: string } | null;
  /** How the walker is drawn while a slide, a push or a hop plays, or null for walking */
  pose: MotionPose | null;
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
    // A stone room's holes are the boulder rooms' pits, open or filled
    if (puzzle.theme === PuzzleTheme.Stones && puzzle.built.extra != null) {
      const stones = readStoneState(puzzle.built, readRoomState(walk, index));

      for (const hole of readStoneRoom(puzzle.built).holes) {
        looks.set(hole, stones.filled.includes(hole) ? 'pit-filled' : 'pit');
      }
      names.push(`${index}:${stones.filled.join(',')}`);
      continue;
    }
    if (puzzle.theme !== PuzzleTheme.Boulders || puzzle.built.extra == null) {
      continue;
    }

    const layout = readBoulderRoom(puzzle.built);
    const state = readBoulderState(puzzle.built, readRoomState(walk, index));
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

/**
 * The thin ice tiles that are broken now, in every thin ice room as this
 * visit has left it (a room not walked is whole), and the exit doorways
 * of thin ice rooms still shut: every room's whose tiles have not all
 * cracked. Named as a whole, so the board repaints its floor when a tile
 * breaks or an exit opens
 */
function readBrokenTiles(walk: DungeonWalk): {
  broken: Set<number>;
  sealed: Set<number>;
  name: string;
} {
  const broken = new Set<number>();
  const sealed = new Set<number>();
  const names: string[] = [];

  for (const [index, puzzle] of walk.floor.puzzles.entries()) {
    if (puzzle.theme !== PuzzleTheme.Cracked) {
      continue;
    }

    const state = readRoomState(walk, index);
    const cracked = state == null ? [] : readCrackedState(state).broken;

    for (const cell of cracked) {
      broken.add(cell);
    }
    if (!isExitOpen(puzzle.built, [...cracked])) {
      sealed.add(puzzle.built.room.exit);
    }
    if (cracked.length > 0) {
      names.push(`${index}:${cracked.join(',')}`);
    }
  }
  if (broken.size === 0 && sealed.size === 0) {
    return { broken, sealed, name: '' };
  }
  return { broken, sealed, name: `c${names.join('|')}:${[...sealed].join(',')}` };
}

/**
 * Which barrier set stands open in each barrier room, by room index: the
 * walker's room as they have left it, every other room as it was built.
 * Named as a whole, so the board repaints its floor when a switch flips
 */
function readOpenBarriers(walk: DungeonWalk): { open: Map<number, 0 | 1>; name: string } {
  const open = new Map<number, 0 | 1>();
  const names: string[] = [];

  for (const [index, puzzle] of walk.floor.puzzles.entries()) {
    if (puzzle.theme !== PuzzleTheme.Barriers) {
      continue;
    }

    const held = readBarrierState(readRoomState(walk, index)).open;

    open.set(index, held);
    names.push(`${index}:${held}`);
  }
  return { open, name: names.length === 0 ? '' : `b${names.join(',')}` };
}

/**
 * The turn code of each conveyor room's spinners, by room index: the walker's room as they have
 * turned them, every other room as it was built. Named as a whole, so the board repaints its
 * floor when a spinner turns
 */
function readSpinnerRooms(walk: DungeonWalk): { turns: Map<number, number>; name: string } {
  const turns = new Map<number, number>();
  const names: string[] = [];

  for (const [index, puzzle] of walk.floor.puzzles.entries()) {
    if (puzzle.theme !== PuzzleTheme.Conveyors) {
      continue;
    }

    const held = readSpinnerTurns(readRoomState(walk, index));

    turns.set(index, held);
    if (held !== 0) {
      names.push(`${index}:${held}`);
    }
  }
  return { turns, name: names.length === 0 ? '' : `s${names.join(',')}` };
}

/**
 * The mark of a door or key at a cell, or null for a cell that holds neither: a lock shut or
 * open, a block the party has not cleared, a key not yet picked up. A cleared block draws nothing
 */
function findDoorLook(walk: DungeonWalk, door: FloorDoor | undefined): CellMark | null {
  if (door == null) {
    return null;
  }
  if (door.kind === 'key') {
    return door.pair != null && walk.keys.has(door.pair) ? null : findKeyMark();
  }
  if (door.kind === 'lock') {
    const look: DoorLook = walk.keys.has(door.id) ? 'unlocked' : 'lock';

    return findDoorMark(look);
  }
  if (isBlockKind(door.kind)) {
    return walk.fieldMoves.has(door.kind) ? null : findDoorMark(door.kind);
  }
  return null;
}

/** Which part of a flight each of its cells is, by cell: the lit edge, the middle or the shaded edge */
function mapFlightCells(floor: Floor): Map<number, FlightPart> {
  const at = new Map<number, FlightPart>();

  for (const flight of floor.flights ?? []) {
    for (let row = 0; row < flight.h; row++) {
      for (let column = 0; column < flight.w; column++) {
        let part: FlightPart = 'mid';

        if (column === 0) {
          part = 'left';
        } else if (column === flight.w - 1) {
          part = 'right';
        }

        at.set((flight.y + row) * floor.width + flight.x + column, part);
      }
    }
  }
  return at;
}

/** The mark of a hideout room's tile at a cell, or null for any other cell */
function findPuzzleMark(
  floor: Floor,
  cell: number,
  open: ReadonlyMap<number, 0 | 1>,
  turns: ReadonlyMap<number, number>,
): CellMark | null {
  if (isTile(floor.tiles, cell, FloorTile.Pad)) {
    return findPadMark();
  }
  const isButtonA = isTile(floor.tiles, cell, FloorTile.ButtonA);

  if (isButtonA || isTile(floor.tiles, cell, FloorTile.ButtonB)) {
    const room = findPuzzleAt(floor, cell);
    const set = isButtonA ? 0 : 1;

    return room < 0
      ? null
      : findButtonMark(set === 0 ? 'a' : 'b', open.get(room) === set ? 'pressed' : 'live');
  }
  if (isTile(floor.tiles, cell, FloorTile.Stop)) {
    return findStopMark();
  }
  if (isTile(floor.tiles, cell, FloorTile.Sandbar)) {
    return findSandbarMark();
  }
  if (isTile(floor.tiles, cell, FloorTile.Current)) {
    const room = findPuzzleAt(floor, cell);
    const way = room < 0 ? null : readLaneDirection(floor.puzzles[room].built, cell);

    return way == null ? null : findCurrentMark(way);
  }
  if (isTile(floor.tiles, cell, FloorTile.Spinner)) {
    const room = findPuzzleAt(floor, cell);
    const way =
      room < 0 ? null : readSpinnerFacing(floor.puzzles[room].built, cell, turns.get(room) ?? 0);

    return way == null ? null : findSpinnerMark(way);
  }

  const isArrow = isTile(floor.tiles, cell, FloorTile.Arrow);
  const isBarrierA = isTile(floor.tiles, cell, FloorTile.BarrierA);

  if (!isArrow && !isBarrierA && !isTile(floor.tiles, cell, FloorTile.BarrierB)) {
    return null;
  }

  const index = findPuzzleAt(floor, cell);

  if (index < 0) {
    return null;
  }
  if (isArrow) {
    const way = readLaneDirection(floor.puzzles[index].built, cell);

    return way == null ? null : findArrowMark(way);
  }

  const set = isBarrierA ? 0 : 1;

  return findBarrierMark(set === 0 ? 'a' : 'b', open.get(index) === set ? 'open' : 'shut');
}

/**
 * Read a walk into what the board draws. While a motion plays (`shown`),
 * the walker is drawn on the cell it has got to, a pushed piece where it
 * has slid to, and a tile that is cracking whole: the walk itself is the
 * rules' answer and does not change
 */
export function readFloorBoard(
  walk: DungeonWalk,
  look: FloorLook,
  shown: MotionView | null = null,
): FloorBoard {
  const { floor } = walk;
  const standing = shown?.cell ?? walk.cell;
  const atX = standing % floor.width;
  const atY = Math.floor(standing / floor.width);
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
  const marks = readBoulderMarks(walk);
  const ledgeLooks = readLedgeCells(floor);
  const cracks = readBrokenTiles(walk);

  // A tile still cracking stands whole until it gives way
  if (shown != null && shown.cracking.size > 0) {
    for (const held of shown.cracking) {
      cracks.broken.delete(held);
    }
    cracks.name += `w${[...shown.cracking].join(',')}`;
  }
  const barriers = readOpenBarriers(walk);
  const spinners = readSpinnerRooms(walk);
  const doorAt = mapDoorCells(floor.doors);
  // What the keys picked up and the blocks cleared have opened, named so the floor repaints
  const unsealed: string[] = [];

  for (const door of floor.doors) {
    if (door.kind === 'seal' && door.pair != null && walk.beaten.has(door.pair)) {
      unsealed.push(door.id);
    }
  }

  const opened = `d${[...walk.keys].sort().join(',')}:${[...walk.fieldMoves].sort().join(',')}:${unsealed.join(',')}`;
  const { skin } = look;
  // The look of a floor row, which a floor of several halls changes from one hall to the next
  const skinAt = (y: number): FloorSkin | null => readSkinAt(look, floor, originY + y);
  // A hall's carpet, which the board draws as paving; any other floor is paved as its look says
  const runner = skin?.spec.carpet == null ? null : readRunner(floor);
  const flightAt = mapFlightCells(floor);
  // The rows of a floor of flights climb: each stands a level higher than the one south of it
  const climb = (floor.flights?.length ?? 0) > 0 ? readApproachLevels(floor) : null;
  // The walls of a climb: flat-topped beside each hall and the flight above it
  const climbWalls = climb == null ? null : readApproachWalls(floor);
  // Under the open sky a climb stands on a mountain, its last hall the peak
  const mountain =
    climb != null && skin?.spec.outdoors === true ? readPeakLevels(floor, climb) : null;
  // The window a stair is cut through in the wall north of the way in or the way on
  const findWallStair = (x: number, y: number): CellMark | null => {
    if (!rock(x, y) || rock(x, y + 1)) {
      return null;
    }

    const front = cellAt(x, y + 1);

    if (front === floor.entry) {
      return findStairMark('up-wall', skinAt(y + 1)?.spec.stair);
    }
    return front === floor.stairs ? findStairMark('down-wall', skinAt(y + 1)?.spec.stair) : null;
  };
  // A doorway's flight runs back through up to three cells of rock, the wall's own and those behind
  const findReach = (x: number, y: number): number => {
    let reach = 1;

    while (reach < 3 && rock(x, y - reach)) {
      reach++;
    }
    return reach;
  };
  // An upright wall's flight is behind a doorway cut in its face
  const findDoorway = (x: number, y: number): CellMark | null =>
    findWallStair(x, y) == null ? null : findStairMark('doorway', skinAt(y + 1)?.spec.stair);
  const ground: BoardGround = {
    margin: FLOOR_BOARD_MARGIN,
    role: (x, y) => (rock(x, y) ? 'wall' : 'ground'),
    terrain:
      skin == null
        ? undefined
        : (x, y) => {
            const here = skinAt(y) ?? skin;

            if (rock(x, y)) {
              return here.rock;
            }
            return here.ground;
          },
    biome: (x, y) => {
      if (rock(x, y)) {
        return look.rock;
      }
      return look.ground;
    },
    shelf: () => false,
    road: (x, y) => !rock(x, y) && (runner == null ? look.paved : runner.has(cellAt(x, y))),
    route: () => false,
    town: () => false,
    level: (x, y) => {
      if (mountain != null) {
        return mountain(originX + x, originY + y);
      }
      if (climb != null && climbWalls != null) {
        const fx = originX + x;
        const fy = originY + y;

        // Past the floor's own walls the ground falls away, so nothing out there stands a face
        if (fx < 0 || fy < 0 || fx >= floor.width || fy >= floor.height) {
          return 0;
        }
        return rock(x, y) ? climbWalls[fy] : climb[fy];
      }
      // A ledge room's void lies deep and a ramp rises over the planks
      const ledge = ledgeLooks.get(cellAt(x, y));

      if (ledge?.kind === 'void') {
        return -LEDGE_DROP;
      }
      if (ledge?.kind === 'ramp') {
        return ledge.rise;
      }
      return rock(x, y) ? 1 : 0;
    },
    corner: (x, y) => readLedgeCorner(floor, originX + x, originY + y),
    upright: (x, y) => rock(x, y) && (skinAt(y) ?? skin)?.spec.upright === true,
    // A flight is a face with a way through: drawn as a slope, never as a cliff
    seam: (x, y) => !rock(x, y) && flightAt.has(cellAt(x, y)),
    bare: (x, y) => rock(x, y),
    // An upright wall's stair window is cut in its face, which stands apart from its tile
    faceMark: (x, y) => findDoorway(x, y),
    // The rock a doorway's flight runs back through draws its top, to roof the flight
    covered: (x, y) => {
      // Under the open sky the mountain's whole mass shows its top, not only the rim by the floor
      if (rock(x, y) && (skinAt(y) ?? skin)?.spec.outdoors === true) {
        return true;
      }
      for (let back = 1; back < 3; back++) {
        if (!rock(x, y + back)) {
          return false;
        }
        if (ground.upright?.(x, y + back) === true && findWallStair(x, y + back) != null) {
          return true;
        }
      }
      return false;
    },
    mark: (x, y, laidBack) => {
      if (rock(x, y)) {
        // The opening in the face of the wall a stair is set into, on the laid-back board only
        return !laidBack || ground.upright?.(x, y) === true ? null : findWallStair(x, y);
      }

      const cell = cellAt(x, y);

      // A floor of flights is walked in from the south end of its first hall, over a doormat the
      // width of the carpet
      if (climb != null && cell >= floor.entry - 1 && cell <= floor.entry + 1) {
        let part: FlightPart = 'mid';

        if (cell < floor.entry) {
          part = 'left';
        } else if (cell > floor.entry) {
          part = 'right';
        }
        return findMatMark(part, skinAt(y)?.spec.stair);
      }
      // The laid-back board stands the flight in the wall as geometry; the flat one draws it on the floor
      if (cell === floor.entry && climb == null) {
        return laidBack ? null : findStairMark('up-floor', skinAt(y)?.spec.stair);
      }
      if (cell === floor.stairs) {
        return laidBack ? null : findStairMark('down-floor', skinAt(y)?.spec.stair);
      }
      // A grand staircase's steps, with the seal across its foot drawn over them while that is shut
      const step = flightAt.get(cell);

      if (step != null) {
        const seal = doorAt.get(cell);
        const shut = seal?.kind === 'seal' && seal.pair != null && !walk.beaten.has(seal.pair);

        return findFlightMark(step, skinAt(y)?.spec.stair, shut);
      }
      const ledge = ledgeLooks.get(cell);

      if (ledge != null) {
        return findLedgeMark(ledge, skinAt(y)?.spec.stair ?? null);
      }
      const mark = marks.looks.get(cell);

      if (mark != null) {
        return findBoulderMark(mark);
      }
      if (isTile(floor.tiles, cell, FloorTile.Ice)) {
        return findIceMark();
      }
      if (isTile(floor.tiles, cell, FloorTile.Cracked)) {
        return findCrackedMark(cracks.broken.has(cell) ? 'broken' : 'whole');
      }
      if (cracks.sealed.has(cell)) {
        return findCrackedMark('sealed');
      }
      return (
        findDoorLook(walk, doorAt.get(cell)) ??
        findPuzzleMark(floor, cell, barriers.open, spinners.turns)
      );
    },
    marks: `${marks.name}${cracks.name}${barriers.name}${spinners.name}${opened}`,
  };
  // The flights standing in the wall north of the way in and the way on
  const solids: BoardSolid[] = [];

  for (const [cell, up] of [
    [floor.entry, true],
    [floor.stairs, false],
  ] as const) {
    if ((up && climb != null) || cell == null) {
      continue;
    }

    const bx = (cell % floor.width) - originX;
    const by = Math.floor(cell / floor.width) - originY;

    if (bx < 0 || by < 1 || bx >= BOARD_CELLS || by > BOARD_CELLS || !rock(bx, by - 1)) {
      continue;
    }
    solids.push(
      findStairSolid(up, skinAt(by)?.spec.stair ?? null, {
        x: bx,
        y: by - 1,
        base: ground.level(bx, by) * 2,
        // An upright wall stands taller than its level, and its flight climbs all of it
        rise:
          (Math.min(4, Math.max(1, ground.level(bx, by - 1) - ground.level(bx, by))) +
            (ground.upright?.(bx, by - 1) === true ? UPRIGHT_EXTRA : 0)) *
          2,
        upright: ground.upright?.(bx, by - 1) === true,
        reach: findReach(bx, by - 1),
      }),
    );
  }
  // A hall's columns, standing out of its walls along every straight run
  placeColumns(solids, {
    rock,
    level: ground.level,
    skinAt,
    floorX: (x) => originX + x,
    floorY: (y) => originY + y,
  });
  ground.solids = solids;
  const place = findFloorPlace(floor.id);
  const board: FloorBoard = {
    at: [place + atX, atY],
    origin: [place + originX, originY],
    place,
    ground,
    landmarks: new Map(),
    coats: new Map(),
    spawns: new Map(),
    facings: new Map(),
    dug: new Set(),
    foes: new Map(),
    decorations: new Map(),
    follower: null,
    pose: shown?.pose ?? null,
  };

  // Each boulder where the walker's pushes left it, or where it starts in a room they are not in
  for (const [index, puzzle] of floor.puzzles.entries()) {
    if (puzzle.built.extra == null) {
      continue;
    }

    const state = readRoomState(walk, index);

    // A stone is a loose boulder wherever the walker's pushes left it
    if (puzzle.theme === PuzzleTheme.Stones) {
      for (const stone of readStoneState(puzzle.built, state).stones) {
        const seat = seatOf(stone);

        if (seat != null) {
          board.decorations.set(seat, Decoration.LooseBoulder);
        }
      }
      continue;
    }
    // A clue room's rocks never move: each stays a loose boulder where the room was drawn
    if (puzzle.theme === PuzzleTheme.Clues) {
      for (const cell of findClueRocks(puzzle.built)) {
        const seat = seatOf(cell);

        if (seat != null) {
          board.decorations.set(seat, Decoration.LooseBoulder);
        }
      }
      continue;
    }
    if (puzzle.theme !== PuzzleTheme.Boulders) {
      continue;
    }
    for (const boulder of readBoulderState(puzzle.built, state).boulders) {
      const seat = seatOf(boulder);

      if (seat != null) {
        board.decorations.set(seat, Decoration.LooseBoulder);
      }
    }
  }

  // A pushed piece is where it has slid to, and not yet where the rules left it
  if (shown?.piece != null) {
    const resting = seatOf(shown.piece.hide);
    const sliding = shown.piece.cell == null ? null : seatOf(shown.piece.cell);

    if (resting != null) {
      board.decorations.delete(resting);
    }
    if (sliding != null) {
      board.decorations.set(sliding, Decoration.LooseBoulder);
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
      const lead = readLairLead(walk, foe);

      // A lair's foes are wild: the horde's lead, or the legendary, stands in the foe's cell
      if (lead != null) {
        board.spawns.set(seat, {
          id: foe.id,
          species: lead,
          shiny: false,
          female: false,
          featured: false,
          rank: foe.tier === 'boss' ? 'legendary' : null,
        });
        board.foes.set(foe.id, seat);
        continue;
      }
      board.landmarks.set(seat, Landmark.Trainer);
      board.coats.set(seat, getFoeSheet(walk.run.ref.kind, floor, foe));
      board.facings.set(seat, WORLD_FACING[foe.facing]);
      board.foes.set(foe.id, seat);
    }
  }
  placeFollower(walk, board, shown?.behind ?? walk.behind);
  return board;
}

/**
 * The Companion Trail's partner, who walks the cell the player last
 * left. Nobody follows on any other kind of run
 */
function placeFollower(walk: DungeonWalk, board: FloorBoard, behind: number): void {
  const { floor, run } = walk;

  if (run.ref.kind !== DungeonKind.CompanionTrail) {
    return;
  }

  // The gate's own partner, which the server checked the run was opened with
  const partner = findKeyPartner(run.ref.key);

  if (partner == null) {
    return;
  }
  board.follower = {
    at: [board.place + (behind % floor.width), Math.floor(behind / floor.width)],
    sheet: getPartnerNpc(partner).sheet,
  };
}

/** Every how many cells along a wall a column stands */
const COLUMN_EVERY = 2;

/**
 * Stand a column against each wall facing a hall's floor, every `COLUMN_EVERY` cells along a
 * straight run, counted on the floor's own cells so the board's moving window keeps them in
 * place. A wall's corner holds none, so two never meet there. The column runs from the floor
 * before the face to the face's top
 */
function placeColumns(
  solids: BoardSolid[],
  board: {
    rock: (x: number, y: number) => boolean;
    level: (x: number, y: number) => number;
    skinAt: (y: number) => FloorSkin | null;
    floorX: (x: number) => number;
    floorY: (y: number) => number;
  },
): void {
  const { rock, level, skinAt, floorX, floorY } = board;

  for (let y = 0; y < BOARD_CELLS; y++) {
    const palette = skinAt(y)?.spec.columns;

    if (palette == null || skinAt(y)?.spec.upright !== true) {
      continue;
    }
    for (let x = 0; x < BOARD_CELLS; x++) {
      if (!rock(x, y)) {
        continue;
      }

      // A side wall's run goes north and south, a back wall's east and west
      const upright = rock(x, y - 1) && rock(x, y + 1);
      const across = rock(x - 1, y) && rock(x + 1, y);
      const sides: [ColumnSide, number, number, boolean][] = [
        ['east', 1, 0, upright && floorY(y) % COLUMN_EVERY === 0],
        ['west', -1, 0, upright && floorY(y) % COLUMN_EVERY === 0],
        ['south', 0, 1, across && floorX(x) % COLUMN_EVERY === 0],
      ];

      for (const [side, dx, dy, spaced] of sides) {
        if (!spaced || rock(x + dx, y + dy)) {
          continue;
        }

        const floorLevel = level(x + dx, y + dy);
        const tall = level(x, y) - floorLevel + UPRIGHT_EXTRA;

        if (tall > 0) {
          solids.push(findColumnSolid(side, palette, { x, y, base: floorLevel * 2, tall }));
        }
      }
    }
  }
}
