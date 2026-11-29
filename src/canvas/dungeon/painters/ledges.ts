import { FloorTile } from '../../../data/overworld/dungeon-floors';
import type { TilePainterSpec } from '../painters';

/**
 * The ledge rooms' tiles. A ledge is a terrace face: the board draws it
 * from the terrain sheet as the cliff between its levels, with the
 * trench below it lowered and its ramps drawn as slopes
 * (`board-floor.ts` reads the levels from the room). So the `Ledge`
 * tile draws nothing over it here, and is listed only so the overlay
 * does not mark it as a tile nobody paints.
 */

export default function createLedgePainters(): TilePainterSpec[] {
  return [{ tile: FloorTile.Ledge, paint: () => undefined }];
}
