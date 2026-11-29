---
name: dungeon-run
version: 18
status: frozen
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
  key: string;       // `${generation}:${kind}:${depth}:${chunkX},${chunkY}:${cell}`, depth 0 or 1
  cell: number;      // the entrance's cell in its chunk
  windowAt: number;  // the raid-style window, for the browser's own use; the server sets its own
}
export type DungeonGate = Pick<DungeonRef, 'kind' | 'key' | 'cell'>; // what the browser sends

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
  updatedAt: number;         // the last write, which the idle rule reads
  beaten: string[];          // foe ids beaten on the current floor, emptied by each climb
}
export interface DungeonStashPrize { stash: string; items: ItemStack[] }
export interface DungeonFightStart { battle: string }    // dungeon-fights may widen it
export interface DungeonPrize { items: ItemStack[] }     // dungeon-fights may widen it

export const DUNGEON_WINDOW = 3 * 60 * 60 * 1000;        // a raid's three hours, on the UTC clock
export const RUN_IDLE_LIMIT = 60 * 60 * 1000;
export const RUN_PARTY_LIMIT = 6;
getDungeonKey(generation, kind, chunkX, chunkY, cell): string
readDungeonKey(key): { generation; kind; chunkX; chunkY; cell } | null
getSharedWindow(now): number                             // the window every dungeon shares
getDungeonWindow(kind, now): number                      // the shared window; 0 for the Endless Stair
getSeedKey(ref): string
asDungeonRunRecord(data): DungeonRunRecord
isRunIdle(run, now), isRunLive(run, now): boolean
canReopenRun(last, now): 'open' | 'busy' | 'cleared'
```

Server functions (wrappers and their inner `'use server'` bodies in `src/auth/dungeon.ts`, which call `src/server/dungeons.ts` with the uid and `Date.now()`; every argument is checked, writes use `requireUid`, reads `requireReader` and `readOnly`). The browser signatures take `DungeonRef`; the wrapper sends only the `DungeonGate`, checked by `DUNGEON_GATE`:

```ts
openDungeonRun(ref: DungeonRef, party: string[], partner?: number): Promise<DungeonRunRecord | 'cleared' | 'locked' | 'busy' | 'barred'> // 'locked': a catch is busy; 'barred': the kind's lock refuses the player
readDungeonRun(ref: DungeonRef): Promise<DungeonRunRecord | null>          // the caller's active run whatever its window, otherwise their last run this window
advanceDungeonRun(runId: string): Promise<DungeonRunRecord | 'refused'>    // up one floor, only when the stairs guard is beaten
failDungeonRun(runId: string): Promise<DungeonRunRecord>                   // also reached from a lost fight
clearDungeonRun(runId: string): Promise<DungeonRunRecord | 'refused'>      // only after the boss
leaveDungeonRun(runId: string): Promise<void>                              // status 'left'; the window stays open
claimDungeonStash(runId: string, stashId: string): Promise<DungeonStashPrize | 'taken' | 'refused'>
```

Server only (`src/server/dungeons.ts` and `src/server/locks.ts`):

```ts
registerDungeonStash(kind, roll: (run: DungeonRunRecord, stash: FloorStash) => ItemStack[]): void
getRunFloor(run): Floor  // a cache over drawRunFloor, dropped when getRunFloorVersion() moves
markDungeonFoeBeaten(uid, runId, foeId, now): Promise<DungeonRunRecord | 'refused'>
hasClearedDungeon(uid, key): Promise<boolean>
sweepDungeonRuns(now): Promise<number>
isCatchLocked(caught)    // true while fighting or while caught.dungeon_run is set
isCatchFighting(caught)  // the battle stamp alone
getCatchRun(caught): string | null
```

Floors (pure, no `server-only`; the browser and the server draw the same floor from the same module):

```ts
// src/overworld/dungeon/run-floor.ts
export interface RunFloorSpec { kind: DungeonKind; draw: (run: DungeonRunRecord) => Floor } // from run.seedKey and run.floor only
registerRunFloor(kind, draw): void      // tests and stubs
drawRunFloor(run): Floor                // the kind's drawing, or the plain floor with one guard
getRunFloorKinds(): DungeonKind[]
getRunFloorVersion(): number            // bumped by each registration, for caches

