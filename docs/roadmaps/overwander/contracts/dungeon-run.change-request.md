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
