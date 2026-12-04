import {
  COLONNADE_EVERY,
  COLONNADE_INSET,
  HALL_WIDTH,
  STAIRS_WIDTH,
  STEP_RISE,
} from '../../data/overworld/dungeon-approaches';
import { FloorTile } from '../../data/overworld/dungeon-floors';
import type {
  Floor,
  FloorDoor,
  FloorFlight,
  FloorFoe,
  FloorRequest,
  FloorRoom,
  FoeSpec,
  Rect,
} from './floor';

/**
 * A floor built as halls joined by wide staircases, one above the next
 * and all climbing north: the Summit's last floor (a foyer, the long
 * stairs, the legend's room) and the League's one floor (the four members'
 * rooms, the stairs between them, then the Champion's). Hand-built rather
 * than drawn: the shape is the point, so every seed draws the same plan
 * and only the foes' names differ.
 *
 * Each hall is nine cells wide and each flight five, centred, so the rock
 * either side of a flight is two cells at least and paired; the League's are
 * wider (`width`, `stairs`) and stand a colonnade down each side of a hall
 * (`colonnade`), freestanding columns the walk goes round. The way in is
 * the south end of the first hall, on the middle column, which the carpet
 * follows north to the last seat. A flight is walkable ground that
 * climbs: every step row stands `STEP_RISE` levels over the row south of
 * it (`readApproachLevels`), so each hall stands higher than the last and
 * the rock beside a flight is a cliff face. A sealed flight is shut by a
 * row of seal doors across its foot until the guard of the hall at its
 * foot is beaten, which the walker's rules and the solver both read.
 */

/** The rock round the whole floor */
const MARGIN = 2;

/** What an approach is made of, from the south up */
export interface ApproachSpec {
  /** The rows of each hall, south to north */
  halls: number[];
  /** The rows of each flight, one fewer than the halls: flight `n` leaves hall `n` */
  flights: number[];
  /** Whether each flight is sealed until the guard of the hall at its foot is beaten */
  sealed: boolean;
  /** A hall's width and a flight's, in cells: the Summit's `HALL_WIDTH` and `STAIRS_WIDTH` if left out */
  width?: number;
  stairs?: number;
  /** Whether each hall stands a colonnade down both sides */
  colonnade?: boolean;
}

/** How far a hall's guard sees ahead */
const GUARD_SIGHT = 3;

/** The row a hall's guard stands on, counted from the hall's top row: the north end, before the way on */
const GUARD_ROW = 0;

/**
 * The floor of an approach. The request's guards stand one to a hall from
 * the south, the first hall to the last; a boss takes the seat in the top
 * row of the top hall, and a floor with a boss has no stairs. A foe's id is
 * `${floor}:${hall}:0`, which is how the League tells its members apart
 */
export function buildApproach(request: FloorRequest, spec: ApproachSpec): Floor {
  const hallWidth = spec.width ?? HALL_WIDTH;
  const stairsWidth = spec.stairs ?? STAIRS_WIDTH;
  const width = hallWidth + MARGIN * 2;
  let height = MARGIN * 2;

  for (const rows of spec.halls) {
    height += rows;
  }
  for (const rows of spec.flights) {
    height += rows;
  }

  const tiles = new Uint8Array(width * height);
  const rooms: FloorRoom[] = [];
  const flights: FloorFlight[] = [];
  const doors: FloorDoor[] = [];
  const foes: FloorFoe[] = [];
  const guards: FoeSpec[] = [];
  let boss: FoeSpec | undefined;

  // The guards in the order they come, and the first boss
  for (const foe of request.foes) {
    if (foe.tier === 'guard') {
      guards.push(foe);
    } else if (foe.tier === 'boss' && boss === undefined) {
      boss = foe;
    }
  }
  const flightX = MARGIN + ((hallWidth - stairsWidth) >> 1);
  const last = spec.halls.length - 1;

  // The top is laid first and the walk comes down the grid, so hall `last` is the north-most
  let top = MARGIN;

  for (let hall = last; hall >= 0; hall--) {
    const rows = spec.halls[hall];
    const rect: Rect = { x: MARGIN, y: top, w: hallWidth, h: rows };

    fillRect(tiles, width, rect, FloorTile.Floor);
    if (spec.colonnade === true) {
      placeColonnades(tiles, width, rect);
    }
    rooms[hall] = { id: hall, ...rect, role: hall === 0 ? 'entry' : 'guard' };
    top += rows;

    // The flight below this hall climbs into its bottom row
    if (hall > 0) {
      const length = spec.flights[hall - 1];
      const flight: FloorFlight = {
        x: flightX,
        y: top,
        w: stairsWidth,
        h: length,
        from: hall - 1,
      };

      fillRect(tiles, width, flight, FloorTile.Floor);
      flights[hall - 1] = flight;
      top += length;
    }
  }

  // Each hall's guard stands at the hall's north end, in front of the flight above it, facing the way in
  const seats: number[] = [];

  for (let hall = 0; hall <= last; hall++) {
    const rect = rooms[hall];
    const centre = rect.x + (hallWidth >> 1);
    seats[hall] = -1;
    if (hall < guards.length && !(hall === last && boss !== undefined)) {
      const guard = guards[hall];
      const cell = (rect.y + GUARD_ROW) * width + centre;

      seats[hall] = foes.length;
      foes.push({
        id: `${request.floor}:${hall}:0`,
        ...guard,
        room: hall,
        cell,
        facing: 2,
        sight: GUARD_SIGHT,
        wide: hallWidth >> 1,
      });
    }
  }
  if (boss !== undefined) {
    foes.push({
      id: `${request.floor}:${last}:0`,
      ...boss,
      room: last,
      cell: rooms[last].y * width + rooms[last].x + (hallWidth >> 1),
      facing: 2,
      sight: 0,
    });
  }

  // The seal across a flight's foot, shut until its hall's guard is beaten
  if (spec.sealed) {
    for (const flight of flights) {
      const seat = seats[flight.from];
      const cells: number[] = [];

      if (seat < 0) {
        continue;
      }
      for (let x = flight.x; x < flight.x + flight.w; x++) {
        const cell = (flight.y + flight.h - 1) * width + x;

        tiles[cell] = FloorTile.Door;
        cells.push(cell);
      }
      doors.push({
        id: `${request.floor}:seal${flight.from}`,
        kind: 'seal',
        room: flight.from + 1,
        cells,
        pair: foes[seat].id,
      });
    }
  }
  return {
    id: `${request.seedKey}:${request.floor}`,
    width,
    height,
    tiles,
    // The way in is the south end of the first hall, on the middle of the carpet, walking north
    entry: (rooms[0].y + rooms[0].h - 1) * width + MARGIN + (hallWidth >> 1),
    stairs: null,
    rooms,
    foes,
    stashes: [],
    puzzles: [],
    doors,
    flights,
  };
}

