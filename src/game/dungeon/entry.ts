import { readDungeonRun, readDungeonStart, readHallOfFame } from '../../auth/dungeon';
import type { HallOfFameEntry } from '../../data/overworld/dungeon-elite-four';
import { rollSummitLegend } from '../../data/overworld/dungeon-summit';
import type { Legend } from '../../data/overworld/experts';
import {
  DungeonKind,
  type DungeonRef,
  type DungeonRunRecord,
  getSeedKey,
  getSharedWindow,
} from '../../model/dungeon-record';

/**
 * What an entrance offers the player who walks up to it: their run to
 * go back into, a fresh run, or a gate already cleared this window
 */
export type DungeonEntryState = 'resume' | 'open' | 'cleared';

export interface DungeonEntry {
  ref: DungeonRef;
  /** The run the server answered with: the live one, or the last one this window */
  run: DungeonRunRecord | null;
  state: DungeonEntryState;
  /** The League tower's Hall of Fame, who cleared it this window; left out at any other gate */
  fame?: HallOfFameEntry[];
  /**
   * The floor a fresh run starts on, counted from 0. Above 0, the
   * entrance offers floor 1 beside it. Left out at gates that start at 0
   */
  start?: number;
}

/** Whether an entrance is a Summit's, which opens only to a Champion */
export function isSummitEntry(entry: DungeonEntry): boolean {
  return entry.ref.kind === DungeonKind.Summit;
}

/**
 * Who waits at the top of a Summit: the legend of the open run's
 * window, or of the window open now for a fresh climb. Null at any
 * other gate
 */
export function findSummitSeat(entry: DungeonEntry, now: number): Legend | null {
  if (!isSummitEntry(entry)) {
    return null;
  }

  const seedKey =
    entry.run?.status === 'active'
      ? entry.run.seedKey
      : getSeedKey({ ...entry.ref, windowAt: getSharedWindow(now) });

  return rollSummitLegend(seedKey);
}

/** The Hall of Fame at a League gate. A failed read lists nobody rather than barring the door */
async function readFame(ref: DungeonRef): Promise<HallOfFameEntry[]> {
  try {
    return await readHallOfFame(ref);
  } catch {
    return [];
  }
}

/** Where a fresh climb of a League tower starts. A failed read offers floor 1 alone */
async function readStart(ref: DungeonRef): Promise<number> {
  try {
    return await readDungeonStart(ref);
  } catch {
    return 0;
  }
}

/**
 * Read what an entrance offers. The server's answer decides: it hands
 * back the active run whatever its window, or else the last run this
 * window, so a cleared run there means the gate is shut until the
 * window turns. A failed or left run opens again, on the floor its
 * kind starts on
 */
export default async function readDungeonEntry(ref: DungeonRef): Promise<DungeonEntry> {
  const league = ref.kind === DungeonKind.EliteFour;
  const [run, fame, start] = await Promise.all([
    readDungeonRun(ref),
    league ? readFame(ref) : Promise.resolve(undefined),
    league ? readStart(ref) : Promise.resolve(0),
  ]);
  let state: DungeonEntryState = 'open';

  if (run?.status === 'active') {
    state = 'resume';
  } else if (run?.status === 'cleared') {
    state = 'cleared';
  }
  const entry: DungeonEntry = { ref, run, state };

  if (fame != null) {
    entry.fame = fame;
  }
  if (start > 0) {
    entry.start = start;
  }
  return entry;
}
