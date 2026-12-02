import { FloorTile, isTile } from '../../data/overworld/dungeon-floors';
import type { Rect } from './floor';

/**
 * Where a floor's stairs may stand. The board is seen from the south, so a
 * stair set into a wall is set into one whose face looks south: the stair
 * cell is floor with rock to its north, and the cell south of it is floor
 * too, which is where the walker enters it from. A top row of a room is
 * such a cell wherever no doorway interrupts the rock above it.
 */

/** Whether a cell is floor with rock to its north and floor to its south */
export function isStairCell(tiles: Uint8Array, width: number, cell: number): boolean {
  const north = cell - width;
  const south = cell + width;

  return (
    north >= 0 &&
    south < tiles.length &&
    isTile(tiles, cell, FloorTile.Floor) &&
    isTile(tiles, north, FloorTile.Wall) &&
    isTile(tiles, south, FloorTile.Floor)
  );
}

/**
 * The stair cells along a room's top row, left to right. A cell beside a
 * doorway in the room's side is left out, so the stair never stands where
 * a corridor arrives.
 */
export function listStairCells(tiles: Uint8Array, width: number, room: Rect): number[] {
  const cells: number[] = [];

  for (let x = room.x; x < room.x + room.w; x++) {
    const cell = room.y * width + x;
    const beside = [x === room.x ? cell - 1 : -1, x === room.x + room.w - 1 ? cell + 1 : -1];
    let doorway = false;

    for (const next of beside) {
      if (next >= 0 && !isTile(tiles, next, FloorTile.Wall)) {
        doorway = true;
      }
    }
    if (!doorway && isStairCell(tiles, width, cell)) {
      cells.push(cell);
    }
  }
  return cells;
}

/**
 * The room's stair cell farthest from `from` (the longest walk across the
 * room), or the one nearest the middle of the room's top row when `from` is
 * null. -1 when the room has none.
 */
export function findStairCell(
  tiles: Uint8Array,
  width: number,
  room: Rect,
  from: number | null,
): number {
  let best = -1;
  let bestScore = -Infinity;

  for (const cell of listStairCells(tiles, width, room)) {
    const x = cell % width;
    let score = -Math.abs(x - (room.x + (room.w >> 1)));

    if (from !== null) {
      score = Math.abs(x - (from % width)) + Math.abs(room.y - Math.floor(from / width));
    }
    if (score > bestScore) {
      bestScore = score;
      best = cell;
    }
  }
  return best;
}