// src/overworld/dungeon/kinds/<kind>.ts, loaded by eager glob and called on first use
export default function createXFloors(): RunFloorSpec
```

A kind file holds the floor drawing only: it never imports `server-only` or a server module, because both bundles load the folder. Rosters stay in `registerDungeonKind` and the stash roll in `registerDungeonStash`. Two files for one kind throw.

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
  onFoeWon?(run: DungeonRunRecord, foe: DungeonFoe, tx: Tx): Promise<void>; // inside the settle's transaction, once per foe
  onCleared?(run: DungeonRunRecord, tx: Tx): Promise<void>;  // awards, marks, gifts; own transaction after the clear commits, run again for a run already cleared, so idempotent
}): void
```

Entrances (implemented by dungeon-entrances; pure, shared by browser and server):

```ts
// src/model/dungeon-record.ts
getDungeonKey(generation, kind, depth, chunkX, chunkY, cell): string
readDungeonKey(key): { generation; kind; depth; chunkX; chunkY; cell } | null  // depth 0 or 1, else null

// src/overworld/dungeon/entrances.ts
dungeonAt(chunk: Chunk, cell: number, now?: number): DungeonRef | null  // windowAt from now, 0 without it
registerDungeonEntrance(kind, resolve: (chunk, cell, landmark) => DungeonRef | null): void
export interface GateSite { label: string; anchor?: number; chance?: number }
export type GatePlan = (chunk: Chunk, landmarks: ReadonlyMap<number, Landmark>) => GateSite[]; // never reads chunk.getLandmarkCells
registerDungeonGate(kind, plan: GatePlan): void  // placed only while the kind also has a resolver
resetDungeonEntrances(): void                    // tests only
createEntranceRef(chunk, cell, kind): DungeonRef // on the chunk's own layer
registerEntranceStyle(kind, style: GateStyle): void
getEntranceStyle(chunk, cell): GateStyle | null  // for the board's gates map
findDungeonEntrance(world: World, gate: DungeonGate): DungeonRef | null // on the key's own layer
GATE_SHADE = 4; getGateShade(cell): number[]     // the cells the emblem hangs over
```

- `Landmark.DungeonGate` is placed, never rolled: it has no yaml record, so no biome pool or live world moves. Gates are placed after scenery, one draw stream per site (`${seed}dungeon-gates:${kind}:${label}:${anchor}`). A gate needs flat dry ground, walkable ground south, and its 4 shade cells north inside the chunk and empty, so none stands in a chunk's top 4 rows.
- The entrance and gate registries seal on the first `placeDungeonGates` (the first chunk read). Registering after that throws. A kind registers from its file in `src/overworld/dungeon/kinds/`, loaded by eager glob and run before the seal, never from a lazily imported module. The first kind node builds that loader.
- With no gate plan registered, chunks are identical to before (pinned by the fingerprint and 2000-chunk digests on both layers).

Gate states (implemented by dungeon-gate-states):

```ts
// src/model/dungeon-record.ts (shared)
export type GateAnswer = 'cleared' | 'locked';
export interface GateRead { windowAt: number; gates: [key: string, answer: GateAnswer][] }

// src/server/dungeon-gates.ts (server only)
export interface DungeonAccount { awards: ReadonlySet<Awards> }   // may widen (a legend's mark)
export type DungeonLockCheck = (account: DungeonAccount, key: string) => boolean; // key: the entrance's key
registerDungeonLock(kind: DungeonKind, check: DungeonLockCheck): void   // one per kind, a second throws
resetDungeonLocks(): void                                            // tests only
isDungeonBarred(sql: Sql | Tx, uid, kind, key: string): Promise<boolean> // false with no query when the kind has no check
readDungeonGates(uid, keys: string[], now): Promise<GateRead>       // windowAt is getSharedWindow(now)

// src/auth/dungeon.ts (browser)
readDungeonGates(keys: string[]): Promise<GateRead>  // requireReader, readOnly, ID_BATCH, first 50 keys
openDungeonRun(...): Promise<DungeonRunRecord | 'cleared' | 'locked' | 'busy' | 'barred'>
```

