import { HIDEOUT_OPENS_AT, isHideoutOpen } from '../../../../src/data/overworld/dungeon-hideout';
import Landmark from '../../../../src/data/overworld/landmark';
import { DUNGEON_WINDOW, type DungeonGate } from '../../../../src/model/dungeon-record';
import type Chunk from '../../../../src/overworld/chunk';
import { heldDungeonAt } from '../../../../src/overworld/dungeon/entrances';
import type World from '../../../../src/overworld/world';

/** A Team Rocket cell, the hideout its key names and an instant it holds one in */
export interface OpenHideout {
  chunk: Chunk;
  cell: number;
  gate: DungeonGate;
  /** An instant inside a window the cell holds a hideout in, an hour in */
  now: number;
}

/** The first Team Rocket cell near the origin, with a window at or after the opening that it holds a hideout in */
export function findOpenHideout(world: World): OpenHideout {
  for (let x = -4; x <= 4; x += 1) {
    for (let y = -4; y <= 4; y += 1) {
      const chunk = world.getChunk(x, y);

      for (const [cell, landmark] of chunk.getLandmarkCells()) {
        const found = landmark === Landmark.TeamRocket ? findOpenWindow(chunk, cell) : null;

        if (found != null) {
          return found;
        }
      }
    }
  }
  throw new Error('no Team Rocket cell holds a hideout near the origin');
}

function findOpenWindow(chunk: Chunk, cell: number): OpenHideout | null {
  for (let window = 0; window < 600; window += 1) {
    const at = HIDEOUT_OPENS_AT + window * DUNGEON_WINDOW;
    const ref = isHideoutOpen(chunk.seed, cell, at) ? heldDungeonAt(chunk, cell, at) : null;

    if (ref != null) {
      return {
        chunk,
        cell,
        gate: { kind: ref.kind, key: ref.key, cell: ref.cell },
        now: at + 60 * 60 * 1000,
      };
    }
  }
  return null;
}
