---
id: dungeon-gate-states
title: Gates show cleared and locked
status: done
spent: 1290000
priority: should
type: feature
outline: false
milestone: later
size: S
spike: false
gate: false
added: 2026-11-28
verify: pnpm exec vitest run test/overworld/board-view-gates.test.ts && pnpm test:db test/db/dungeon-gate-states
exclusive: [db-container]
owns:
  - src/server/dungeon-gates.ts
  - test/db/dungeon-gate-states*
shared:
  - src/game/overworld/board-view.ts
  - src/auth/dungeon.ts
  - src/components/overworld/overworld-tab/board.tsx
  - test/overworld/board-view-gates.test.ts
provides: []
depends_on:
  - on: dungeon-gate-fallback
    kind: hard
    why: board-view builds the gates map this node fills with states; every gate is Open until then
  - on: dungeon-runs
    kind: hard
    why: Reads the player's runs
  - on: dungeon-run-window
    kind: hard
    why: A clear counts in its run's own window
---

# Gates show cleared and locked

## Goal

Every gate on the board shows its real state for this player: Open, Cleared (this window: grey emblem and caps, no beam) or Locked (the player may not enter yet: padlock, no beam). Today board-view marks every gate Open (from the dungeon-gate-fallback review). Lands before the first kind node ships, so a cleared gate never shows its beam.

## Steps

- [ ] A server read (`requireReader`, `readOnly`) that answers, for a batch of entrance keys, whether the player cleared each in the current window (a clear counts in its run's own window, `run.ref.windowAt`, dungeon-run v6). One query per board build, never one per cell.
- [ ] A kind may register a lock check (`(account) => boolean`, read on the server, such as the League's badge case or the Summit's Champion title); the read answers Locked for a gate whose kind refuses.
- [ ] board-view maps the answer into `BoardGate.state`; the board refreshes it when the window turns and after a clear.
- [ ] Tests: board-view maps each state; db test covers cleared this window, cleared last window (Open), locked by a registered check, another player's clears not counted.
