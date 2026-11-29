# Change request: dungeon-run v3 to v4

- From node: dungeon-walking
- Status: accepted
- Decision: accepted on 2026-11-28 after two review rounds; folded into v4, with the kind-file import rule and the note on what the contract test can prove.

## Problem

The browser walks the floor a run stands on, and the server checks every claim against the floor it derives for the same run. In v3 the only way a kind says how its floors are drawn is `registerDungeonFloors` in `src/server/dungeons.ts`, which is server-only. The browser cannot read it, so it can only guess at the default floor. Once a kind registers floors of its own, the walker and the server would disagree: a foe, a stash or the stairs on one floor and not on the other.

## Proposed change

```ts
// src/overworld/dungeon/run-floor.ts (pure, no server-only; browser and server read it)
export interface RunFloorSpec {
  kind: DungeonKind;
  draw: (run: DungeonRunRecord) => Floor;   // from run.seedKey and run.floor only
}
registerRunFloor(kind: DungeonKind, draw: (run: DungeonRunRecord) => Floor): void  // tests and stubs
drawRunFloor(run: DungeonRunRecord): Floor   // the kind's drawing, or the plain floor with one guard
getRunFloorKinds(): DungeonKind[]            // the kinds that draw their own floors
getRunFloorVersion(): number                 // bumped by each registration, for caches

// src/overworld/dungeon/kinds/<kind>.ts
export default function createXFloors(): RunFloorSpec
// loaded by import.meta.glob('./kinds/*.ts', { eager: true }) and called on first use,
// as puzzles/ is: a kind file never registers at import, and the folder holds no helpers

// src/server/dungeons.ts (server only)
registerDungeonStash(kind: DungeonKind, roll: (run: DungeonRunRecord, stash: FloorStash) => ItemStack[]): void
getRunFloor(run): Floor   // a cache over drawRunFloor, dropped when getRunFloorVersion() moves
```

- `registerDungeonFloors(kind, { floor, stash })` is removed. Its `floor` becomes a kind file in `kinds/` (or `registerRunFloor` in tests). Its `stash` becomes `registerDungeonStash`.
- Rosters, house rules, `markDungeonFoeBeaten` and the stash roll stay server only.
- The behaviour line "A kind with no `registerDungeonFloors` entry climbs plain floors with one guard each and no boss" now reads "A kind with no file in `kinds/`".

## Contract tests

`test/game/dungeon/run-floor.test.ts`: `drawRunFloor(run)` deep-equals `getRunFloor(run)` for every registered kind and every `DungeonKind`, over 3 seeds and 3 floors. A kind registered after the server has kept a floor is followed by the server's next read.

## Callers changed

- `test/db/dungeon-runs.test.ts`: `registerRunFloor(DungeonKind.Hideout, drawFloor)` and `registerDungeonStash(DungeonKind.Hideout, ...)` in place of `registerDungeonFloors`.
- `src/game/dungeon/store.ts` draws through `drawRunFloor`.

# Change request: dungeon-run v4 to v5

- From node: dungeon-entrances
- Status: accepted
- Decision: accepted on 2026-11-28 after two review rounds; folded into v5, with the rule that kinds register from their kind files before the seal.

## Problem

