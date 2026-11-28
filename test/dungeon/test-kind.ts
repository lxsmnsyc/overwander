import { Species } from '../../src/data/ids/species';
import type { DungeonKind, DungeonRunRecord } from '../../src/model/dungeon-record';
import type { Spawn } from '../../src/overworld/chunk-snapshot';
import type { DungeonFoe } from '../../src/overworld/dungeon/fights';
import { type DungeonKindSpec, registerDungeonKind } from '../../src/server/dungeon-fights';

/** What the test kind's hooks heard, in order */
export interface TestKindCalls {
  won: string[];
  cleared: string[];
}

/** One pokemon a foe fields, the same for every foe so the fights stay quick */
export const TEST_ROSTER: Spawn[] = [[Species.Rattata, 7, 11]];

/**
 * A kind for tests only: every foe fields one Rattata, and the hooks
 * write down the foes won and the runs cleared. The spec may be widened
 * with a house rule or an ally
 */
export function registerTestKind(
  kind: DungeonKind,
  extra: Partial<DungeonKindSpec> = {},
): TestKindCalls {
  const calls: TestKindCalls = { won: [], cleared: [] };

  registerDungeonKind(kind, {
    roster: (_run: DungeonRunRecord, _foe: DungeonFoe) => TEST_ROSTER,
    onFoeWon: async (_run, foe) => {
      await Promise.resolve();
      calls.won.push(foe.id);
    },
    onCleared: async (run) => {
      await Promise.resolve();
      calls.cleared.push(run.id);
    },
    ...extra,
  });
  return calls;
}
