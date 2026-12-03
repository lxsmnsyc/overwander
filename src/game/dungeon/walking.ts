import {
  type Direction as Key,
  STEPS,
  createHeldKeys,
  createPacedRun,
} from '../overworld/held-walk';
import type { DungeonStore } from './store';

/**
 * Walking a dungeon floor with the overworld's own walking layer
 * (`held-walk.ts`): the same held-key loop and the same paced run, fed
 * by the store's `stepBy` and `untilNextStep`. Pacing, newest-key
 * priority, turning to face a blocked way and a pressed cell re-planned
 * at every step are that layer's. What a step may do (ice, belts,
 * pushes, doors, foes, ledges) is the store's, behind `stepBy`.
 *
 * A forced move takes no input until it stops: a key pressed meanwhile
 * is let go, a key already held waits it out and walks on after
 */

/** The one-cell offset of a floor direction, as the key names it */
const FLOOR_KEYS: Key[] = ['up', 'right', 'down', 'left'];

export interface FloorWalking {
  /** A key went down: step now, then every pace while it is held */
  press: (key: Key) => void;
  /** A key came up: the next held one takes over, or the walk stops */
  release: (key: Key) => void;
  /** Walk to a floor cell, re-planned at every step, until a key takes over */
  headFor: (cell: number) => void;
  /** Stop every walk: keys let go and any route dropped */
  stop: () => void;
}

export default function createFloorWalking(
  store: Pick<DungeonStore, 'walk' | 'stepBy' | 'untilNextStep' | 'route' | 'moving'>,
): FloorWalking {
  const paced = createPacedRun(store.untilNextStep);
  const keys = createHeldKeys({
    stepBy: store.stepBy,
    untilNextStep: store.untilNextStep,
    // No input is taken while the walker is carried
    accepts: () => !store.moving(),
    // A key is the player taking over, so a route is given up
    onPress: paced.stop,
  });

  /** A press on the cell beside the walker that cannot be walked onto turns to face it (a foe, a wall, a door) */
  function turnToward(from: NonNullable<ReturnType<typeof store.walk.get>>, goal: number): void {
    const { width } = from.floor;
    const dx = (goal % width) - (from.cell % width);
    const dy = Math.floor(goal / width) - Math.floor(from.cell / width);

    if (Math.abs(dx) + Math.abs(dy) === 1) {
      store.stepBy([[dx, dy]]);
    }
  }

  /** One step toward the cell, read again from where the walker stands; false when the walk is over */
  function stride(goal: number): boolean {
    const before = store.walk.get();

    if (before == null) {
      return false;
    }

    const ways = store.route(goal);

    if (ways.length === 0) {
      turnToward(before, goal);
      return false;
    }
    store.stepBy([STEPS[FLOOR_KEYS[ways[0]]]]);

    const after = store.walk.get();

    // Nothing changed: the step is waiting on the slide or a forced move. A turn or a
    // contact with the cell unmoved is a step that went nowhere (a foe, a door), which ends it
    return after === before || after?.cell !== before.cell;
  }

  function headFor(cell: number): void {
    if (store.moving()) {
      return;
    }
    keys.stop();
    paced.run(() => stride(cell));
  }

  function stop(): void {
    keys.stop();
    paced.stop();
  }

  return { press: keys.press, release: keys.release, headFor, stop };
}
