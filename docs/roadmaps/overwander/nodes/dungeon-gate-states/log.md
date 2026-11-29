# Log: dungeon-gate-states

- 2026-11-28: branched `feat/dungeon-gate-states` from `batch/overwander`. Read the brief, the dungeon-run v6 contract and the outcomes of dungeon-runs, dungeon-run-window, dungeon-entrances, dungeon-gate-fallback and dungeon-gate-model.
- The server answers strings (`'cleared'`, `'locked'`), not `GateState`: the const enum lives in `src/canvas/gate/registry.ts`, which the server should not import. board-view maps them.
- The view stays open-only and cheap to rebuild; `standGates(view, answers)` lays the answers over it in a memo of its own, so an answer landing does not rebuild the board.
- The browser sends entrance keys only (`ID_BATCH`, 50). The kind comes from the key, so no new schema in `validate.ts`.
- First db run: `case ... then 0` typed the column int4 and the window overflowed it; cast both arms to bigint. The "cleared after the turn" case first opened 3 h before the clear, past the idle limit, so the clear was refused; it now opens 10 min before the turn and clears 5 min after.
- Lint: prefer-optional-chain in the key loop, promise-function-async on the load's fetch, sort compare in the test.
- Mutation: dropping the player filter and the window filter fails 3 of 8 db cases.
- The lock registry is new interface for later kind nodes, so wrote the v6 to v7 change request (status open).
- Review round 1 (orchestrator): 2 should-fix, 4 nits, 1 decision.
  - The server answers `{ windowAt, gates }` (`GateRead`). The board schedules its next read one second past `windowAt + DUNGEON_WINDOW` on `serverNow()`, so `Date.now()` is gone from the board's window.
  - `GateAnswer` and `GateRead` moved to `src/model/dungeon-record.ts`.
  - The board keeps a `GateMemory` (uid, window, round, answers by key, null for open) across reads. It asks only for unasked keys. A new round (the turn, or a cleared run's `closed`) asks every gate again and keeps the old answers until the new ones land. Only a new window drops them. The `createLoad` became a longhand effect, because each answer is merged into the memory rather than replacing it.
  - The re-ask after a run comes from `closed(run)` with `run.status === 'cleared'`, wrapped around `attachDungeonBoard` in board.tsx, instead of the `inDungeon` edge.
  - Decision: `openDungeonRun` calls `isDungeonBarred` after the shape checks and before `endStaleRuns`, and answers `'barred'`. The store and the entry form take it, with `entry_barred` in en, ja (kana only) and es.
  - New db cases: the window in the answer, an Endless Stair cleared 10 windows ago still cleared, a barred open that locks no catch and writes no run. The lock case now registers its check after the clear, since the open is barred otherwise.
  - Ran `oxfmt` on all of `src` by mistake, which reformatted six unrelated files. Restored them with `git restore` before going on.
- Review round 2 (orchestrator): a failed gate read now retries with a new round after 30 s, and the timer is cleared on cleanup. The turn timer is keyed on window and round, so an early fire that answers the same window still arms the next timer. `rememberGates` takes the current user and drops a read asked for anybody else (unit-tested).
