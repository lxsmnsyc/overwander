import type AleaRNG from '../../../core/alea';
import {
  type Direction,
  FloorTile,
  isTile,
  moveCell,
} from '../../../data/overworld/dungeon-floors';
import {
  type BuiltRoom,
  type PuzzleRoom,
  type PuzzleRoomSpec,
  type PuzzleState,
  type PuzzleStep,
  PuzzleTheme,
  searchRoom,
} from './index';

/** An empty room: the walk from one doorway to the other is the whole puzzle. */
export default function createPlainPuzzle(): PuzzleRoomSpec {
  return {
    theme: PuzzleTheme.Plain,
    build: buildPlainRoom,
    solve: solvePlainRoom,
    band: getPlainBand,
    step: stepPlainRoom,
    tiles: [],
  };
}

function buildPlainRoom(
  _rng: AleaRNG,
  room: PuzzleRoom,
  _depth: number,
  tiles: Uint8Array,
  width: number,
): BuiltRoom {
  for (let y = room.y; y < room.y + room.h; y++) {
    for (let x = room.x; x < room.x + room.w; x++) {
      tiles[y * width + x] = FloorTile.Floor;
    }
  }
  return {
    theme: PuzzleTheme.Plain,
    room,
    tiles,
    width,
    start: { player: room.entry, extra: null },
    doors: [],
    extra: null,
  };
}

function solvePlainRoom(built: BuiltRoom): Direction[] | null {
  return searchRoom(built, stepPlainRoom, (state) => String(state.player));
}

function getPlainBand(): [number, number] {
  return [0, 400];
}

function stepPlainRoom(built: BuiltRoom, state: PuzzleState, direction: Direction): PuzzleStep {
  // A move off the room's rectangle or into rock leaves the walker where it stood
  const { room, tiles, width } = built;
  const to = moveCell(state.player, direction, width);
  const x = to % width;
  const y = (to - x) / width;
  const inside = x >= room.x && x < room.x + room.w && y >= room.y && y < room.y + room.h;
  const moved =
    inside && Math.abs(x - (state.player % width)) <= 1 && !isTile(tiles, to, FloorTile.Wall);
  if (!moved) {
    return { state, changed: [] };
  }
  return { state: { player: to, extra: null }, changed: [] };
}