The Entrances section has `dungeonAt(chunk, cell)` and `registerDungeonEntrance(kind, resolve)` only. That covers a kind standing on a landmark the world already lays (`EliteFour`, `Champion`, `FrontierBrain`, `TeamRocket`, a lair). It gives a kind with no landmark of its own (the Endless Stair, the Companion Trail, a lair's dungeon beside the lair) no way to say where its `DungeonGate` goes. Three smaller gaps:

- `dungeonAt` is pure from the chunk, but `DungeonRef.windowAt` is a clock value the behaviour section says dungeon-entrances fills for the browser.
- The behaviour section asks dungeon-entrances to let the server check that an entrance stands at a key's cell. The server needs one call for that.
- The board needs the gate style of the dungeon on a cell, and the gate registry is keyed by `GateStyle`, not by `DungeonKind`.
- The key `${generation}:${kind}:${chunkX},${chunkY}:${cell}` has no layer. A surface chunk and the cave under it share coordinates and cells, so a surface entrance and a cave entrance on the same cell would be one dungeon.

## Proposed change

```ts
// src/model/dungeon-record.ts
DungeonRef.key: `${generation}:${kind}:${depth}:${chunkX},${chunkY}:${cell}`
getDungeonKey(generation, kind, depth, chunkX, chunkY, cell): string
readDungeonKey(key): { generation; kind; depth; chunkX; chunkY; cell } | null  // depth is 0 or 1, else null

// src/overworld/dungeon/entrances.ts (pure, shared by browser and server)
dungeonAt(chunk: Chunk, cell: number, now?: number): DungeonRef | null  // windowAt = getDungeonWindow(kind, now), 0 without now
registerDungeonEntrance(kind: DungeonKind, resolve: EntranceResolver): void       // throws when registered twice, or after the first chunk is read

export interface GateSite { label: string; anchor?: number; chance?: number }
export type GatePlan = (chunk: Chunk, landmarks: ReadonlyMap<number, Landmark>) => GateSite[];
registerDungeonGate(kind: DungeonKind, plan: GatePlan): void   // placed only while the kind also has a resolver; throws after the first chunk is read
resetDungeonEntrances(): void                                    // tests only: forgets every registration and opens the registries again
createEntranceRef(chunk, cell, kind): DungeonRef                 // the key a resolver answers, on the chunk's own layer, windowAt 0
registerEntranceStyle(kind: DungeonKind, style: GateStyle): void
getEntranceStyle(chunk, cell): GateStyle | null                  // for the board's `gates` map
findDungeonEntrance(world: World, gate: DungeonGate): DungeonRef | null  // for openDungeonRun, on the layer the key names
GATE_SHADE = 4; getGateShade(cell): number[]                     // the cells the emblem hangs over
```

- A gate is placed after the rolled landmarks and the scenery, by `Chunk.getLandmarkCells`, and joins that map as `Landmark.DungeonGate`. Its draws are `world.draws(`${chunk.seed}dungeon-gates:${kind}:${label}:${anchor}`)` (rolls `gate-kind`, then `gate-cell`), one stream per kind and site, so a kind added later never moves another kind's gates on the first generation.
- Registration is closed by the first placement, which is the first chunk read: a chunk keeps its landmarks once read, so a late kind would leave the chunks read before it without its gates. Every kind registers when its module loads, before any chunk is read.
- A `GatePlan` reads the `landmarks` it is handed and never `chunk.getLandmarkCells()` or `chunk.getLandmarkArea()`: it runs while those are built, so asking for them recurses.
- With an anchor, the gate stands two steps from it, just outside its ring. Without one, anywhere free in the chunk. It needs dry, flat ground off every landmark's ring and the scenery's, a walkable cell south of it, and its 4 cells north (in the chunk) empty.
- The key carries the layer, so `findDungeonEntrance` reads the chunk on the layer the key names, whichever layer the world it is handed is.

## Contract tests

`test/overworld/dungeon/entrances.test.ts`.

## Callers changed

- `getDungeonKey` callers: `test/model/dungeon-record.test.ts`, `test/model/dungeon-record.fake.test.ts`, `test/db/dungeon-runs.test.ts`, and the literal keys in `test/game/dungeon/store.test.ts` and `test/game/dungeon/entrance.test.ts`. `checkRef` in `src/server/dungeons.ts` reads the parts by name and needs no change. `test/dungeon/fake-runs.ts` never builds or reads a key, so it needs no change either. No run rows exist yet, so there is no migration.
- `openDungeonRun` calling `findDungeonEntrance` is assigned to another node.

# Change request: dungeon-run v5 to v6

- From node: dungeon-fights
- Status: accepted
- Decision: accepted on 2026-11-28 after three review rounds; folded into v6, naming the browser `clearDungeonRun` and adding the unsettled-fight rule and the gold path.
- Decision: left to the maintainer.

## Problem

In v5, `onFoeWon(run, foe)` and `onCleared(run)` take no connection. `settleDungeonFight` runs `onFoeWon` inside the transaction that marks the foe beaten and pays its purse, and that transaction holds the run row (`for update`). A hook that writes the run row, or any row the settle holds, on a connection of its own waits on the settle that is waiting on it. A hook that writes on its own connection is also not undone when the settle rolls back, so a retried settle would write it twice.

## Proposed change

```ts
registerDungeonKind(kind: DungeonKind, spec: {
  roster(run: DungeonRunRecord, foe: DungeonFoe): Spawn[];
  rules?: FrontierRule;
  allies?(run: DungeonRunRecord): Spawn[];
  /** Inside the settle's transaction; writes only through `tx`, and a throw undoes the win */
  onFoeWon?(run: DungeonRunRecord, foe: DungeonFoe, tx: Tx): Promise<void>;
  /** In a transaction of its own after the clear commits; writes only through `tx`, idempotently */
  onCleared?(run: DungeonRunRecord, tx: Tx): Promise<void>;
}): void
```

- `DungeonFoe` is `FloorFoe` (`src/overworld/dungeon/fights/index.ts`).
- `onCleared` runs again for each clear asked of a run already cleared. `clearDungeonRun` answers that run instead of `'refused'`, so a hook that threw is retried by the browser's next clear. The store keeps a pending clear when the call fails, and asks again once at once, then on the next action or resume.
- A start that finds a win nobody settled settles it (the same mark, pay and hook transaction) and answers `'beaten'` for that foe.

## Contract tests

`test/db/dungeon-fights.test.ts`: the hooks write through `tx`, the run row included; a throwing `onFoeWon` undoes the win and the retry pays and hooks once; `onCleared` runs again on a clear asked after it threw. `test/game/dungeon/store.test.ts`: the pending clear.

## Callers changed

- No kind registers yet. `test/dungeon/test-kind.ts` takes the new arguments.
- `src/auth/dungeon.ts`'s clear calls `clearDungeonRunAndReward` in `src/server/dungeon-fights.ts`.

# Change request: dungeon-run v6 to v7

- From node: dungeon-gate-states
- Status: accepted
- Decision: accepted on 2026-11-28 after three review rounds; folded into v7.

## Problem

The board shows each gate Open, Cleared or Locked for the player. Locked comes from the kind: the League tower wants a full badge case, the Summit a Champion title, the Endless Stair a legend's mark. v6 has no way for a kind to say who may enter, so each kind node would invent its own, and the board's read could not ask them in one query.

## Proposed change

```ts
// src/model/dungeon-record.ts (shared)
export type GateAnswer = 'cleared' | 'locked';
export interface GateRead { windowAt: number; gates: [key: string, answer: GateAnswer][] }

// src/server/dungeon-gates.ts (server only)
export interface DungeonAccount { awards: ReadonlySet<Awards> }   // may widen (a legend's mark)
export type DungeonLockCheck = (account: DungeonAccount) => boolean;
registerDungeonLock(kind: DungeonKind, check: DungeonLockCheck): void   // one per kind, a second throws
resetDungeonLocks(): void                                            // tests only
isDungeonBarred(sql: Sql | Tx, uid, kind): Promise<boolean>        // false with no query when the kind has no check
readDungeonGates(uid, keys: string[], now): Promise<GateRead>       // windowAt is getSharedWindow(now)

// src/auth/dungeon.ts (browser)
readDungeonGates(keys: string[]): Promise<GateRead>  // requireReader, readOnly, ID_BATCH, first 50 keys
openDungeonRun(...): Promise<DungeonRunRecord | 'cleared' | 'locked' | 'busy' | 'barred'>
```

- `openDungeonRun` calls `isDungeonBarred` after `checkRef` and the party-shape checks, before `endStaleRuns`, and answers `'barred'` when the kind's check refuses the player. Nothing is written and no catch is locked. `'locked'` keeps its meaning: a catch in the party is busy. The orchestrator decided this in review round 1.
- The browser schedules its next read from the answer's `windowAt` on the server's clock (`serverNow`).
- A failed read leaves the gates as they stood (Open until answered), and the browser reads every gate again after a delay (30 s).
- A gate left out of the answer is Open. A refused lock wins over a clear. A malformed key, or one of another generation, answers nothing.
- Cleared means a run at that key with status `'cleared'` and `window_at` equal to the kind's current window (`getDungeonWindow`), so a clear counts in its run's own window.
- One statement per call: the clears, and the player's awards only when a kind in the batch has a lock check.
- A kind registers its check from server code that loads before the first read (beside `registerDungeonKind`).

## Contract tests

`test/db/dungeon-gate-states.test.ts`: cleared this window, cleared last window (Open), cleared after the turn counts for the window it opened in, failed and active runs leave it Open, another player's clears not counted, a lock check over a clear and over another player's award, a second check throws, malformed and foreign keys, the answer's window, an Endless Stair cleared in an old window still cleared, and a refused open answering `'barred'` with no catch locked.

## Callers changed

- No kind registers a lock yet.
- `src/game/dungeon/store.ts` and `src/components/overworld/dungeon/forms.tsx` take `'barred'` and say it (`entry_barred` in en, ja and es).

# Change request: dungeon-run v7 to v8

- From node: dungeon-elite-four
- Status: accepted (v8)

## Problem

- **A lock check cannot tell one gate of a kind from another.** `DungeonLockCheck` takes the account alone. Every town's `EliteFour` lot is a League tower of one league, fixed for the lot, and each tower asks for its own region's badge case. A kind-wide check can only ask for "some league's badges", so a gate would show Open to a player who may not enter it.
- **A run always opens on floor 0.** The League tower starts at the landing (floor index 3) until dungeon-victory-road fills floors 1 to 3, and later starts a road-walker at the landing for good. The contract has no way for a kind to say where its run starts.
- **Kind files have no frozen way to register entrances.** v5 says the first kind node builds the loader; the shape it reads is not written down.

## Proposed change

```ts
// src/server/dungeon-gates.ts
export type DungeonLockCheck = (account: DungeonAccount, key: string) => boolean; // key: the entrance's key
isDungeonBarred(sql: Sql | Tx, uid, kind, key: string): Promise<boolean>

// src/server/dungeons.ts
export type DungeonStartFloor = (transaction: Tx, uid: string, ref: DungeonGate) => number | Promise<number>;
registerDungeonStart(kind: DungeonKind, start: DungeonStartFloor): void // floor 0 for a kind with none

// src/overworld/dungeon/entrances.ts
export interface KindEntrance { kind: DungeonKind; resolve: EntranceResolver; plan?: GatePlan; style?: GateStyle }
hasDungeonEntrance(kind: DungeonKind): boolean
// src/overworld/dungeon/kinds/<kind>.ts may also export:
export function createEntrance(): KindEntrance
```

- `openDungeonRun` asks the kind's start floor inside the open's transaction and writes it as the run's `floor`.
- `openDungeonRun` throws `invalid` when the kind resolves its entrances (`hasDungeonEntrance`) and `findDungeonEntrance(getWorld(), gate)` is null. A kind with no resolver is not checked: the dungeon-fights db suite registers a Hideout roster and opens runs at made-up keys, and a stricter rule (refuse a kind with a roster but no resolver) would break it.
- The rule that closes that gap: a kind node registers its entrance resolver no later than its roster (`registerDungeonKind`). A kind with a roster and no resolver could otherwise open at made-up keys.
- The server registries move to `src/server/dungeon-registry.ts` (`registerDungeonKind`, `registerDungeonLock`, `resetDungeonLocks`, `registerDungeonStart` and their types). `dungeon-fights.ts`, `dungeon-gates.ts` and `dungeons.ts` re-export them, so callers keep their imports.
- Server registrations load through `src/server/dungeon-kinds.ts`. `loadDungeonKinds()` registers every kind's roster, lock and start floor once. The fights, `isDungeonBarred`, `readDungeonGates` and the start floor in `openDungeonRun` call it before they read. A kind module imports only `dungeon-registry.ts`, so there is no import cycle (oxlint's `import/no-cycle` refuses one). A new kind adds one call to `loadDungeonKinds`.
- `entrances.ts` reads `createEntrance` from each kind file by the same eager glob as `run-floor.ts`, on the first registration, read or placement, so it is in before the seal. `resetDungeonEntrances()` forgets the kind files too and does not load them again.