/**
 * A hall's two colonnades: a column every `COLONNADE_EVERY` rows, `COLONNADE_INSET` cells in
 * from each side wall, from the row after the first to the row before the last, so the guard's
 * row and the way in stay clear and the walk passes either side of each line
 */
function placeColonnades(tiles: Uint8Array, width: number, hall: Rect): void {
  for (let y = hall.y + 1; y < hall.y + hall.h - 1; y += COLONNADE_EVERY) {
    for (const x of [hall.x + COLONNADE_INSET, hall.x + hall.w - 1 - COLONNADE_INSET]) {
      tiles[y * width + x] = FloorTile.Pillar;
    }
  }
}

function fillRect(tiles: Uint8Array, width: number, rect: Rect, tile: FloorTile): void {
  for (let y = rect.y; y < rect.y + rect.h; y++) {
    tiles.fill(tile, y * width + rect.x, y * width + rect.x + rect.w);
  }
}

const heights = new WeakMap<Floor, Int16Array>();

/**
 * How high each row of an approach floor stands, in terrace levels from the
 * first hall's: a hall is flat, and each row of a flight is `STEP_RISE`
 * over the row south of it, so the flight's top row is level with the hall
 * it climbs into. A floor without flights is flat. Every cell of a row
 * stands at the same height, since flights run the width of the climb
 */
export function readApproachLevels(floor: Floor): Int16Array {
  const kept = heights.get(floor);

  if (kept != null) {
    return kept;
  }

  const rows = new Int16Array(floor.height);
  const flights = [...(floor.flights ?? [])].toSorted((a, b) => b.y - a.y);
  let level = 0;
  let row = floor.height - 1;

  for (const flight of flights) {
    // The hall (and the margin) south of the flight's foot
    for (; row > flight.y + flight.h - 1; row--) {
      rows[row] = level;
    }
    // The steps, one row at a time up from the foot
    for (; row >= flight.y; row--) {
      level += STEP_RISE;
      rows[row] = level;
    }
  }
  // The last hall and the margin above it
  for (; row >= 0; row--) {
    rows[row] = level;
  }
  heights.set(floor, rows);
  return rows;
}

/** How far the walls round the last hall stand over its floor, in levels */
const CROWN_RISE = 4;

const walls = new WeakMap<Floor, Int16Array>();

/**
 * How high the walls of each row of an approach floor stand, in levels. A hall and the flight
 * above it share one wall, flat on top, a level over the hall the flight climbs to, so the
 * flight runs between two tall walls and the hall's own sides stand as tall. The last hall's
 * walls stand `CROWN_RISE` over it, and the rock south of the way in is level with it. The walls
 * never step up row by row with the treads
 */
export function readApproachWalls(floor: Floor): Int16Array {
  const kept = walls.get(floor);

  if (kept != null) {
    return kept;
  }

  const levels = readApproachLevels(floor);
  const rows = new Int16Array(floor.height);
  const flights = [...(floor.flights ?? [])].toSorted((a, b) => a.y - b.y);
  // North of every flight is the last hall
  let wall = levels[0] + CROWN_RISE;
  let next = 0;

  for (let row = 0; row < floor.height; row++) {
    // A flight's top row starts the next wall south: its top hall's level, one over
    if (next < flights.length && row === flights[next].y) {
      wall = levels[row] + 1;
      next++;
    }
    rows[row] = wall;
  }

  // The rock south of the way in stands between the camera and the first hall, so it keeps the
  // entry's level: a wall as tall as the hall's sides there would hide the hall's far end
  const entryRow = Math.floor(floor.entry / floor.width);

  for (let row = entryRow + 1; row < floor.height; row++) {
    rows[row] = levels[entryRow];
  }
  walls.set(floor, rows);
  return rows;
}
