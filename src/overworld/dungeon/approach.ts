import { STAIRS_WIDTH } from '../../data/overworld/dungeon-approaches';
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
 * either side of a flight is two cells at least and paired. A flight is
 * walkable ground, drawn as steps by the board. A sealed flight is shut by
 * a row of seal doors across its foot until the guard of the hall at its
 * foot is beaten, which the walker's rules and the solver both read.
 */

/** A hall's width, and the rock round the whole floor */
const HALL_WIDTH = 9;
const MARGIN = 2;

/** The column the walker comes in at, set into the top row of the first hall */
const ENTRY_AT = 3;

/** What an approach is made of, from the south up */
export interface ApproachSpec {
  /** The rows of each hall, south to north */
  halls: number[];
  /** The rows of each flight, one fewer than the halls: flight `n` leaves hall `n` */
  flights: number[];
  /** Whether each flight is sealed until the guard of the hall at its foot is beaten */
  sealed: boolean;
}

/** How far a hall's guard sees ahead, and to each side, so no way to the seal slips past */
const GUARD_SIGHT = 3;
const GUARD_WIDE = 4;

/** The row a hall's guard stands on, counted from the hall's top row */
const GUARD_ROW = 3;

/**
 * The floor of an approach. The request's guards stand one to a hall from
 * the south, the first hall to the last; a boss takes the seat in the top
 * row of the top hall, and a floor with a boss has no stairs. A foe's id is
 * `${floor}:${hall}:0`, which is how the League tells its members apart
 */
export function buildApproach(request: FloorRequest, spec: ApproachSpec): Floor {
  const width = HALL_WIDTH + MARGIN * 2;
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
  const flightX = MARGIN + ((HALL_WIDTH - STAIRS_WIDTH) >> 1);
  const last = spec.halls.length - 1;

  // The top is laid first and the walk comes down the grid, so hall `last` is the north-most
  let top = MARGIN;

  for (let hall = last; hall >= 0; hall--) {
    const rows = spec.halls[hall];
    const rect: Rect = { x: MARGIN, y: top, w: HALL_WIDTH, h: rows };

    fillRect(tiles, width, rect, FloorTile.Floor);
    rooms[hall] = { id: hall, ...rect, role: hall === 0 ? 'entry' : 'guard' };
    top += rows;

    // The flight below this hall climbs into its bottom row
    if (hall > 0) {
      const length = spec.flights[hall - 1];
      const flight: FloorFlight = {
        x: flightX,
        y: top,
        w: STAIRS_WIDTH,
        h: length,
        from: hall - 1,
      };

      fillRect(tiles, width, flight, FloorTile.Floor);
      flights[hall - 1] = flight;
      top += length;
    }
  }

  // Each hall's guard stands in the middle of the hall, looking north at the flight above it
  const seats: number[] = [];

  for (let hall = 0; hall <= last; hall++) {
    const rect = rooms[hall];
    const centre = rect.x + (HALL_WIDTH >> 1);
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
        facing: 0,
        sight: GUARD_SIGHT,
        wide: GUARD_WIDE,
      });
    }
  }
  if (boss !== undefined) {
    foes.push({
      id: `${request.floor}:${last}:0`,
      ...boss,
      room: last,
      cell: rooms[last].y * width + rooms[last].x + (HALL_WIDTH >> 1),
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
    entry: rooms[0].y * width + ENTRY_AT,
    stairs: null,
    rooms,
    foes,
    stashes: [],
    puzzles: [],
    doors,
    flights,
  };
}

function fillRect(tiles: Uint8Array, width: number, rect: Rect, tile: FloorTile): void {
  for (let y = rect.y; y < rect.y + rect.h; y++) {
    tiles.fill(tile, y * width + rect.x, y * width + rect.x + rect.w);
  }
}