## Affected nodes

dungeon-victory-road (fills `registerDungeonStart` for the League), dungeon-lairs, dungeon-summit, dungeon-frontier, dungeon-endless-stair, dungeon-companion-trail, dungeon-hideouts (each kind registers its entrance through `createEntrance`; any key-dependent lock uses the new `key` argument).

## Workaround in place

Built as proposed on `feat/dungeon-elite-four`. Existing checks of one argument still type-check.

## Decision

Accepted by the orchestrator, 2026-11-28, and folded into the contract as v8.

# Change request: dungeon-run v8 to v9

Status: accepted by the orchestrator, 2026-11-28, and built on `feat/dungeon-victory-road`. Raised by dungeon-victory-road.

## Problem

- The brief asks that a player with Victory Road walked may still choose to start at floor 1. `openDungeonRun(ref, party, partner?)` carries no choice, and the gate form has no way to know a second start exists.
- The road is recorded when the player reaches the landing. `advanceDungeonRun` called no kind hook, so a kind could not write on the climb itself.

## Change

```ts
// src/server/dungeon-registry.ts
interface DungeonKindSpec {
  // ...
  /** Called by the climb inside its transaction, with the run already on its new floor. A throw undoes the climb */
  onClimbed?(run: DungeonRunRecord, transaction: Tx): Promise<void>;
}
export type DungeonStartFloor = (connection: Sql | Tx, uid: string, ref: DungeonGate) => number | Promise<number>;

// src/server/dungeons.ts
openDungeonRun(uid, ref, party, partner, now, from?: 'start')
readDungeonStart(uid, ref: DungeonGate): Promise<number> // the kind's start floor, 0 for a kind with none

// src/auth/dungeon.ts (browser)
openDungeonRun(ref, party, partner?, from?: 'start') // sent as 'start' or null, checked by RUN_START
readDungeonStart(ref): Promise<number>               // requireReader, readOnly
```