- A gate reads Cleared when the player cleared a run at its key in the current window (the run's own window, 0 for the Endless Stair), Locked when its kind's lock check refuses the player (a lock wins over a clear), else Open. One read per board build, merged per key and window in the browser; a failed read leaves gates as they stood and is asked again after 30 s; the next read is scheduled from the answer's `windowAt` against `serverNow()`.
- `openDungeonRun` runs `isDungeonBarred` after its shape checks and before any write, and answers `'barred'`.

Start floors, kind registration and entrances (v8, built by dungeon-elite-four):

```ts
// src/server/dungeon-registry.ts (server only; re-exported by dungeon-fights.ts, dungeon-gates.ts and dungeons.ts)
export type DungeonStartFloor = (transaction: Tx, uid: string, ref: DungeonGate) => number | Promise<number>;
registerDungeonStart(kind: DungeonKind, start: DungeonStartFloor): void // floor 0 for a kind with none
// registerDungeonKind, registerDungeonLock and resetDungeonLocks live here too

// src/server/dungeon-kinds.ts
loadDungeonKinds(): void // registers every kind's roster, lock and start floor, once

// src/overworld/dungeon/entrances.ts
export interface KindEntrance { kind: DungeonKind; resolve: EntranceResolver; plan?: GatePlan; style?: GateStyle }
hasDungeonEntrance(kind: DungeonKind): boolean
// a kind file in src/overworld/dungeon/kinds/ may export createEntrance(): KindEntrance
```

- `openDungeonRun` asks the kind's start floor inside the open's transaction and writes it as the run's `floor`.
- `openDungeonRun` throws `invalid` when the kind resolves its entrances and `findDungeonEntrance(getWorld(), gate)` is null. A kind node registers its entrance resolver no later than its roster.
- The fights, `isDungeonBarred`, `readDungeonGates` and the start floor call `loadDungeonKinds()` before they read. A kind's server module imports only `dungeon-registry.ts`, so no import cycle forms. A new kind adds one call to `loadDungeonKinds`.
- `entrances.ts` reads `createEntrance` from each kind file by the same eager glob as `run-floor.ts`, before the seal. `resetDungeonEntrances()` forgets the kind files too.

Climb hook and start choice (v9, built by dungeon-victory-road):

```ts
// src/server/dungeon-registry.ts
interface DungeonKindSpec { /* ... */ onClimbed?(run: DungeonRunRecord, transaction: Tx): Promise<void> } // a throw undoes the climb
export type DungeonStartFloor = (connection: Sql | Tx, uid: string, ref: DungeonGate) => number | Promise<number>;

// src/server/dungeons.ts
openDungeonRun(uid, ref, party, partner, now, from?: 'start')
readDungeonStart(uid, ref: DungeonGate): Promise<number> // 0 for a kind with no start floor

// src/auth/dungeon.ts (browser)
openDungeonRun(ref, party, partner?, from?: 'start') // RUN_START: v.nullable(v.literal('start'))
readDungeonStart(ref): Promise<number>               // requireReader, readOnly
```

- `advanceDungeonRun` calls the kind's `onClimbed` after the floor update and before the commit.
- `from: 'start'` opens at floor 0 and skips the kind's start floor. A gate whose start floor is above 0 offers both starts.

## Behavior

- A run is keyed by (player, `ref.key`, window). One active run per player and per key, and one per gate (a partial unique index; a second answers `'busy'`). A failed run may be reopened in the same window from floor 0; a cleared run refuses `open` until the window turns.
- A clear counts in its run's own window (`run.ref.windowAt`), not the window it happened in. A run opened in W and cleared after the turn counts for W, so the gate stays open for a fresh run in the new window. Anything keyed per window (purses, the Hall of Fame, "cleared this window") reads `run.ref.windowAt`, never `now`.
- A run keeps the window it opened in until it is cleared, failed, left or idle past `RUN_IDLE_LIMIT`: the window turning over never ends it. Its floors, stashes and purses stay keyed by its own window.
- The window is `floor(now / DUNGEON_WINDOW) * DUNGEON_WINDOW` on the server's UTC clock (`getSharedWindow`), always 0 for the Endless Stair. The caller's `windowAt` never crosses the wire; the returned run carries the server's window.
- Opening locks the party through `caught.dungeon_run`, set in the open's transaction and cleared when the run fails, clears, is left or is swept. `locked_at` stays the battles'. `isCatchLocked` answers true for either, so every writer that refuses a fighting catch (candy, Nurse Joy, items, box moves, trades, evolution) refuses a catch in a run. HP, status and fainting stay on the catch rows between fights.
- The player's own medicine heals a run-locked catch: `useHealingItem` refuses only a catch in a live battle (`isCatchFighting`). Nurse Joy, candy, items and evolution still refuse it.
- An unknown run id, or another player's, throws the `not-yours` refusal from every call. `'refused'` means the caller's own run cannot make that move. `openDungeonRun` throws `invalid` for a malformed key, a bad party (0, more than 6, a repeat, an egg or guarded pokemon, nobody standing) or a partner off the Companion Trail; `not-yours` for a catch the player does not own; and answers `'locked'` for a catch in a battle, another run, or a raid or duel lobby.
- `advanceDungeonRun` climbs when the floor has stairs and every `guard` on it is beaten (no guard: climbs freely). `clearDungeonRun` needs a floor with no stairs, at least one `boss`, and every boss beaten. A kind with no file in `kinds/` climbs plain floors with one guard each and no boss.
- Losing any fight calls `failDungeonRun`. Failing and leaving release the lock. The sweep ends runs idle past `RUN_IDLE_LIMIT` with status `'left'`. It runs throttled to once per 5 minutes from `writeSnapshotWindow`, not awaited and never failing the player's write, and on the player's own runs before each open. A walked-away party stays locked until one of those runs.
- The server derives the floor from `seedKey` with the dungeon-floor generator to check a claim: a stash exists, a stairs guard exists, a foe id is on this floor. The browser plays puzzles and the server never checks them.
- A stash pays once per (entrance, window, stash id): the marker `${seedKey}:${stash.id}` in `dungeon_paid`, with the kind's `stash()` roll and the bag grant in the marker's transaction.
- A fight pays once per (`ref.key`, window, floor, room, player): the marker `${ref.key}:${ref.windowAt}:fight:${foe.id}` in `dungeon_paid`, with the gold moved by `moveGoldIn` under `'dungeon-reward'` in the same transaction as the mark and `onFoeWon`. The Endless Stair pays only `'stair-milestone'`. Kind hooks write only through the `tx` they are handed.
- A fight's battle id is `dungeon:${runId}:${foeId}:${docId}`. Before staging, `startDungeonFight` reads the run's own battles: an unsettled won fight is settled (answering `'beaten'` for that foe), and an unsettled fight that was lost, drawn, timed out, or still going (a reload; the one named rule `isFledWithinTimeout`) fails the run and answers `'refused'`. The browser clear (`clearDungeonRun` in `src/auth/dungeon.ts`) answers a run already cleared with the run, re-running `onCleared`.
- Gold bands come from `src/overworld/stop/gold.ts`; the per-kind table (2 paying room fights per floor plus the guard) is a constant in `src/data/overworld/dungeon.ts`.
- Nothing here places anything on the ground.
- For later nodes: dungeon-fights calls `markDungeonFoeBeaten` on a win and must let its fight snapshot accept catches held by this run (`publishTeamSnapshot` refuses any `isCatchLocked` catch today). dungeon-entrances fills `windowAt` for the browser and should check that an entrance stands at the key's cell. The box does not yet grey out a catch held by a run.

## Stub

`src/server/dungeons.ts` ships an in-memory fake behind the same signatures only in tests (`test/dungeon/fake-runs.ts`), written by dungeon-runs. Consumers import types from `src/model/dungeon-record.ts`.

## Contract tests

`test/db/dungeon-runs.test.ts` (`test/game/dungeon/run-floor.test.ts` holds `drawRunFloor` equal to `getRunFloor` per kind; vitest sees one bundle, so it proves the cache and the shared module, not the two bundles; and open, double and racing opens, lock refusals, medicine during a run, fail then reopen, clear once per window, racing stash claims, another player refused, sweep) and `test/model/dungeon-record.test.ts`.

Named foes (v10, built by dungeon-summit):

```ts
// src/overworld/dungeon/fights/index.ts (pure)
export interface FoeFace { name: string; sprite: string }
// src/server/dungeon-registry.ts
interface DungeonKindSpec { /* ... */ describeFoe?(run: DungeonRunRecord, foe: DungeonFoe, floor: Floor): FoeFace | null }
```

- `startDungeonFight` writes `opponent = face.name` and `opponent_sprite = face.sprite`; with no face, the label and no sheet as before. A kind takes the sprite from `getFoeSheet`, so the battle row and the board show the same sheet.

Tag battles, prizes and heals (v11, built by dungeon-companion-trail):

```ts
// src/model/dungeon-record.ts
export interface DungeonClearPrize { gold: number; gift?: { item: Items } | { egg: Species } }
export type DungeonClearAnswer = DungeonRunRecord & { prize?: DungeonClearPrize };
// src/server/dungeon-registry.ts
interface DungeonKindSpec {
  roster(run, foe): Spawn[] | Spawn[][];                                        // one party, or one per trainer
  onFoeWon?(run, foe, transaction): Promise<DungeonFoeWin | void>;               // DungeonFoeWin { healed?: boolean }
  onCleared?(run, transaction, context: DungeonClearContext): Promise<DungeonClearPrize | void>;
}
export interface DungeonClearContext { uid: string; boostGold(payKey: string, base: number): number }
startDungeonFight(...): Promise<DungeonFightStart | 'beaten-healed' | 'refused' | 'beaten'> // DungeonFightStart and DungeonFightResult carry healed?
clearDungeonRunAndReward(uid, runId, now): Promise<DungeonClearAnswer | 'refused'>
```

- Each party of a roster is its own foe team on `STOP_ALLIANCE`; the first foe stays at 0 and the player at 1, then the partner and further foe teams. The fight is won once every foe team is down. One party stages as before.
- `clearDungeonRunAndReward` reads the buddy before the hook's transaction, bumps `GoldEarned` by `prize.gold` after the commit, and answers `prize` when the hook resolved one (again on a retry of the clear that paid it).
- `openDungeonRun` throws `invalid` for a Companion Trail run whose partner is not the one at its gate.

Level bands, climb prizes and gate order (v12, built by dungeon-endless-stair):

```ts
// src/server/dungeon-registry.ts
interface DungeonKindSpec {
  // v15: answers an outfit beside the band; left out, the tier's band and outfit stand
  levels?(run: DungeonRunRecord, foe: DungeonFoe, party: readonly number[]): DungeonLevels;
  onClimbed?(run, transaction, context: DungeonClearContext): Promise<DungeonClearPrize | void>;
}
advanceDungeonRun(uid, runId, now): Promise<DungeonClearAnswer | 'refused'> // browser: advanceDungeonRun(runId)
dropDungeonRun(uid, runId, now): Promise<DungeonRunRecord | 'refused'> // v16, browser: dropDungeonRun(runId). One floor down, never below 0, never ends the run, pays nothing, only adds to beaten
// src/overworld/dungeon/entrances.ts
GATE_ORDER: DungeonKind[]   // append-only, a new kind at the end
listGateKinds(): DungeonKind[]
```

- `advanceDungeonRun` reads the buddy before the climb's transaction, hands `onClimbed` the context, answers `prize` when the hook resolved one and bumps `GoldEarned` after the commit.
- Gates are placed in `GATE_ORDER`, the order kinds were added; a kind missing from it (a test's plan) comes after, by number. A kind added later never moves another kind's gates.

Per-run rules, async rosters and party limits (v13, built by dungeon-frontier):

```ts
// src/server/dungeon-registry.ts
interface DungeonKindSpec {
  roster(run, foe): Spawn[] | Spawn[][] | Promise<Spawn[] | Spawn[][]>; // may read the account
  rules?(run: DungeonRunRecord): FrontierRule;                          // per run, was a constant
  partyLimit?(key: string): number;                                     // left out: RUN_PARTY_LIMIT
}
// src/overworld/stop/house.ts (pure)
applyHouseRule(party, { stripped, panel }): CatchSnapshot[]
```

- `openDungeonRun` throws `invalid` for a party over the kind's `partyLimit`, before any write.
- `startDungeonFight` stages every fight under `rules(run)`, keyed by the fight's pay key so a reload stages the same fight (curtain, panel and weather, bare hands, the rental table, the Dome's and Hall's counter parties). The rule is written on the battle row.

Awards (v14, built by dungeon-standings):

```ts
// src/model/dungeon-record.ts
export interface DungeonFightStart { battle: string; healed?: boolean; award?: Awards }
// DungeonFightResult and DungeonClearPrize carry award?: Awards; DungeonFoeWin { healed?, award? }
export interface DungeonFoeBeatenAward { beaten: 'beaten' | 'beaten-healed'; award: Awards }
export type DungeonStartAnswer = DungeonFightStart | 'beaten-healed' | DungeonFoeBeatenAward | 'refused' | 'beaten';
isFightStart(answer: DungeonStartAnswer): answer is DungeonFightStart
// src/server/dungeon-party.ts
grantAwardIn(transaction, uid, award, now): Promise<boolean>  // true only for the grant (wins = 1)
```

- A kind names an award only the first time it is granted. A start that settles a win nobody settled answers its award; a retried clear of the same run names its award again through a `${payKey}:award:${award}` marker.
- Callers narrow a start answer with `isFightStart`, never `typeof answer === 'string'`.

## Changes

- v1: initial draft, written during refinement. dungeon-runs may adjust field names before it freezes.
- v2 (2026-11-28): frozen by dungeon-runs. Lock through `caught.dungeon_run`; server-side window, gate-only input; `updatedAt`, `beaten`, prize types; `registerDungeonFloors`, `markDungeonFoeBeaten`; `not-yours` from every call; medicine allowed during a run. See [the change request](dungeon-run.change-request.md).
- v3 (2026-11-28): a run outlives its window (maintainer's decision); the sweep ends idle runs only. Built by dungeon-run-window.
- v4 (2026-11-28): floors are drawn by the shared `run-floor.ts` and `kinds/` files; `registerDungeonFloors` becomes `registerDungeonStash` (the stash roll only). Built by dungeon-walking.
- v5 (2026-11-28): the dungeon key carries the layer; gate placement (`registerDungeonGate`, `GateSite`, `GatePlan`), styles, `findDungeonEntrance`, `GATE_SHADE`; registries seal on the first chunk read; optional `now` on `dungeonAt`. Built by dungeon-entrances.
- v6 (2026-11-28): kind hooks take the transaction; fights settle in one transaction; an unsettled fight is settled or fails the run at the next start. Built by dungeon-fights.
- v7 (2026-11-28): gate states (`readDungeonGates`, `GateRead`, `GateAnswer`), kind lock checks (`registerDungeonLock`, `isDungeonBarred`), and the open's `'barred'` answer. Built by dungeon-gate-states.
- v8 (2026-11-28): lock checks take the entrance key; kinds set a start floor (`registerDungeonStart`); server registries in `dungeon-registry.ts`, loaded by `loadDungeonKinds()`; kind files export `createEntrance()`; `openDungeonRun` refuses a key where a resolving kind has no entrance. Built by dungeon-elite-four.
- v9 (2026-11-28): `onClimbed` kind hook; `openDungeonRun(..., from?: 'start')` and `readDungeonStart`; `DungeonStartFloor` takes `Sql | Tx`. Built by dungeon-victory-road.
- v10 (2026-11-29): `describeFoe` names a fight's opponent on the battle row, in the board's sheet. Built by dungeon-summit.
- v11 (2026-11-29): rosters of several foe parties (tag battles), clear prizes and the clear context, `healed` on wins, the trail's partner check on open. Built by dungeon-companion-trail.
- v12 (2026-11-29): `levels` kind hook; `onClimbed` takes the clear context and may resolve a prize, which the climb answers; gates placed in `GATE_ORDER`. Built by dungeon-endless-stair.
- v13 (2026-11-29): rosters may be async; `rules(run)` per run; `partyLimit`; house rules staged in `startDungeonFight` by pay key. Built by dungeon-frontier.
- v14 (2026-11-29): awards on fight results, start answers and clear prizes, named only on the first grant. Built by dungeon-standings.
- v15 (2026-11-29): the `levels` hook answers `DungeonLevels { levels: LevelBand; outfit?: StopOutfit }`, merged over the tier's staging. Built by dungeon-stair-growth.
- v16 (2026-11-29): `dropDungeonRun`, one floor down for a cracked floor's fall. Built by dungeon-gimmicks-floor.
- v17 (2026-11-29): `staged` foes, items on a win (`DungeonFoeWin.items`, fight start and beaten answers), `DungeonClearPrize.encounter`, `GateSite.reach`, `DungeonClearContext.buddy` and `afterCleared`, sight-0 stairs guards walked into. See the v16 to v17 change request for the shapes. Built by dungeon-lairs.
- v18 (2026-11-29): `KindEntrance.isOpen` per window, `dungeonAt`/`findDungeonEntrance` take `now`, `heldDungeonAt` to resume a run, `HIDEOUT_OPENS_AT`; an open for a shut window is refused `invalid` (`hideout-closed`). See the v17 to v18 change request. Built by dungeon-hideouts.
