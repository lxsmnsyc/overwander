import type { ItemStack } from '../../src/data/overworld/item-pool';
import {
  DungeonKind,
  type DungeonRef,
  type DungeonRunRecord,
  type DungeonStashPrize,
  RUN_PARTY_LIMIT,
  canReopenRun,
  getDungeonWindow,
  getSeedKey,
  isRunLive,
} from '../../src/model/dungeon-record';
import type { Floor, FloorStash } from '../../src/overworld/dungeon/floor';
import { drawRunFloor } from '../../src/overworld/dungeon/run-floor';

/**
 * An in-memory stand-in for `src/auth/dungeon.ts`, for tests of the
 * browser and of later nodes that need runs without a database. It
 * keeps one player's runs and applies the same rules the server does,
 * read off `src/model/dungeon-record.ts`: one live run per entrance, a
 * cleared gate shut for the window, a run kept in the window it
 * opened in until it ends, the party lock, the guard before
 * the stairs, the boss before the clear, and each stash once per
 * window. A refused call answers what the server answers; a call the
 * server throws for throws here too.
 *
 * Mock the module with it:
 *
 * ```ts
 * const runs = createFakeRuns({ catches: ['a', 'b'] });
 * vi.mock('../../src/auth/dungeon', () => runs);
 * ```
 */

export interface FakeRunsOptions {
  /** The clock, which the server would own. Defaults to `Date.now` */
  now?: () => number;
  /** The player's catches that may be locked; anything else is not theirs */
  catches?: Iterable<string>;
  /** Catches that are down, which cannot carry a run alone */
  fainted?: Iterable<string>;
  /** The floor a run stands on. Defaults to the generator with one guard */
  floor?: (run: DungeonRunRecord) => Floor;
  /** What a stash holds. Defaults to nothing */
  stash?: (run: DungeonRunRecord, stash: FloorStash) => ItemStack[];
  /**
   * Whether an entrance stands at the gate, as `findDungeonEntrance`
   * answers on the server. Defaults to every gate; a gate that has none
   * throws `invalid`
   */
  entrance?: (ref: DungeonRef) => boolean;
  /** The floor a fresh run starts on, as a kind's `registerDungeonStart` says. Defaults to 0 */
  startFloor?: (ref: DungeonRef) => number;
}

export interface FakeRuns {
  openDungeonRun(
    ref: DungeonRef,
    party: string[],
    partner?: number,
  ): Promise<DungeonRunRecord | 'cleared' | 'locked' | 'busy'>;
  readDungeonRun(ref: DungeonRef): Promise<DungeonRunRecord | null>;
  advanceDungeonRun(runId: string): Promise<DungeonRunRecord | 'refused'>;
  dropDungeonRun(runId: string): Promise<DungeonRunRecord | 'refused'>;
  failDungeonRun(runId: string): Promise<DungeonRunRecord>;
  clearDungeonRun(runId: string): Promise<DungeonRunRecord | 'refused'>;
  leaveDungeonRun(runId: string): Promise<void>;
  claimDungeonStash(
    runId: string,
    stashId: string,
  ): Promise<DungeonStashPrize | 'taken' | 'refused'>;
  /** What dungeon-fights does on a won fight */
  markDungeonFoeBeaten(runId: string, foeId: string): Promise<DungeonRunRecord | 'refused'>;
  /** The run holding a catch, or null */
  getLock(catchId: string): string | null;
  /** End every idle run, as the server's sweep does */
  sweep(): void;
}

/** A server call answers on a later tick, so a fake one does too */
async function waitForAnswer(): Promise<void> {
  await Promise.resolve();
}

function countTier(run: DungeonRunRecord, floor: Floor, tier: 'guard' | 'boss'): number[] {
  let placed = 0;
  let beaten = 0;

  for (const foe of floor.foes) {
    if (foe.tier === tier) {
      placed += 1;
      if (run.beaten.includes(foe.id)) {
        beaten += 1;
      }
    }
  }
  return [placed, beaten];
}