- `advanceDungeonRun` calls `loadDungeonKinds()` and then the kind's `onClimbed`, after the floor update and before the commit.
- `from: 'start'` makes the open write floor 0 and skips the kind's start floor.
- `RUN_START` in `src/server/validate.ts` is `v.nullable(v.literal('start'))`.
- `DungeonStartFloor` takes `Sql | Tx`, so `readDungeonStart` asks it on the plain connection outside a transaction.
- The League gate's entrance window reads the start floor. When it is above 0, the window offers "Start from floor 1" and "Start at the landing" (the primary) in place of "Choose a party".

## Affected nodes

dungeon-victory-road. Any later kind may register `onClimbed`, or a start floor that the form then offers beside floor 1.

## Contract tests

`test/db/dungeon-victory-road.test.ts`: the road is written by the climb and not by the stairs win, `'start'` opens at floor 1 for a road holder, and `readDungeonStart` answers 0 then the landing.

# Change request: dungeon-run v9 to v10

From dungeon-summit, 2026-11-29. Status: accepted (folded into the contract), 2026-11-29.

## Problem

A dungeon fight's battle row writes `opponent = foe.label` and an empty `opponent_sprite`. A fight read back later shows `legend` or `champion` where the old single fights showed the person's name and sheet.

## Change

```ts
// src/overworld/dungeon/fights/index.ts (pure)
export interface FoeFace { name: string; sprite: string }
describeAceFoe(kind: DungeonKind, floor: Floor, foe: FloorFoe): FoeFace // the board's sheet, named for the Ace class that wears it

// src/server/dungeon-registry.ts
interface DungeonKindSpec {
  // ...
  /** Who the foe is on the battle row. Left out or null: the label and no sheet, as before */
  describeFoe?(run: DungeonRunRecord, foe: DungeonFoe, floor: Floor): FoeFace | null;
}
```

- `startDungeonFight` asks `describeFoe` with the run's floor and writes `opponent = face.name` and `opponent_sprite = face.sprite`. Without a face, the row is written as before.
- The Summit answers the window's legend (`LEGEND_NAMES`, their first sheet) and an ace for every other foe.
- The League tower answers the Champion and the floor's member by name in their first sheet, and an ace for every other foe.
- Both hooks take the sprite from `getFoeSheet`, which now stands the tower's members and Champion in their own sheets.

## Affected nodes

dungeon-summit and dungeon-elite-four (registered here). Later kinds may register their own.

## Contract tests

`test/db/dungeon-summit.test.ts` ("keeps who each fight was against on the battle row") and `test/db/dungeon-elite-four.test.ts` ("keeps the member's name and sheet on the battle row").

