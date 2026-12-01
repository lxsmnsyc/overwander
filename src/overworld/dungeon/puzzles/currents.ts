import { FloorTile } from '../../../data/overworld/dungeon-floors';
import {
  CURRENTS_STYLE,
  buildConveyorRoom,
  getConveyorBand,
  solveConveyorRoom,
  stepConveyorRoom,
} from './conveyors';
import { type PuzzleRoomSpec, PuzzleTheme } from './index';

/**
 * Water currents, after the Seafloor Cavern. The room is the conveyor
 * room as water: a field of moving water as conveyors are a field of
 * arrows, and the carry, the searches and the drawing are conveyors.ts's
 * own, run in the `CURRENTS_STYLE`. A step onto a current carries the
 * walker cell by cell the way each cell flows (the next cell takes hold
 * and sends them its own way) until the next cell is rock or the rim, or
 * they enter a sandbar or a doorway. Only sandbars and doorways are
 * footing, and rock stands in the water as an obstacle that ends a ride.
 *
 * What sets it apart is the shape of a ride: 2 to 4 legs of up to 12
 * cells, so the room reads as streams winding through the water with a
 * few sandbars between them, and the puzzle is which stream to step into
 * from a sandbar. The currents' ways are on `built.extra.currents`: each
 * current's floor cell, then its direction.
 */

export default function createCurrentPuzzle(): PuzzleRoomSpec {
  return {
    theme: PuzzleTheme.Currents,
    build: (rng, room, depth, tiles, width) =>
      buildConveyorRoom(rng, room, depth, tiles, width, CURRENTS_STYLE),
    solve: solveConveyorRoom,
    band: getConveyorBand,
    step: stepConveyorRoom,
    tiles: [FloorTile.Current, FloorTile.Sandbar],
    size: [17, 20, 17, 20],
  };
}
