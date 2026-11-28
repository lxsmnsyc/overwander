# Log: dungeon-runs

- 2026-11-28: branched `feat/dungeon-runs` from `batch/overwander`. Read GOAL, the brief, the draft dungeon-run contract, the frozen dungeon-floor v2 and the dungeon-floors outcome.
- The migration runner (`db/migrate.ts`) applies every file it has not seen, in filename order, and keeps a set of applied names. Gaps are fine, so `0013` stays as reserved while `0011` and `0012` are unwritten. A later `0011` still applies, after `0013`.
- The lock: `caught.dungeon_run` (text, null). `isCatchLocked` answers true for it beside the battle stamp. Every reader of a catch goes through `select *` or `assembleCaught`, so the one change outside owned paths is `dungeonRun: row.dungeon_run` in `assembleCaught` (`src/server/caught-io.ts`). Checked by mutation: with the column ignored, the lock and the double-open tests fail.
- Party and beaten lists are `jsonb`, not `text[]`: `caught-io.ts` notes the driver can refuse an array parameter on a fresh pool.
- Window: UTC, three hours, server's clock. The client's `windowAt` is replaced. Recorded in the change request.
- Sweep: a TypeScript function. It is throttled to once per 5 minutes from `writeSnapshotWindow` when a window turns, and it runs for the player's own runs before each open. There is no pg_cron job.
- Medicine: `useHealingItem` refuses any locked catch, so medicine is refused during a run. dungeons.md says medicine heals. `healing.ts` is outside the owned paths, so this went to the change request as an open question, and `isCatchFighting` is exported for the fix.
- Retyped `FloorRequest.kind` and `getCorridorStyle` to `DungeonKind`, and removed `FloorKind` and `LAIR_KIND`: two small edits outside the owned paths.
- Brief names `dungeonKeyOf`; ts-style forbids `<noun>Of`, so it is `getDungeonKey` (and `readDungeonKey`).
- Starting `colima` for `pnpm test:db` brought the production compose containers back up through their restart policy. Nothing was run against them.
- Review round 1 fixes:
  - The stash roll and grant moved into the marker's transaction (`grantStacksIn`).
  - The sweep from `writeSnapshotWindow` is no longer awaited, and its errors are logged.
  - Medicine is allowed during a run (`healing.ts` uses `isCatchFighting`), as decided by the orchestrator.
  - Added race tests for opens and stash claims, plus a medicine test.
  - Added `getSharedWindow`.
  - The browser now sends `DungeonGate` instead of a ref carrying `windowAt`.
