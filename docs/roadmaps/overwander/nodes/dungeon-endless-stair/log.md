# Log: dungeon-endless-stair

- Branch `feat/dungeon-endless-stair` from `batch/overwander`, main checkout.
- Read the brief, the roadmap rules, dungeons.md (Decided, Prizes, Gold), dungeon-run v11, and the Summit and Companion Trail outcomes.
- What window 0 means, checked in the code: `getDungeonWindow` answers 0 for the Stair, so every run's seed key is `${key}:0`. The floors of one gate are the same on every climb. `readDungeonGates` already reads window 0 for the Stair, and a Stair run is never cleared, so its gate never shows Cleared. The sweep ends Stair runs by idle time only, and `dungeon_paid` rows at window 0 are kept. A failed run reopens at floor 0 (`canReopenRun`). `DUNGEON_PURSES[EndlessStair]` already pays nothing.
- Consequence for repeat pay: anything keyed on the run's window is once forever, so the milestones are keyed per account in `stair_milestones`. The fight markers never pay (no purse).
- Consequence for rosters: the floor's seed is fixed per gate, so the ace's party is drawn from `${run.id}:${foe.id}`, fresh each climb. The ace's class, name and coat come from the floor's seed, so the board and the battle row agree.
- Levels: `stageDungeonFoe` reads only the party top, for kinds with allies. Added a `levels` hook to the kind spec, fed with every party row's level. Change request v11 to v12.
- Milestone answer: `onClimbed` may resolve a `DungeonClearPrize`, and `advanceDungeonRun` answers it, so the board toasts it and the result counts it. Same change request.
- Heal: `onFoeWon` of an 8th floor's ace, which fires once per foe per run and answers `healed`. The browser notice takes a null partner for it.
- Milestone marker: the brief's `stair_milestones` table is the marker, rather than a `dungeon_paid` row, so the once-per-account record lives in one place.
- Gold: no Luck Incense boost on milestones (a fixed prize, and `onClimbed` has no clear context).
- Gate counts over 4096 surface chunks of `fingerprint-seed` (64 by 64 round the origin): Stair 64, trail 73, Summit 72, League 44. Trail and Summit counts are as before.
- Fingerprint: rolled-world digests unchanged. Placed-gate digests moved: first generation `9d1cb4ad` to `be4d671d`, second `99482f16` to `bb0ff337`. Caves still `811c9dc5`.
- `pnpm exec vitest run --clearCache` once, then `test/overworld/dungeon/stair`: 11 passed. `pnpm test:db test/db/dungeon-stair`: 8 passed.
- Review round 1: party top for levels, boosted milestone gold through the climb's clear context, shared `dungeon-party.ts`, es "planta", milestone floor check, board order without player, new tests. Gate cells compared with the batch: none moved in the fingerprint area; 3 moved and 1 gone over 64 by 64 (see outcome).
- Gate order: `GATE_ORDER` (Summit, trail, Stair) replaces placing by kind number. Trail and Summit cells now match the batch exactly; digests and counts unchanged.