# Change request: dungeon-run v10 to v11

From dungeon-companion-trail, 2026-11-29. Status: accepted (folded into the contract as v11), 2026-11-29.

## Problem

- A Companion Trail fight is a tag battle: the player and the partner against a trainer pair. `roster` answers one party, and `startDungeonFight` stages one foe team.
- A clear's prize cannot be named. `onCleared` resolves nothing, so the result cannot say the partner gave a Lucky Egg or that an egg went to the nursery.
- The browser cannot tell the party was healed after a win. The trail's partner heals after every second won fight of the run, which only the server counts.
- A clear hook that pays gold has to ask the player's buddy for Luck Incense inside its transaction. `settleWin` reads the buddy before its transaction opens.

## Change

```ts
// src/model/dungeon-record.ts
export interface DungeonClearPrize { gold: number; gift?: { item: Items } | { egg: Species } }
export type DungeonClearAnswer = DungeonRunRecord & { prize?: DungeonClearPrize };

// src/server/dungeon-registry.ts
interface DungeonKindSpec {
  roster(run: DungeonRunRecord, foe: DungeonFoe): Spawn[] | Spawn[][]; // one party, or one per trainer
  onFoeWon?(run: DungeonRunRecord, foe: DungeonFoe, transaction: Tx): Promise<DungeonFoeWin | void>;
  onCleared?(
    run: DungeonRunRecord,
    transaction: Tx,
    context: DungeonClearContext,
  ): Promise<DungeonClearPrize | void>;
}
export interface DungeonFoeWin { healed?: boolean }
// DungeonFightResult and DungeonFightStart gain healed?: boolean
export type DungeonFoeBeaten = 'beaten-healed'
startDungeonFight(...): Promise<DungeonFightStart | DungeonFoeBeaten | 'refused' | 'beaten'>
export interface DungeonClearContext { uid: string; boostGold(payKey: string, base: number): number }
listFoeParties(roster: Spawn[] | Spawn[][]): Spawn[][]

// src/server/dungeon-fights.ts and src/auth/dungeon.ts
clearDungeonRunAndReward(uid, runId, now): Promise<DungeonClearAnswer | 'refused'>
clearDungeonRun(runId): Promise<DungeonClearAnswer | 'refused'>  // browser
```

- `startDungeonFight` stages each party of the roster as its own team of nobody's on `STOP_ALLIANCE`. Positions keep the first foe at 0 and the player at 1; the partner and any further foe teams follow. All foe teams share one alliance, so the fight is won only once every one of them is down. A roster that answers one party stages exactly as before.
- `settleDungeonFight` answers `healed: true` when the kind's `onFoeWon` resolved it. A start that settles a win nobody settled and was healed answers `'beaten-healed'` for that foe, or `healed: true` on the battle it starts.
- `clearDungeonRunAndReward` reads the buddy before the hook's transaction and hands the hook `context`. It bumps `GoldEarned` by `prize.gold` after the commit, and answers the run with `prize` when the hook resolved one. A clear asked again whose hook pays nothing answers the run without `prize`.
- The Summit's and the League tower's hooks are unchanged: they take two arguments and resolve nothing.
- `openDungeonRun` throws `invalid` for a Companion Trail run whose partner is not the one at its gate (`findKeyPartner`).

## Affected nodes

dungeon-companion-trail (built here). dungeon-summit and dungeon-elite-four keep their behaviour. Later kinds may answer several parties or a prize.

## Contract tests

`test/db/dungeon-trail.test.ts`: "heals after every second win of the run, across a climb", "fields a trainer pair against the party and the partner", "opens only with the partner who stands at the gate", "pays the gift once per account and partner" (the named prize), "pays once for two clears racing". `test/overworld/dungeon/trail/battle.test.ts`: "is won only once both trainers of the pair are down".

# Change request: dungeon-run v11 to v12

Raised by dungeon-endless-stair on 2026-11-29. Status: accepted (folded into the contract as v12).

## Problem

- The Endless Stair's foes follow the run party's highest level, a step higher each floor. `stageDungeonFoe` reads the party's highest level only for a kind with `allies`.
- The Stair pays its milestones on reaching a floor, inside the climb's transaction. `onClimbed` resolves nothing, so the climb cannot tell the browser what it paid, and `GoldEarned` is never bumped for it. The hook gets no buddy either, so Luck Incense and an Amulet Coin could not boost the milestone gold.

## Proposed change

```ts
// src/server/dungeon-registry.ts
interface DungeonKindSpec {
  /** The foe's level band off the run party's own levels; left out, the tier's band */
  levels?(run: DungeonRunRecord, foe: DungeonFoe, party: readonly number[]): LevelBand;
  onClimbed?(
    run: DungeonRunRecord,
    transaction: Tx,
    context: DungeonClearContext,
  ): Promise<DungeonClearPrize | void>;
}

// src/server/dungeons.ts and src/auth/dungeon.ts
advanceDungeonRun(uid, runId, now): Promise<DungeonClearAnswer | 'refused'>
advanceDungeonRun(runId): Promise<DungeonClearAnswer | 'refused'> // browser
```

