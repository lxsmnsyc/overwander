import { readDungeonRun } from '../../auth/dungeon';
import type { DungeonRef, DungeonRunRecord } from '../../model/dungeon-record';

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
}

/**
 * Read what an entrance offers. The server's answer decides: it hands
 * back the active run whatever its window, or else the last run this
 * window, so a cleared run there means the gate is shut until the
 * window turns. A failed or left run opens again from floor 0
 */
export default async function readDungeonEntry(ref: DungeonRef): Promise<DungeonEntry> {
  const run = await readDungeonRun(ref);

  if (run?.status === 'active') {
    return { ref, run, state: 'resume' };
  }
  if (run?.status === 'cleared') {
    return { ref, run, state: 'cleared' };
  }
  return { ref, run, state: 'open' };
}