export function createFakeRuns(options: FakeRunsOptions = {}): FakeRuns {
  const now = options.now ?? Date.now;
  const owned = new Set(options.catches ?? []);
  const fainted = new Set(options.fainted ?? []);
  const drawFloor = options.floor ?? drawRunFloor;
  const runs = new Map<string, DungeonRunRecord>();
  const locks = new Map<string, string>();
  const paid = new Set<string>();
  let made = 0;

  function readRun(runId: string): DungeonRunRecord {
    const run = runs.get(runId);

    if (run == null) {
      throw new Error('not-yours');
    }
    return run;
  }

  function endRun(run: DungeonRunRecord, status: 'failed' | 'cleared' | 'left'): DungeonRunRecord {
    const ended = { ...run, status, updatedAt: now() };

    runs.set(run.id, ended);
    for (const [caught, holder] of locks) {
      if (holder === run.id) {
        locks.delete(caught);
      }
    }
    return ended;
  }

  /** The live run, or null after ending a stale one */
  function readLive(runId: string): DungeonRunRecord | null {
    const run = readRun(runId);

    if (run.status !== 'active') {
      return null;
    }
    if (!isRunLive(run, now())) {
      endRun(run, 'left');
      return null;
    }
    return run;
  }

  /**
   * The active run at an entrance, whatever its window, or else the
   * last run there in this window
   */
  function readLast(key: string, windowAt: number): DungeonRunRecord | null {
    let last: DungeonRunRecord | null = null;

    for (const run of runs.values()) {
      if (run.ref.key !== key) {
        continue;
      }
      if (run.status === 'active') {
        return run;
      }
      if (run.ref.windowAt === windowAt) {
        last = run;
      }
    }
    return last;
  }

  function sweep(): void {
    for (const run of runs.values()) {
      if (run.status === 'active' && !isRunLive(run, now())) {
        endRun(run, 'left');
      }
    }
  }

  function update(run: DungeonRunRecord, fields: Partial<DungeonRunRecord>): DungeonRunRecord {
    const next = { ...run, ...fields, updatedAt: now() };

    runs.set(run.id, next);
    return next;
  }

  return {
    async openDungeonRun(ref, party, partner) {
      await waitForAnswer();

      // The checks the server makes on the shape of the call
      if (
        party.length === 0 ||
        party.length > RUN_PARTY_LIMIT ||
        new Set(party).size !== party.length ||
        (partner != null) !== (ref.kind === DungeonKind.CompanionTrail)
      ) {
        throw new Error('invalid');
      }
      if (options.entrance?.(ref) === false) {
        throw new Error('invalid');
      }
      sweep();

      // The gate's answer, then the party's
      const windowAt = getDungeonWindow(ref.kind, now());
      const reopen = canReopenRun(readLast(ref.key, windowAt), now());

      if (reopen !== 'open') {
        return reopen;
      }

      let standing = false;

      for (const id of party) {
        if (!owned.has(id)) {
          throw new Error('not-yours');
        }
        if (locks.has(id)) {
          return 'locked';
        }
        if (!fainted.has(id)) {
          standing = true;
        }
      }
      if (!standing) {
        throw new Error('invalid');
      }

      made += 1;

      const opened: DungeonRef = { kind: ref.kind, key: ref.key, cell: ref.cell, windowAt };
      const run: DungeonRunRecord = {
        id: `fake-run-${made}`,
        ref: opened,
        floor: options.startFloor?.(ref) ?? 0,
        status: 'active',
        party: [...party],
        partner: partner ?? null,
        seedKey: getSeedKey(opened),
        startedAt: now(),
        updatedAt: now(),
        beaten: [],
      };

      runs.set(run.id, run);
      for (const id of party) {
        locks.set(id, run.id);
      }
      return run;
    },

    async readDungeonRun(ref) {
      await waitForAnswer();

      const run = readLast(ref.key, getDungeonWindow(ref.kind, now()));

      if (run == null) {
        return null;
      }
      return run.status === 'active' && !isRunLive(run, now()) ? { ...run, status: 'left' } : run;
    },

    async advanceDungeonRun(runId) {
      await waitForAnswer();

      const run = readLive(runId);

      if (run == null) {
        return 'refused';
      }

      const floor = drawFloor(run);
      const [placed, beaten] = countTier(run, floor, 'guard');

      if (floor.stairs == null || beaten < placed) {
        return 'refused';
      }
      return update(run, { floor: run.floor + 1, beaten: [] });
    },

    async dropDungeonRun(runId) {
      await waitForAnswer();

      const run = readLive(runId);

      if (run == null) {
        return 'refused';
      }
      return run.floor === 0 ? run : update(run, { floor: run.floor - 1 });
    },

    async failDungeonRun(runId) {
      await waitForAnswer();

      const run = readRun(runId);

      return run.status === 'active' ? endRun(run, 'failed') : run;
    },

    async clearDungeonRun(runId) {
      await waitForAnswer();

      // A clear asked again of a cleared run answers it, as the server
      // does when it runs the kind's hook again
      const ended = readRun(runId);

      if (ended.status === 'cleared') {
        return ended;
      }

      const run = readLive(runId);

      if (run == null) {
        return 'refused';
      }

      const floor = drawFloor(run);
      const [placed, beaten] = countTier(run, floor, 'boss');

      if (floor.stairs != null || placed === 0 || beaten < placed) {
        return 'refused';
      }
      return endRun(run, 'cleared');
    },

    async leaveDungeonRun(runId) {
      await waitForAnswer();

      const run = readRun(runId);

      if (run.status === 'active') {
        endRun(run, 'left');
      }
    },

    async claimDungeonStash(runId, stashId) {
      await waitForAnswer();

      const run = readLive(runId);

      if (run == null) {
        return 'refused';
      }

      for (const stash of drawFloor(run).stashes) {
        if (stash.id !== stashId) {
          continue;
        }

        const marker = `${run.seedKey}:${stash.id}`;

        if (paid.has(marker)) {
          return 'taken';
        }
        paid.add(marker);
        update(run, {});
        return { stash: stash.id, items: options.stash?.(run, stash) ?? [] };
      }
      return 'refused';
    },

    async markDungeonFoeBeaten(runId, foeId) {
      await waitForAnswer();

      const run = readLive(runId);

      if (run == null) {
        return 'refused';
      }
      for (const foe of drawFloor(run).foes) {
        if (foe.id === foeId) {
          return run.beaten.includes(foeId) ? run : update(run, { beaten: [...run.beaten, foeId] });
        }
      }
      return 'refused';
    },

    getLock(catchId) {
      return locks.get(catchId) ?? null;
    },

    sweep,
  };
}