- `startDungeonFight` reads the level of each party row when the kind has `levels`, and stages the foe in the band it answers. The outfit and shadow stay the tier's.
- `advanceDungeonRun` reads the buddy before the climb's transaction and hands `onClimbed` a `DungeonClearContext`, as `clearDungeonRunAndReward` does. It answers the run with `prize` when `onClimbed` resolved one, and bumps `GoldEarned` by `prize.gold` after the commit.
- The Stair pays each milestone's gold through `context.boostGold`, keyed `stair:milestone:<floor>`.
- The browser store says a climb's prize as a `milestone` notice and adds it to the run's tally. A `healed` notice's partner may be null, for a heal no partner gave.
- Gates are placed in the order kinds were added, not by kind number: `GATE_ORDER` in `src/overworld/dungeon/entrances.ts` (`[Summit, CompanionTrail, EndlessStair]`), append-only, a new kind at the end. A kind left out of it (a test's plan) comes after, by number. By number, the Stair (6) was placed before the trail and the Summit and moved their gates, against v5's rule that a kind added later never moves another kind's gates. `listGateKinds()` answers the placing order.
- The League tower's `onClimbed` resolves nothing and is unchanged.

## Affected nodes

dungeon-endless-stair (built here). dungeon-victory-road keeps its behaviour.

## Contract tests

`test/db/dungeon-stair.test.ts`: "fields the floor's ace at the party's strongest plus a step a floor", "keeps the floors at the strongest when the rest are fillers", "pays floor 8 once per account", "boosts the milestone gold with a Luck Incense buddy", "pays floor 8 once when two climbs race".

# Change request: dungeon-run v12 to v13

Raised by dungeon-frontier on 2026-11-29. Status: accepted (folded into the contract as v13).

## Problem

- `rules?: FrontierRule` is one rule per kind. The Frontier has one kind and thirteen Brains, each with a rule of their own, read off the house the run stands at.
- The Brain fields their second three for a holder of the house's silver symbol. A sync roster has no account to ask.
- A Frontier fight is three a side, one at the Hall. `openDungeonRun` accepts any party of 1 to 6.
- `startDungeonFight` applied only the Pyramid's bare hands and the Factory's rental. The Pike's curtain, the Arcade's panel, and the Dome's and the Hall's counter parties were staged only by the old single fight in `stops.ts`.

## Proposed change

```ts
// src/server/dungeon-registry.ts
interface DungeonKindSpec {
  roster(run, foe): Spawn[] | Spawn[][] | Promise<Spawn[] | Spawn[][]>; // may read the account
  rules?(run: DungeonRunRecord): FrontierRule;  // was a constant
  partyLimit?(key: string): number;             // the most a run at this entrance may lock; left out, RUN_PARTY_LIMIT
}

// src/overworld/stop/house.ts (pure)
applyHouseRule(party: CatchSnapshot[], options: { stripped: boolean; panel: ArcadePanel | undefined }): CatchSnapshot[]
```

- `openDungeonRun` throws `invalid` for a party over the kind's `partyLimit`, before any write.
- `startDungeonFight` stages every fight of a run under `rules(run)`, keyed by the fight's pay key so a reload stages the same fight: the curtain (`${payKey}:curtain`) on the player's party, the panel (`${payKey}:panel`) on both sides with its weather, bare hands on both sides for the Pyramid and the Stripped panel, the rental table `rentalOffer(payKey)`, and for the Dome and the Hall the foe's party `counterParty(payKey, fielded species)` drawn after the player's party is frozen, in place of the roster. The rule is written on the battle row as before, so the Arena's clock, the Palace's natures and the Castle's medicine apply in the engine.
- The browser store passes the Factory's table to the engage form (`DungeonDeps.engage(foe, spotted, rental)`, resolving `boolean | number[]`) and sends the picks to `startDungeonFight`.

## Affected nodes

dungeon-frontier (built here). No other kind registers `rules` or `partyLimit`; a sync roster still works.

## Contract tests

`test/db/dungeon-frontier.test.ts`: "takes three a side, and one at the Hall", "stores the rule on every fight of the run", "lends the Factory's three off the fight's table and takes nothing else", "answers what the player brings at the Dome", "pays silver on the first clear, then the gold party and the gold symbol".

# Change request: dungeon-run v13 to v14

Raised by dungeon-standings on 2026-11-29. Status: accepted (folded into the contract as v14).

## Problem

- A League member's mark, the Champion's title, the Summit legend's mark and the Frontier's symbols are paid inside the kinds' hooks, and the browser never learns of them. The single fights toasted each award the first time it was granted ("Yours, for good."). The dungeons said nothing.
- `DungeonFoeWin` carries only `healed`, and `DungeonClearPrize` only gold and a gift.

## Proposed change

```ts
// src/model/dungeon-record.ts
export interface DungeonFightStart { battle: string; healed?: boolean; award?: Awards }
export interface DungeonFightResult { /* ... */ award?: Awards }  // the award this win granted
export interface DungeonClearPrize { gold: number; gift?: ...; award?: Awards } // the award this clear granted
export interface DungeonFoeBeatenAward { beaten: 'beaten' | 'beaten-healed'; award: Awards }
export type DungeonFoeBeaten = 'beaten-healed' | DungeonFoeBeatenAward;
export type DungeonStartAnswer = DungeonFightStart | DungeonFoeBeaten | 'refused' | 'beaten';
isFightStart(answer: DungeonStartAnswer): answer is DungeonFightStart

// src/server/dungeon-registry.ts
export interface DungeonFoeWin { healed?: boolean; award?: Awards }

// src/server/dungeon-party.ts
grantAwardIn(transaction, uid, award, now): Promise<boolean>   // true only for the grant (wins = 1)
noteClearAwardIn(transaction, uid, payKey, award, windowAt): Promise<void>
readClearAwardIn(transaction, uid, payKey): Promise<Awards | undefined>

// src/game/dungeon/store.ts
type DungeonNotice = /* ... */ | { kind: 'award'; award: Awards }
```

- A kind names an award only when it is granted: the award insert answers `returning wins`, and a hook names it only when `wins` is 1, as `recordAwardWin` does for the single fights. A later window's win or clear counts on the shelf and names nothing.
- `settleDungeonFight` answers `award` when the kind's `onFoeWon` resolved one.
- `startDungeonFight` answers the award of a win nobody settled, which it settles first, as it answers the heal. A start that hands back a fight carries it on `DungeonFightStart.award`. A start for the foe it settled answers `{ beaten, award }` in place of `'beaten'` or `'beaten-healed'`.
- `clearDungeonRunAndReward` answers `prize.award` when the kind's `onCleared` resolved one. A prize of `{ gold: 0, award }` bumps no `GoldEarned`.
- A clear that grants an award also writes `${payKey}:award:${award}` in `dungeon_paid`, beside the clear's own marker. A clear of the same run asked again (an answer lost) reads it and names the award again. A clear in another window has another pay key, so it names nothing.
- The League tower resolves each member's mark from `onFoeWon` and the title from `onCleared`. The Summit and the Frontier resolve the legend's mark and the symbol from `onCleared`.
- The browser says an `award` notice as the single fights did: the award's name over `toast_award_won`, tone `leaf`. A notice given while the battle screen has the page is said when the board comes back.

## Affected nodes

dungeon-elite-four, dungeon-summit and dungeon-frontier (their hooks resolve the award, built here). Kinds that resolve nothing take the old path. Callers that narrowed a start with `typeof answer === 'string'` narrow with `isFightStart`.

## Contract tests

- `test/db/dungeon-standings.test.ts`: "pays gold only as a dungeon reward or a Stair milestone, and names each award it hangs" (the League's marks and title in order, a clear asked again, a second window naming none) and "names a mark won by a fight the next start settled".
- `test/components/dungeon/run.test.ts`: "says an award won on the battle screen once the board comes back".
- `test/components/dungeon/flows.test.ts`: "words an award as the single fights did: its name over the line".
- `test/game/dungeon/store.test.ts`: "says the award of a win a start settled, and marks the foe beaten".

# Change request: dungeon-run v14 to v15

- From node: dungeon-stair-growth
- Status: accepted, folded into v15

## Problem

Past level 100 the Endless Stair's ace can no longer get harder through levels, so a level 100 party meets the same foe from floor 6 for ever. The `levels` hook (v12) answers a band only, so a kind cannot change the foe's outfit.

## Change

```ts
// src/server/dungeon-registry.ts
export interface DungeonLevels {
  levels: LevelBand;
  /** Left out, the tier's outfit stands */
  outfit?: StopOutfit;
}
interface DungeonKindSpec {
  // v12: levels?(run, foe, party): LevelBand
  levels?(run: DungeonRunRecord, foe: DungeonFoe, party: readonly number[]): DungeonLevels;
}
```

- `startDungeonFight` merges the answer over `stageDungeonFoe`'s staging, so a kind that gives an outfit replaces the tier's.
- The Stair gives the outfit of `getStairRung(partyTop, floor)` (`src/data/overworld/dungeon-stair.ts`, pure; `src/server/dungeon-stair.ts` maps the rung to its outfit): the floor's uncapped level minus the cap, stepped every `STAIR_MILESTONE_EVERY` floors. Under 8 past the cap `ACE_OUTFIT`, then `ELITE_OUTFIT`, `CHAMPION_OUTFIT`, and `LEGEND_OUTFIT` from 24 past.
- `getStairLevels` answers `[100, 100]` once the floor's level reaches the cap.

## Affected nodes

Only the Stair registers `levels`. Its old band-only answer is the one caller changed.

## Contract tests

- `test/overworld/dungeon/stair/plan.test.ts`: "steps a level 100 party up the outfit ladder every 8 floors past the cap" and "keeps a level 50 party on aces until its foes reach the cap".

# Change request: dungeon-run v15 to v16

- From node: dungeon-gimmicks-floor
- Status: accepted, folded into v16

## Problem

The run has no way down a floor. The cracked floor of a legendary lair drops the walker to the floor below (floor number minus one) when a tile that already held once is crossed again, and the run is not to end by it.

## Change

```ts
// src/server/dungeons.ts
export function dropDungeonRun(uid: string, runId: string, now: number): Promise<DungeonRunRecord | 'refused'>;
// src/auth/dungeon.ts
export function dropDungeonRun(runId: string): Promise<DungeonRunRecord | 'refused'>;
```

- The floor goes down by one and never below 0; a run on floor 0 is answered as it stands.
- The run stays `active` and its party stays locked. Nothing is paid.
- `beaten` is only added to: the guards of the floor fallen to are put in it, since the stairs were climbed past them. No foe is un-beaten.
- A run that is not live (ended, or idle past its limit) or not the caller's is refused, as `advanceDungeonRun` refuses it.

## Affected nodes

Only dungeon-gimmicks-floor calls it. The run store (`src/game/dungeon/store.ts`) calls it when `hasFallen` (in `src/overworld/dungeon/puzzles/cracked.ts`) reads true for the walker in a cracked room, then walks the answered floor from its entry.

## Contract tests

- `test/db/dungeon-drop.test.ts`: "drops one floor and keeps the run and its lock", "never goes below floor 0 and never ends the run", "puts the guards of the floor fallen to in beaten, as the stairs were climbed past them", "pays nothing, and a stash stays taken however often the walker falls to its floor" and "refuses another player's run and a run that has ended or gone idle".

# Change request: dungeon-run v16 to v17

- From node: dungeon-lairs
- Status: accepted, folded into v17

## Problem

The explorable lairs need four things the run contract cannot say. A horde's win leaves items the player has to be told about, including on the start that finds a win nobody settled. A kind must field a foe it built itself (the lair's legendary, at the ceiling with perfect values and its own ability), which a roster of spawn rolls cannot describe. A clear leaves a pokemon to catch, which `DungeonClearPrize` has no field for. A kind that wants its gate nearer a landmark than the two-step ring needs to say how far it may reach.

## Change

```ts
// src/server/dungeon-registry.ts
interface DungeonKindSpec {
  // Called before `roster`; a foe it answers for is staged from what it returns. Null leaves the foe to the roster
  staged?: (run: DungeonRunRecord, foe: DungeonFoe) => CatchSnapshot[][] | null;
}
interface DungeonFoeWin { items?: ItemStack[] } // already in the bag when the hook returns
// src/model/dungeon-record.ts
interface DungeonFightStart { items?: ItemStack[] }
interface DungeonFoeBeatenAward { award?: Awards; items?: ItemStack[] } // award was required
interface DungeonClearPrize { encounter?: EncounterRecord } // named by every clear asked until it is caught or let go
// src/overworld/dungeon/entrances.ts
interface GateSite { reach?: number } // rings past the first tried in turn, 2 when left out
```

- `DungeonFightResult.prize` is now filled: `{ items }` when the win left any.
- A stairs guard with `sight` 0 is walked into, as a horde is (`stepFloor`).
- `DungeonClearContext.buddy` and `DungeonKindSpec.afterCleared` (run after the clear commits, for writes that cannot ride the transaction).
- A lair's legendary is the dungeon's own roll in the UTC window (the key's), a separate roll from the raid beside the gate for every zone, and its catch is its own prize beside the raid's.

## Affected nodes

dungeon-lairs only. Existing kinds leave every new field out, and a site with no `reach` draws exactly as before.

## Contract tests

- `test/db/dungeon-lair.test.ts`: "leaves each floor’s items once: Heart Scales on the first floor, from the first horde beaten", "leaves a catch with three perfect stats, once per window, that never bolts" and "is not named again once it has been caught or has run".

# Change request: dungeon-run v17 to v18

- From node: dungeon-hideouts
- Status: accepted, folded into v18

## Problem

The hideout stands on a Team Rocket cell the world already lays, and a cell offers it only in the windows it rolled one (one in 64, the odds the boss had as a stop). The entrance resolver is clock-free, so it cannot say that, and the server's open check (`findDungeonEntrance`) cannot tell a window the cell holds a hideout from one it does not. Left alone, every Rocket cell would open a hideout in every window, which is a gold farm.

## Change

```ts
// src/overworld/dungeon/entrances.ts
interface KindEntrance { isOpen?: (chunk: Chunk, cell: number, windowAt: number) => boolean } // left out: always open
dungeonAt(chunk, cell, now?)           // with `now`, a cell whose dungeon is shut in that window answers null
heldDungeonAt(chunk, cell, now): DungeonRef | null  // the dungeon a cell holds in any window, to resume a run left open
findDungeonEntrance(world, gate, now?) // with `now`, answers null for a shut window; openDungeonRun passes it
dropDungeonEntrance(kind)              // tests only
```

- `openDungeonRun` throws `invalid` for a hideout the cell does not hold in the server's window, as for a key that names no entrance. A run already open is advanced, fought and cleared whatever the cell's window says.
- `ChunkSnapshot` gains `getStopRank(cell)` (the stop's own rank, never the boss once hideouts opened), `isHideoutHere(cell)` and `getHideoutParty(cell, rank, seed)`. `getRocketRank` is what the board shows: the boss where the cell holds a hideout in the UTC window of the snapshot's instant.
- `HIDEOUT_OPENS_AT` (1 December 2026, UTC) is the first window hideouts stand in. A stop staged earlier keeps rolling the boss, so a stored boss row reads back as it was.

## Affected nodes

dungeon-hideouts only. Every other kind leaves `isOpen` out.

## Contract tests

- `test/db/dungeon-hideout.test.ts`: "opens at the Team Rocket cell in the window it rolled a hideout", "refuses a window the cell rolled none in".
