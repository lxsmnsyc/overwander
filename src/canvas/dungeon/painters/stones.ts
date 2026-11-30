import { FloorTile } from '../../../data/overworld/dungeon-floors';
import type { TilePainterSpec } from '../painters';

/**
 * The stone rooms' tiles. Neither is painted over the board: a stone
 * stands as the board's own loose boulder wherever the walker's pushes
 * left it, and a hole is laid into the floor as the boulder rooms' pit
 * mark, open until a stone fills it (`board-floor.ts` reads both off the
 * walker's state). The stone tile only marks where a stone starts, and
 * the hole tile where a hole opens.
 */

export default function createStonePainters(): TilePainterSpec[] {
  const none = (): void => undefined;

  return [
    { tile: FloorTile.Stone, paint: none },
    { tile: FloorTile.Hole, paint: none },
  ];
}
