# Outcome: dungeon-gate-states

## Built

- `src/model/dungeon-record.ts`:
  - `GateAnswer = 'cleared' | 'locked'`.
  - `GateRead { windowAt; gates: [key, GateAnswer][] }`.
- `src/server/dungeon-gates.ts` (new, server only):
  - `DungeonAccount { awards: ReadonlySet<Awards> }` and `DungeonLockCheck = (account) => boolean`.
  - `registerDungeonLock(kind, check)`: one check per kind, a second throws. `resetDungeonLocks()` for tests.
  - `isDungeonBarred(sql | tx, uid, kind)`: whether the kind's check refuses the player. False, with no query, when the kind has no check.
  - `readDungeonGates(uid, keys, now)`: one statement for the batch.
    - It returns the keys the player cleared in each gate's current window (`status = 'cleared'`, and `window_at` equal to the kind's window, which is 0 for the Endless Stair).
    - It reads the player's awards only when a kind in the batch has a check.
    - It answers `{ windowAt: getSharedWindow(now), gates }`. A refused lock wins over a clear. Malformed keys and keys of another generation answer nothing.
- `src/server/dungeons.ts`: `openDungeonRun` calls `isDungeonBarred` after `checkRef` and the party-shape checks, before `endStaleRuns`, and answers `'barred'`. Nothing is written and no catch is locked.
- `src/auth/dungeon.ts`:
  - `readDungeonGates(keys)` resolves a `GateRead`. The inner function checks `TOKEN` and `ID_BATCH`, then calls `requireReader`, and is registered with `readOnly`. It sends the first `GATE_READ_LIMIT` (50) keys. Gates past the cap stay Open until a later read asks after them.
  - `openDungeonRun` takes `'barred'`.
- `src/game/dungeon/store.ts`: `open` takes `'barred'`.
- `src/components/overworld/dungeon/forms.tsx` and `words.ts`: `EntryNotice` takes `'barred'` and says `entry_barred`, written in `src/data/text/{en,ja,es}/dungeon.yaml` (ja in kana).
- `src/game/overworld/board-view.ts`:
  - `BoardView.entrances`: the entrance key of each gate, by board cell.
  - `standGates(view, answers)` maps the answers into `BoardGate.state`. A missing answer or a null one stays Open.
  - `GateMemory` and `NO_GATE_MEMORY`: what the board has been told (uid, window, round, answer per key).
  - `listGateQuestion(view, memory, uid, round)`: the keys to ask. That is every gate for a new player or round, and otherwise only the gates never asked.
  - `rememberGates(memory, asked, read, current)`: merges a read into the memory. A new window or another player starts afresh. A late read from an older window or round is dropped, and so is a read asked for anybody but the current user.
- `src/components/overworld/overworld-tab/board.tsx`:
  - It keeps a `GateMemory` signal and a round counter.
  - A memo builds the question (uid, round, unasked keys) and an effect sends it, so there is one read per board change that brings new gates, never one per cell.
  - A timer bumps the round one second past `windowAt + DUNGEON_WINDOW`, measured on `serverNow()`. It is armed again on every answer (keyed on window and round).
  - The `closed(run)` it hands to `attachDungeonBoard` bumps the round when `run.status === 'cleared'`.
  - `gates` lays the memory over `view().gates` and is passed to `ChunkCanvas`.
- Tests:
  - `test/overworld/board-view-gates.test.ts`, 4 cases:
    - each gate has its key;
    - Cleared and Locked map;
    - missing or null answers stay Open;
    - the memory asks only unasked keys, asks everything again for a new round or player, drops answers on a new window, and ignores late reads.
  - `test/db/dungeon-gate-states.test.ts`, 11 cases:
    - cleared this window;
    - cleared last window (Open);
    - the answer's window;
    - an Endless Stair cleared 10 windows ago still cleared;
    - opened before the turn and cleared after it (Open in the new window);
    - failed and active runs (Open);
    - another player's clears not counted;
    - a lock check over a clear and over another player's award;
    - a second check throws;
    - malformed and foreign keys;
    - a barred open answers `'barred'`, writes no run and locks no catch, while another kind and the title-holder open.

## Deviations

- The lock registry, `'barred'` and `GateRead` are not in the v6 contract: `contracts/dungeon-run.change-request.md`, section "v6 to v7", status open.
- `buildBoardView` still builds every gate Open. The answers are laid over it by `standGates`, so an answer does not rebuild the board.
- The server answers strings, not `GateState`, so it does not import `src/canvas`.

## Stubs left

- No kind registers a lock check yet. Each kind node registers its own from server code that loads before the first read or open.

## Gotchas

- Right after the turn, a gate cleared last window still shows Cleared until the next read lands, which is about a second plus the round trip.
- A read that fails leaves the gates as they stood and is retried with a new round after 30 s (`GATE_RETRY_MS` in board.tsx).
- `test/components/dungeon/flows.test.ts` (outside this node's paths) has no `'barred'` case. The flow treats it like `'locked'`: the entrance opens again with the notice.

## Verification

- `pnpm exec vitest run test/overworld/board-view-gates.test.ts`: 4 passed, exit 0.
- `pnpm test:db test/db/dungeon-gate-states`: 11 passed, exit 0.
- Mutation (round 0): with the player filter and the window filter dropped, 3 of 8 db cases fail.
- check-touched: see the final report.

## Size

- Estimated S, actual S to M: about 250 source lines and 330 test lines.
- Risk: medium. `openDungeonRun` gains a branch, but it answers false with no query until a kind registers a check. board.tsx and board-view run for every player. With no gate style registered there are no gates and nothing is asked. Reverts alone, with no migration or stored data.
