---
id: dungeon-puzzle-state
title: Puzzle rooms keep their state for the run
status: todo
priority: must
type: bug
outline: false
milestone: later
size: M
spike: false
gate: false
added: 2026-12-02
risk: low
verify: pnpm exec vitest run
owns:
  - src/game/dungeon/ src/overworld/dungeon/puzzles/
shared: []
provides: []
depends_on: []
---

# Puzzle rooms keep their state for the run

## Goal

Leaving a room resets its boulders (and any other moved puzzle piece), so a player who pushed a boulder to cross and walks back can be stuck with no way through.

## Context

- Source: the maintainer's play review of the dungeon batch (2026-12-02).
- Check whether the run record already stores floor state (`src/model/dungeon-record.ts`) before adding to it; a stored change needs a migration and the `no-refactor-migrations` rule applies.

## Acceptance

- [ ] Every moved piece (boulders, sliding stones, switches, gates, cracked floor) keeps its state for the rest of the floor visit, across rooms.
- [ ] No floor can be softlocked by leaving and coming back: a test walks each theme's solution forward, back through every room, and forward again.
- [ ] Decide with the maintainer whether a floor keeps state when left by the stairs and re-entered, and write the decision in the outcome.
- [ ] Typecheck and oxlint on touched files pass.
