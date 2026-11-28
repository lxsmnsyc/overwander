---
id: dungeon-endless-stair
title: Endless Stair
status: done
spent: 520622
priority: could
type: feature
outline: false
milestone: later
size: L
spike: false
gate: false
verify: pnpm exec vitest run test/overworld/dungeon/stair && pnpm test:db test/db/dungeon-stair
exclusive: [db-container]
owns:
  - db/migrations/0014_dungeon_stair.sql
  - src/overworld/dungeon/kinds/stair.ts
  - src/data/overworld/dungeon-stair.ts
  - src/server/dungeon-stair.ts
  - src/auth/dungeon-stair.ts
  - src/components/overworld/dungeon/stair-board.tsx
  - test/overworld/dungeon/stair/**
  - test/db/dungeon-stair*
shared:
  - src/data/ids/items.ts
  - src/data/text/*/dungeon.yaml
reserves: [migration 0014]
provides: []
depends_on:
  - on: dungeon-gate-states
    kind: hard
    why: A kind ships only once its gate shows cleared and locked, never a beam on a cleared gate
  - on: dungeon-walking
    kind: hard
    why: Needs the floor layer end to end
  - on: dungeon-board
    kind: hard
    why: Shows the climb and the leaderboard on the board
  - on: dungeon-fights
    kind: behavior
    via: dungeon-run
  - on: dungeon-entrances
    kind: behavior
    via: dungeon-run
---

# Endless Stair

## Goal

An endless ladder apart from the Frontier. The party is locked, only the player's own medicine heals it except a full heal after every 8th floor, any time is a good time to start, and the best floor reached is the score on a leaderboard. The first time each 8th floor is reached pays a Bottle Cap (through floor 40) or a Golden Bottle Cap (from floor 48), and 2,500 gold times the floor, once per account.

## Context

- Source: [dungeons.md](../../../../strategy/dungeons.md), "Decided" (the Endless Stair), "Prizes" and "Gold" (it pays no gold per floor, because its easy floors would be farmed), batch 6. Rejected in the debate: gold on every floor.
- Run key: `windowAt` is 0 (the contract's no-window case). A failed climb starts again from floor 1 and keeps the best.
- Entrance (settled by the maintainer on 2026-11-27): its own landmark, standing alone rather than beside another one. A `DungeonGate` with the Endless Stair's own gate style, placed through a `GateSite` from the kind file's gate plan (`registerDungeonGate`, dungeon-run v5) from a named draw of its own (`world.draws('dungeon:stair')`), as rare as a Battle Frontier facility. It stays locked until the player has beaten a legend: the account holds any legend's mark (`LEGEND_HONORS`), legends are fought at the Summit ([dungeon-summit](../dungeon-summit/brief.md)), and this is the same test that grants the Legend Breaker title in [achievements.ts](../../../../../src/server/achievements.ts).
- Reuse: bottle caps in [src/server/bottle-caps.ts](../../../../../src/server/bottle-caps.ts) and `Items.BottleCap` and `Items.GoldenBottleCap`, ranking reads like [src/server/gym-seats.ts](../../../../../src/server/gym-seats.ts) (public rows), a paged list ([paged-lists](../../../../../.agents/skills/paged-lists/SKILL.md): the leaderboard uses `createPager`).
- Scaling: foes against the player's own team, so their level follows the party's mean level plus a step per floor; write the table in `src/data/overworld/dungeon-stair.ts` with the floor-to-level rule in one place.
- Contracts: [dungeon-run](../../contracts/dungeon-run.md), [dungeon-floor](../../contracts/dungeon-floor.md).
- Skills: `server-reads` (the leaderboard is a public read), `server-function-validation`, `paged-lists`, `action-forms`, `data-yaml`, `ts-style`.

## Steps

- [ ] Migration `0014_dungeon_stair.sql`: `stair_best` (player, best floor, reached_at, generation) and `stair_milestones` (player, floor, generation), no foreign keys.
- [ ] `registerDungeonKind(EndlessStair, ...)`: foe levels and rosters from the party, a heal-all after every 8th floor (a server function that restores HP and status of the locked party, once per floor).
- [ ] Score and milestones: write best on every floor reached, pay each 8th floor once through `grantItem` and `grantGold(..., 'stair-milestone')`.
- [ ] The leaderboard read (top N, the player's own rank) and its screen.
- [ ] Place the entrance: a standalone `DungeonGate` through a `GateSite` from the kind file's gate plan (`registerDungeonGate`, dungeon-run v5) and its own named draw, with its own `GateStyle` registered here. The gate shows `GateState.Locked` until the account holds a legend's mark, and the server's open refuses a run without one.

## Acceptance

- [ ] `pnpm exec vitest run test/overworld/dungeon/stair` covers the floor-to-level rule, the milestone floors (8, 16, 24, 32, 40 give a Bottle Cap, 48 a Golden Bottle Cap) and the 2,500 times floor purse.
- [ ] `pnpm test:db test/db/dungeon-stair` covers: best only rises, a milestone pays once per account, the heal fires only on 8th floors, another player's run refuses, the leaderboard order and ties, opening refused for an account with no legend's mark and allowed once it holds one.
- [ ] Fast check passes: `pnpm typecheck && rtk proxy pnpm exec oxlint src test` (read the exit code).

## Sizing

L: blast radius medium (a migration, item grants), uncertainty medium (an endless climb's scaling has no past play to check against), size medium.

## Notes for the worker

- Never touch the `db` service on port 54322. `pnpm test:db` is exclusive.
- A non-window run is swept only by idle time, never by window.
- Do not pay gold per floor.
