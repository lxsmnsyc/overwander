---
name: dungeon-run
version: 1
status: draft
defined_by: dungeon-runs
---

# Contract: dungeon-run

## Purpose

What a dungeon is, how a run is stored, and the server functions and registries every kind and the walking layer call. Used by dungeon-runs (provides), dungeon-fights, dungeon-entrances, dungeon-walking, the eight kind nodes and dungeon-standings.

## Interface

```ts
// src/model/dungeon-record.ts (shared by browser and server)
export const enum DungeonKind {
  Hideout = 1, Lair = 2, EliteFour = 3, // the League tower, Victory Road included
  VictoryRoad = 4, // reserved, unused: Victory Road is floors 1 to 3 of EliteFour
  Frontier = 5, EndlessStair = 6, CompanionTrail = 7,
  Summit = 8, // the legends' dungeon, added 2026-11-27
} // append-only

/** Which dungeon a player stands at. `key` is stable for one entrance. */
export interface DungeonRef {
  kind: DungeonKind;
  key: string;       // `${generation}:${kind}:${chunkX},${chunkY}:${cell}`
  cell: number;      // the entrance's cell in its chunk
  windowAt: number;  // the raid-style window the run belongs to; 0 for the Endless Stair
}

export type RunStatus = 'active' | 'failed' | 'cleared' | 'left';

export interface DungeonRunRecord {
  id: string;
  ref: DungeonRef;
  floor: number;             // 0 is the first floor
  status: RunStatus;
  party: string[];           // caught ids locked at the entrance, 1 to 6
  partner: number | null;    // Companion Trail only: the partner's id
  seedKey: string;           // `${ref.key}:${ref.windowAt}`, the floor generator's input
  startedAt: number;
}
```

Server functions (wrappers in `src/auth/dungeon.ts`, inner `'use server'` bodies in `src/server/dungeons.ts`; every argument is checked, writes use `requireUid`, reads `requireReader` and `readOnly`):

```ts
openDungeonRun(ref: DungeonRef, party: string[], partner?: number): Promise<DungeonRunRecord | 'cleared' | 'locked' | 'busy'>
readDungeonRun(ref: DungeonRef): Promise<DungeonRunRecord | null>          // the caller's active or last run this window
advanceDungeonRun(runId: string): Promise<DungeonRunRecord | 'refused'>    // up one floor, only when the stairs guard is beaten
failDungeonRun(runId: string): Promise<DungeonRunRecord>                   // also reached from a lost fight
clearDungeonRun(runId: string): Promise<DungeonRunRecord | 'refused'>      // only after the boss
leaveDungeonRun(runId: string): Promise<void>                              // status 'left'; the window stays open
claimDungeonStash(runId: string, stashId: string): Promise<DungeonStashPrize | 'taken' | 'refused'>
```

Fights (implemented by dungeon-fights, signatures frozen here):

```ts
startDungeonFight(runId: string, foeId: string, rented?: number[]): Promise<DungeonFightStart | 'refused' | 'beaten'>
settleDungeonFight(runId: string, foeId: string, battleId: string): Promise<DungeonFightResult>
// DungeonFightResult: { won: boolean; gold: number; run: DungeonRunRecord; prize?: DungeonPrize }

/** A kind registers the party each foe fields and what its win pays beyond gold. */
registerDungeonKind(kind: DungeonKind, spec: {
  roster(run: DungeonRunRecord, foe: DungeonFoe): Spawn[];   // the foe's party
  rules?: FrontierRule;                                      // house rule, Frontier only
  allies?(run: DungeonRunRecord): Spawn[];                   // AI partner's side, Companion Trail only
  onFoeWon?(run: DungeonRunRecord, foe: DungeonFoe): Promise<void>;
  onCleared?(run: DungeonRunRecord): Promise<void>;          // awards, marks, gifts
}): void
```

Entrances (implemented by dungeon-entrances):

```ts
/** Which dungeon, if any, stands on a landmark cell. Pure, from the chunk. */
dungeonAt(chunk: Chunk, cell: number): DungeonRef | null
registerDungeonEntrance(kind: DungeonKind, resolve: (chunk: Chunk, cell: number, landmark: Landmark) => DungeonRef | null): void
```

## Behavior

- A run is keyed by (player, `ref.key`, `ref.windowAt`). One active run per player and per key. A failed run may be reopened in the same window from floor 0; a cleared run refuses `open` until the window turns.
- Opening locks the party: the catches' `locked_at` is set (as a battle does) and held until the run ends. Candy, Nurse Joy, items, box moves, trades and evolution refuse a locked catch. HP, status and fainting stay on the catch rows between fights. Only the player's own medicine changes them.
- Losing any fight calls `failDungeonRun`. Failing and leaving release the lock. A sweep ends runs idle past `RUN_IDLE_LIMIT` and runs from past windows.
- The server derives the floor from `seedKey` with the dungeon-floor generator to check a claim: a stash exists, a stairs guard exists, a foe id is on this floor. The browser plays puzzles and the server never checks them.
- A fight pays once per (`ref.key`, `windowAt`, floor, room, player) through `grantGold(uid, amount, 'dungeon-reward')`. The Endless Stair pays only `'stair-milestone'`.
- Gold bands come from `src/overworld/stop/gold.ts`; the per-kind table (2 paying room fights per floor plus the guard) is a constant in `src/data/overworld/dungeon.ts`.
- Nothing here places anything on the ground.

## Stub

`src/server/dungeons.ts` ships an in-memory fake behind the same signatures only in tests (`test/dungeon/fake-runs.ts`), written by dungeon-runs. Consumers import types from `src/model/dungeon-record.ts`.

## Contract tests

`test/db/dungeon-runs.test.ts` (open, double open, lock refusals, fail then reopen, clear once per window, sweep) and `test/model/dungeon-record.test.ts`.

## Changes

- v1: initial draft, written during refinement. dungeon-runs may adjust field names before it freezes.
