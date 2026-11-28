# Change request: dungeon-run v1 (draft) to frozen

- From node: dungeon-runs
- Status: accepted
- Decision: accepted on 2026-11-28 after two review rounds; folded into v2. The maintainer decided on 2026-11-28 that a turning window does not end a live run (contract v3).

## Problem

The draft could not be built exactly as written.

1. The advance and clear rules need to know which foes the run has beaten on its floor, and the idle rule needs the time of the last write. `DungeonRunRecord` carries neither.
2. The draft locks the party through `locked_at`. That stamp expires after `BATTLE_TIMEOUT`, which a run outlasts, and a dungeon fight would overwrite it. The brief asks for a `caught.dungeon_run` column instead.
3. `windowAt` comes from the caller. The brief says the server's clock decides windows, and `dungeonAt` is pure, so it cannot know the time. The draft does not say how a window is counted, and a window the server throws away should not be part of what the caller sends.
4. `DungeonStashPrize`, `DungeonFightStart` and `DungeonPrize` are named but never defined.
5. The draft puts the inner `'use server'` bodies in `src/server/dungeons.ts`. The repo's pattern (`CLAUDE.md`, `src/auth/stops.ts`) puts them in `src/auth/`, and `src/server/` takes a uid.
6. "Another player's run refuses every call" has no refusal shape for `failDungeonRun` and `leaveDungeonRun`, which return no refusal value.
7. The kind nodes need a way to say how their floors are drawn and what a stash holds, and dungeon-fights needs a way to mark a foe beaten. The draft has neither.
8. "Only the player's own medicine changes them" conflicts with `useHealingItem`, which refused any locked catch.

## Proposed change

```ts
// src/model/dungeon-record.ts
export interface DungeonRunRecord {
  id: string; ref: DungeonRef; floor: number; status: RunStatus;
  party: string[]; partner: number | null; seedKey: string; startedAt: number;
  updatedAt: number;   // the last write, which the idle rule reads
  beaten: string[];    // foe ids beaten on the current floor, emptied by each climb
}
export interface DungeonStashPrize { stash: string; items: ItemStack[] }
export interface DungeonFightStart { battle: string }    // dungeon-fights may widen it
export interface DungeonPrize { items: ItemStack[] }     // dungeon-fights may widen it

export type DungeonGate = Pick<DungeonRef, 'kind' | 'key' | 'cell'>; // what the browser sends
export const DUNGEON_WINDOW = 3 * 60 * 60 * 1000;        // a raid's three hours, on the UTC clock
export const RUN_IDLE_LIMIT = 60 * 60 * 1000;
export const RUN_PARTY_LIMIT = 6;
getDungeonKey(generation, kind, chunkX, chunkY, cell): string
readDungeonKey(key): { generation; kind; chunkX; chunkY; cell } | null
getSharedWindow(now): number                             // the window every dungeon shares
getDungeonWindow(kind, now): number                      // the shared window; 0 for the Endless Stair
getSeedKey(ref): string
asDungeonRunRecord(data): DungeonRunRecord
isRunIdle(run, now), isRunPastWindow(run, now), isRunLive(run, now): boolean
canReopenRun(last, now): 'open' | 'busy' | 'cleared'

// src/server/dungeons.ts (server only; takes a DungeonGate, and the auth wrappers pass Date.now() as `now`)
registerDungeonFloors(kind, spec: {
  floor(run: DungeonRunRecord): Floor;
  stash?(run: DungeonRunRecord, stash: FloorStash): ItemStack[];
}): void
getRunFloor(run): Floor
markDungeonFoeBeaten(uid, runId, foeId, now): Promise<DungeonRunRecord | 'refused'>
hasClearedDungeon(uid, key): Promise<boolean>
sweepDungeonRuns(now): Promise<number>

// src/server/locks.ts
isCatchLocked(caught)    // true while fighting or while caught.dungeon_run is set
isCatchFighting(caught)  // the battle stamp alone
getCatchRun(caught): string | null
```

Behavior changes:

- The lock is `caught.dungeon_run`, set by `openDungeonRun` in its transaction and cleared when the run fails, clears, is left or is swept. `locked_at` is left to battles. `isCatchLocked` answers true for either, so the 28 writers that refuse a fighting catch refuse a catch in a run.
- The window is `floor(now / DUNGEON_WINDOW) * DUNGEON_WINDOW` on the server's UTC clock (`getSharedWindow`), and always 0 for the Endless Stair. `openDungeonRun(ref)` and `readDungeonRun(ref)` keep `DungeonRef` in the browser signature, but the wrapper sends only the gate (`kind`, `key`, `cell`), checked by `DUNGEON_GATE`, so `windowAt` never crosses the wire. The returned run carries the server's window.
- The inner `'use server'` bodies live in `src/auth/dungeon.ts`. `src/server/dungeons.ts` takes the uid and `now`.
- An unknown run id, or another player's, throws the `not-yours` refusal from every call. `'refused'` means the caller's own run cannot make that move.
- `openDungeonRun` throws `invalid` for a malformed key (another generation, kind or cell), a party of 0 or more than 6 or with a repeat, a partner off the Companion Trail, an egg or guarded pokemon, or a party with nobody standing. It throws `not-yours` for a catch the player does not own. It answers `'locked'` for a catch in a battle, in another run, or waiting in a raid or duel lobby.
- `advanceDungeonRun` climbs when the floor has stairs and every `guard` on it is beaten. A floor with stairs and no guard climbs freely. `clearDungeonRun` needs a floor with no stairs, at least one `boss`, and every boss beaten.
- A stash pays once per (entrance, window, stash id). The marker key is `${seedKey}:${stash.id}` in `dungeon_paid`. The kind's `stash()` roll and the bag grant run in the marker's transaction.
- The sweep ends a stale run with status `'left'`. It runs throttled to once per 5 minutes from `writeSnapshotWindow` when a window turns over, without being awaited, and its errors are logged, never thrown to the player's write. It also runs on the player's own runs before each open. A walked-away party stays locked until one of those runs.
- The player's own medicine heals a run-locked catch: `useHealingItem` refuses only a catch in a live battle (`isCatchFighting`). Nurse Joy, candy, items and evolution still refuse it.
- A kind with no `registerDungeonFloors` entry climbs plain floors with one guard each and no boss, so it can be walked but never cleared.

## Impact

- dungeon-fights: calls `markDungeonFoeBeaten` on a won fight and replaces the two stubs. Its fight snapshot must accept catches whose `dungeon_run` is this run (`publishTeamSnapshot` refuses any `isCatchLocked` catch today).
- dungeon-entrances: `dungeonAt` fills `windowAt` with `getDungeonWindow(kind, serverNow())` for the browser's own use; the server ignores it. `openDungeonRun` checks the key's shape and generation, but nothing yet checks that an entrance stands at that cell.
- Kind nodes: register their floors and stash prizes with `registerDungeonFloors`.
- Browser: `isLockLive` in `src/model/battle-lock.ts` reads only `lockedAt`, so the box does not yet grey out a catch held by a run, and the `locked` box search reads only `locked_at`.
