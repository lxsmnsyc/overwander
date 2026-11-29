---
id: dungeon-frontier
title: Battle Frontier
status: done
spent: 492652
priority: could
type: feature
outline: false
milestone: later
size: L
spike: false
gate: false
verify: pnpm exec vitest run test/overworld/dungeon/frontier && pnpm test:db test/db/dungeon-frontier
exclusive: [db-container]
owns:
  - src/overworld/dungeon/kinds/frontier.ts
  - src/data/overworld/dungeon-frontier.ts
  - src/server/dungeon-frontier.ts
  - test/overworld/dungeon/frontier/**
  - test/db/dungeon-frontier*
shared:
  - src/server/stops.ts
  - src/overworld/chunk-snapshot.ts
  - src/game/overworld/interact.ts
  - src/data/text/*/dungeon.yaml
provides: []
depends_on:
  - on: dungeon-gate-states
    kind: hard
    why: A kind ships only once its gate shows cleared and locked, never a beam on a cleared gate
  - on: dungeon-elite-four
    kind: hard
    why: Edits the same stops.ts and interact.ts branches right after the first kind has moved its own; the order avoids a conflict the shared-file note cannot plan around
  - on: dungeon-walking
    kind: hard
    why: Needs the floor layer end to end
  - on: dungeon-fights
    kind: behavior
    via: dungeon-run
  - on: dungeon-entrances
    kind: behavior
    via: dungeon-run
---

# Battle Frontier

## Goal

The `FrontierBrain` landmark opens seven ladder floors under that Brain's house rule. Each floor is one room in a straight ladder whose only foe is the stairs' guard, a Factory trainer with three from the rental crate (rooms pay nothing, as the Gold table says), and the seventh floor ends at the Brain. Silver and gold symbols and the crown gate move from the single fights to the run.

## Context

- Source: [dungeons.md](../../../../strategy/dungeons.md), kinds table, "Prizes" and "Gold" (the Frontier row), batch 5.
- What exists: the landmark and its fight in [stops.ts](../../../../../src/server/stops.ts) (`getFrontierBrain`, `tookTheHouse`, `FRONTIER_BRAIN_SYMBOLS`, the gold party for a holder of the silver symbol), the house rules in [experts/frontier.ts](../../../../../src/data/overworld/experts/frontier.ts) (`FrontierRule`, `FRONTIER_BRAIN_RULES`, `frontierTeamSize`, arcade panels, Pike curtains), the rental crate in [stop/rental.ts](../../../../../src/overworld/stop/rental.ts) (`rentalOffer`, `rentedHand`, `FRONTIER_RENTAL_OFFER`) and `FRONTIER_TIME_LIMIT`. The entrance is the existing landmark: no new cell and no draw.
- Contracts: [dungeon-run](../../contracts/dungeon-run.md) (`startDungeonFight` takes the `rented` picks), [dungeon-floor](../../contracts/dungeon-floor.md) (`ladderFloor`).
- Skills: `action-forms`, `server-function-validation`, `data-yaml`, `ts-style`. Read [src/battle/CLAUDE.md](../../../../../src/battle/CLAUDE.md) for house rules in the engine.

## Steps

- [ ] `registerDungeonKind(Frontier, ...)` with the rule set per Brain, three-a-side, and the rental crate derived from the run's floor id so a reload cannot reroll it.
- [ ] Seven floors, a Factory trainer on each stairs, the Brain last. A second clear after the silver symbol fields the gold party and pays the gold symbol, as today.
- [ ] The crown gate: entering needs the region's Champion title (as `enterStop` asks).
- [ ] Gold: `FRONTIER_GOLD` for the Brain, 25k to 60k per floor guard, nothing in the rooms.
- [ ] Retire the single-fight path for `FrontierBrain` in `stops.ts` and `interact.ts`; text in the three locales.

## Acceptance

- [ ] `pnpm exec vitest run test/overworld/dungeon/frontier` covers seven floors per Brain, each house rule applied, the rental offer stable across reloads, and the gold bands.
- [ ] `pnpm test:db test/db/dungeon-frontier` covers: the crown gate, the silver symbol on the first clear, the gold party and symbol on the second, a lost floor failing the run, pay once per window.
- [ ] Fast check passes: `pnpm typecheck && rtk proxy pnpm exec oxlint src test` (read the exit code).

## Sizing

L: uncertainty medium (house rules inside a long run: Arcade panels and Pike curtains may assume one fight), blast radius medium (`stops.ts`), size medium.

## Notes for the worker

- Never touch the `db` service on port 54322. `pnpm test:db` is exclusive.
- If a house rule cannot hold across floors (a per-fight timer, an arcade panel), apply it per fight and say so in the outcome.
- Do not rename the Frontier's facility names: the Endless Stair is not a Battle Tower (a name that stays off the mainline facilities).
