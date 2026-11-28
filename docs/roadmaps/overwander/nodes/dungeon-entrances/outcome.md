# Outcome: dungeon-entrances

## Built

- `Landmark.DungeonGate = 26` (`src/data/ids/landmarks.ts`), named Dungeon, ダンジョン and Mazmorra. It is not in `landmarks.yaml` or `LANDMARKS`. `src/data/overworld/landmark.ts` adds `PLACED_LANDMARKS`, which needs a name but no record.
- `src/data/overworld/landmark-sprite.ts`: `landmarkPicture(kind, taken, underground, gate)` returns null when `gate` (a `GateStyle`) is given. The gate has no picture.
- `src/overworld/dungeon/entrances.ts` (pure, browser and server):
  - `registerDungeonEntrance(kind, resolve)` (contract). It throws after the first chunk is read. Resolvers are asked in `DungeonKind` order, and the first non-null wins. A `DungeonGate` cell is asked only of the kind that placed it.
  - `registerDungeonGate(kind, plan)`: `plan(chunk, landmarks) => GateSite[]`, with `GateSite { label; anchor?; chance? }`. Gates are placed only for a kind that also has a resolver. It throws after the first chunk is read. A plan reads `landmarks` and must not call `chunk.getLandmarkCells()` or `getLandmarkArea()`, which would recurse.
  - `resetDungeonEntrances()`, for tests only: forgets every registration and opens the registries again.
  - `dungeonAt(chunk, cell, now?)` (contract, plus `now`): memoised per chunk and dropped when a registration moves the version. It fills `windowAt` with `getDungeonWindow(kind, now)`, or 0 without `now`. The dungeon folder may not read the clock (`fallback.test.ts`), so the caller passes it.
  - `createEntranceRef(chunk, cell, kind)`: the standard key on the chunk's own layer, `windowAt` 0.
  - `registerEntranceStyle(kind, style)` and `getEntranceStyle(chunk, cell)`, for the board's `gates` map.
  - `findDungeonEntrance(world, gate)`: the entrance a browser's `DungeonGate` names. It checks the key's parts against the gate and this world's generation, then reads the chunk on the layer the key names.
- `src/model/dungeon-record.ts`: the dungeon key carries the layer, `${generation}:${kind}:${depth}:${chunkX},${chunkY}:${cell}`. `getDungeonKey` takes `depth` after `kind`, and `readDungeonKey` returns it, refusing any layer but 0 or 1. Every caller is updated. No run rows exist yet, so there is no migration.
  - `GATE_SHADE = 4` and `getGateShade(cell)`: the cells north of a gate that its emblem hangs over.
  - `placeDungeonGates(chunk, ground)`: called by `Chunk.getLandmarkCells`. It returns at once when no plan is registered.
- `src/overworld/chunk.ts`: the old `getLandmarkCells` body is now the private `getRolledLandmarkCells`, unchanged. The scenery fits round `getRolledArea`. `getLandmarkCells` returns the rolled map plus the gates. With no gates, `getLandmarkArea` reuses `getRolledArea`. `isGateFree(cell)` means dry ground, clear of rock, off a rolled landmark's ring and the scenery's area, not on a face, lava, town, route or beside a seam.
- Placement rules: the gate is placed after the landmarks and the scenery. Its draws are `${chunk.seed}dungeon-gates:${kind}:${label}:${anchor}`: `gate-kind` (the chance) first, then `gate-cell` (the shuffle). With an anchor it stands two steps from the anchor. Without one it stands anywhere in the chunk. It needs a flat 3x3 (`levelAt`), walked ground to the south and 4 empty cells north inside the chunk. A later gate takes none of an earlier gate's cell, ring or shade.
- `test/overworld/dungeon/entrances.test.ts`, 14 cases:
  - With nothing registered, 2000 chunks match digests taken on `batch/overwander` (surface, cave and second generation), there are no gates and no dungeons, and a registration after a chunk is read throws.
  - With test kinds registered after `resetDungeonEntrances`: a Hideout resolver on four landmarks rolled on both layers, a Stair gate at chance 0.5, a gate beside each legendary lair, a Frontier resolver on `FrontierBrain`, and a Trail plan with no resolver. The cases check:
    - the gates are the same on a second reading;
    - no rolled landmark or scenery moves, on the surface or in the cave;
    - every gate on either layer stands on a free, flat cell with its ring, south cell and shade clear;
    - a surface entrance and a cave entrance on the same chunk and cell have different keys, and each key finds its own entrance;
    - each lair gate stands two steps from its lair;
    - the stair count fits its chance;
    - no Trail gate is placed;
    - the refs, windows and styles are right;
    - `findDungeonEntrance` accepts a real gate and refuses a moved cell, another kind, a mismatched key, another generation and a malformed key;
    - the second generation places the same gates twice.

