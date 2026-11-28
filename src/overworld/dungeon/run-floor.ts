import type { DungeonKind, DungeonRunRecord } from '../../model/dungeon-record';
import { type Floor, generateFloor } from './floor';

/**
 * The floor a run stands on, drawn the same way in the browser and on
 * the server: the walker lays it on the board and the server checks
 * every claim against it, so both must read this one registry.
 *
 * A kind that draws its own floors is a file in `kinds/` that
 * default-exports a factory returning its `RunFloorSpec`. The registry
 * loads the folder by eager glob and calls the factories on first use,
 * so a kind file never calls `registerRunFloor` at import, and the
 * folder holds no helper files. A kind with no file climbs plain floors
 * with one guard before the stairs and no boss.
 */

export interface RunFloorSpec {
  kind: DungeonKind;
  /** The floor a run stands on, derived from `run.seedKey` and `run.floor` only */
  draw: (run: DungeonRunRecord) => Floor;
}

const KINDS = import.meta.glob<{ default: () => RunFloorSpec }>('./kinds/*.ts', { eager: true });

const DRAWS = new Map<DungeonKind, (run: DungeonRunRecord) => Floor>();

let loaded = false;

/** Bumped by every registration, so a cache of drawn floors knows to start again */
let version = 0;

function loadKinds(): void {
  if (loaded) {
    return;
  }
  loaded = true;
  for (const file of Object.values(KINDS)) {
    const spec = file.default();

    // Two kind files for one kind would let the glob's order pick the floor
    if (DRAWS.has(spec.kind)) {
      throw new Error(`Dungeon kind ${spec.kind} has two floor files`);
    }
    DRAWS.set(spec.kind, spec.draw);
  }
}

/** Register how a kind's floors are drawn, for tests and stubs */
export function registerRunFloor(kind: DungeonKind, draw: (run: DungeonRunRecord) => Floor): void {
  loadKinds();
  DRAWS.set(kind, draw);
  version += 1;
}

/** Which registration the registry is at, for caches of drawn floors */
export function getRunFloorVersion(): number {
  return version;
}

/** The kinds that draw floors of their own */
export function getRunFloorKinds(): DungeonKind[] {
  loadKinds();
  return [...DRAWS.keys()];
}

function drawPlainFloor(run: DungeonRunRecord): Floor {
  return generateFloor({
    seedKey: run.seedKey,
    floor: run.floor,
    kind: run.ref.kind,
    theme: null,
    foes: [{ tier: 'guard', label: 'guard' }],
  });
}

/** The floor a run stands on, from the drawing its kind registered */
export function drawRunFloor(run: DungeonRunRecord): Floor {
  loadKinds();
  return (DRAWS.get(run.ref.kind) ?? drawPlainFloor)(run);
}
