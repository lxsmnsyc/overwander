---
id: dungeon-summit
title: The Summit, where the legends are fought
status: done
spent: 484103
priority: should
type: feature
story: league
outline: false
milestone: later
size: L
spike: false
gate: false
added: 2026-11-27
verify: pnpm exec vitest run test/overworld/dungeon/summit && pnpm test:db test/db/dungeon-summit
exclusive: [db-container]
owns:
  - src/overworld/dungeon/kinds/summit.ts
  - src/data/overworld/dungeon-summit.ts
  - src/server/dungeon-summit.ts
  - test/overworld/dungeon/summit/**
  - test/db/dungeon-summit*
shared:
  - src/server/stops.ts
  - src/overworld/chunk-snapshot.ts
  - src/data/text/*/dungeon.yaml
provides: []
depends_on:
  - on: dungeon-gate-states
    kind: hard
    why: A kind ships only once its gate shows cleared and locked, never a beam on a cleared gate
  - on: dungeon-elite-four
    kind: hard
    why: That node retires the Champion lot's fight, legend seat included; this node gives the legends their new home in the same story, so no release leaves them unreachable
  - on: dungeon-gimmicks
    kind: hard
    why: The Summit's puzzle floors draw from the registered themes, and Victory Road's three are the first registered
  - on: dungeon-walking
    kind: hard
    why: Needs the floor layer end to end
  - on: dungeon-gate-model
    kind: hard
    why: The Summit's gate is a style in the model's registry, with its locked state; the model is code in that node, not a frozen contract
  - on: dungeon-fights
    kind: behavior
    via: dungeon-run
  - on: dungeon-entrances
    kind: behavior
    via: dungeon-run
---

# The Summit, where the legends are fought

## Goal

The legends (Red, Steven, N and the rest of `legends.yaml`) leave the Champion's seat and get a dungeon of their own: the Summit. It is its own landmark, locked until the player holds any region's Champion title. Each Summit seats one legend per window. Four puzzle floors climb to a fifth, where the legend waits alone. Beating them pays their mark and the legend purse.

## Context

- Source: [dungeons.md](../../../../strategy/dungeons.md), "Decided" (the Summit) and the kinds, Prizes and Gold tables. Decided by the maintainer on 2026-11-27: the legend moves out of the Champion lot into a dungeon of its own, and entering needs a Champion title.
- What exists: the legends in [legends.yaml](../../../../../src/data/overworld/experts/legends.yaml) and [legends.ts](../../../../../src/data/overworld/experts/legends.ts) (`LEGENDS`, `LEGEND_HONORS`, `LEGEND_PARTIES`, `LEGEND_CHARSETS`); the seat roll in [chunk-snapshot.ts](../../../../../src/overworld/chunk-snapshot.ts) (`getLegend`, `LEGEND_CHANCE`, the always-a-legend weather from `favorsEverything`); the mark in `awardFor` in [stops.ts](../../../../../src/server/stops.ts); `LEGEND_GOLD` in [gold.ts](../../../../../src/overworld/stop/gold.ts); the Legend Breaker title in [achievements.ts](../../../../../src/server/achievements.ts); the challengers card in [challengers.ts](../../../../../src/game/overworld/challengers.ts). The Champion titles to test against are `CHAMPION_TITLES`.
- Contracts: [dungeon-run](../../contracts/dungeon-run.md) (`DungeonKind.Summit`), [dungeon-floor](../../contracts/dungeon-floor.md) (`generateFloor` for floors 1 to 4, `ladderFloor` for floor 5), [dungeon-puzzle](../../contracts/dungeon-puzzle.md) (the theme registry).
- Skills: `world-generation` (the entrance is a named draw; the fingerprint test must not move), `action-forms`, `server-function-validation`, `data-yaml`, `ts-style`.

## Steps

- [ ] The entrance: a standalone `DungeonGate` through a `GateSite` from the kind file's gate plan (`registerDungeonGate`, dungeon-run v5) and a named draw of its own (`world.draws('dungeon:summit')`), as rare as a Battle Frontier facility. Register a `Summit` gate style (trim, caps and emblem chosen here; the emblem shows the seated legend). `GateState.Locked` until the account holds any `CHAMPION_TITLES` award, and the server's open refuses a run without one.
- [ ] The seat: each Summit rolls one legend per window from its cell and the window (`LEGENDS`), so the gate can show who is up there before the player commits.
- [ ] `registerDungeonKind(Summit, ...)`: floors 1 to 4 are puzzle floors, one theme each, drawn from every theme in the puzzle registry with no theme twice in a run (today Victory Road's three; lair and hideout themes join as their nodes land). Ace trainers in the rooms (at most 2 paying) and an ace on each staircase, at the legend level band. Floor 5 is one room: the legend, their own six from `LEGEND_PARTIES`, in their own sheet.
- [ ] Run rules as every kind: party locked, own medicine only, once per window per Summit.
- [ ] Pay: ace gold (25k to 60k) for each room fight and staircase guard once per window; at the top, the legend's mark (once per account, as today) and `LEGEND_GOLD` (250k to 500k) per window.
- [ ] Retire the legend seat: `getLegend` and `LEGEND_CHANCE` leave the Champion path in `chunk-snapshot.ts` and `stops.ts` (the dungeon-elite-four node already removed the Champion fight itself). The Legend Breaker title and the challengers card read the same marks and need no change.
- [ ] Text in en, ja and es under `src/data/text/*/dungeon.yaml`, including the locked gate's line ("Only a Champion may climb.").

## Acceptance

- [ ] `pnpm exec vitest run test/overworld/dungeon/summit` covers the five-floor plan, no theme repeated in a run across 200 seeds, the legend roll stable within a window, the legend's own six on floor 5, and the gold bands.
- [ ] `pnpm test:db test/db/dungeon-summit` covers: opening refused without a Champion title and allowed with any region's, the mark paid once per account, the purse once per window, a loss failing the run and a restart from floor 1, another player's run refused.
- [ ] No Champion lot rolls a legend any more (a test over many windows, including the weather that used to seat one every time).
- [ ] The world fingerprint test still passes.
- [ ] Fast check passes: `pnpm typecheck && rtk proxy pnpm exec oxlint src test` (read the exit code).

## Sizing

L: blast radius medium (a new landmark draw, the Champion path in `stops.ts` and `chunk-snapshot.ts`), uncertainty low to medium (mixed themes in one run is new; every other part reuses a kind's pattern), size medium.

## Notes for the worker

- This is a child of the [league](../league/brief.md) story: branch from and land on `feat/league`, after dungeon-elite-four.
- Never touch the `db` service on port 54322. `pnpm test:db` is exclusive.
- "Summit" is this game's own name: do not call it Mt. Silver or any mainline place.
- Walls follow the paired-wall rule (every rock cell in a 2x2 block of rock), as every floor does.