## Deviations

All are in `contracts/dungeon-run.change-request.md` (the v4 to v5 section, status open):

- `registerDungeonGate`, `GateSite`, `GatePlan`, `createEntranceRef`, `registerEntranceStyle`, `getEntranceStyle`, `findDungeonEntrance` and `GATE_SHADE` are added. The contract had no way for a kind to say where its gate goes.
- The dungeon key carries the layer (the orchestrator's decision in review round 1).
- Registration closes at the first chunk read (the orchestrator's decision in review round 1).
- `dungeonAt` takes an optional `now` to fill `windowAt`, since the folder reads no clock. `interact.ts`'s `dungeonAt` dep passes none, so its refs carry `windowAt` 0. The server sets its own window, so nothing depends on it yet.
- The draws are one stream per kind and site (`dungeon-gates:<kind>:<label>:<anchor>`), not one `dungeon-gates` stream per chunk. A shared first-generation stream would let a later kind move earlier kinds' gates.
- The brief's `placeGate(world, chunk, label, anchor?)` is internal. Kinds pass `GateSite`s instead.
- Gates are placed after the scenery, not before it, so no tree moves when a kind registers.

## Stubs left

- No kind registers yet. Each kind node registers a resolver and, if it needs one, a gate plan and a style, from code that both bundles load (the server needs them for `findDungeonEntrance`).
- `openDungeonRun` does not call `findDungeonEntrance` yet. The orchestrator assigned that to another node.
- The board does not pass `dungeonAt` to `interact.ts` and does not build the `gates` map from `getEntranceStyle` yet. `chunk-view` still asks `landmarkPicture` without a gate, so a lair keeps its statue until it passes one.

## Gotchas

- Register before the first chunk is read, in any world. After that `registerDungeonEntrance` and `registerDungeonGate` throw. A kind module that loads late (lazily, or after a chunk is read at boot) breaks the boot. Tests that read chunks and then register call `resetDungeonEntrances()` first.
- Spawns can still stand in a gate's shade (assigned to another node). `ChunkSnapshot.getClosedCells` (in `chunk-snapshot.ts`) should add `getGateShade(cell)` for each `DungeonGate`. Trees, landmarks and NPC landmarks are already kept off it.
- The existing landmarks that become entrances (`EliteFour`, `Champion`, `FrontierBrain`, `TeamRocket`, `LegendaryLair`) do not get their north cells cleared. Clearing them would move scenery in the live world. A tree there will sit under that gate's emblem.
- The key format changed: anything that builds a key by hand writes the layer (`1:1:0:3,4:5`).
- The shade needs the gate at row 4 or lower, so no gate stands in a chunk's top four rows, and a lair there may get no gate.

## Verification

- Review round 1 checks, run one at a time:
  - check-touched `--no-tests`: typecheck 0, oxlint 0.
  - the brief's verify command: 16 pass, exit 0.
  - Each changed test file run directly: `entrances.test.ts` (14), `test/model/dungeon-record.test.ts` (20), `test/model/dungeon-record.fake.test.ts` (4), `test/game/dungeon/store.test.ts` (14) and `test/game/dungeon/entrance.test.ts` (3) all pass.
  - `test/db/dungeon-runs.test.ts` needs the database suite and was typechecked only.
- Round 0: related tests through check-touched, 5624 of 5625. The one failure was the 2000-chunk case timing out under load, which now has a longer timeout. An earlier run caught a `Date.now()` that `fallback.test.ts` forbids, which is now fixed.
- Mutation: with the shade check removed, 1 case fails.
- `grep -n "dungeon-gates" src/overworld` shows the new draw. No existing `draws(` line changed.

## Size

- Estimated M, actual M: about 420 source lines (most in `entrances.ts`) and 390 test lines.
- Risk: medium. `chunk.ts` feeds every landmark reader, but with no plan registered the map is the same object built by the same code, and the fingerprint and a 2000-chunk digest pin it. Reverts alone, no stored data.
