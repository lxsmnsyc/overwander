---
id: dungeon-fight-resume
title: Resume a dungeon fight after a reload (spike)
status: done
spent: 207000
priority: could
type: feature
outline: false
milestone: later
size: M
spike: true
gate: true
added: 2026-11-28
risk: low
verify: pnpm exec vitest run test/battle/replay
owns:
  - test/battle/replay/**
  - docs/roadmaps/overwander/nodes/dungeon-fight-resume/**
shared: []
provides: []
depends_on:
  - on: dungeon-fights
    kind: hard
    why: Replaces its rule that a fight left mid-way counts as a flee
---

# Resume a dungeon fight after a reload (spike)

## Goal

Answer whether a dungeon fight can resume where it stood after a reload or a dropped connection, instead of counting as a flee that fails the run (dungeon-fights' rule, `src/server/dungeon-fights.ts` around line 533). The maintainer asked for this on 2026-11-28, if it is possible. This node ships a verdict and, if it is possible, the brief of the node that builds it; it changes no player-facing behaviour.

## Context

- The engine is seeded: `Battle` holds an `AleaRNG` from its seed (`src/battle/battle.ts:100`) and advances by `tick(duration)` (line 143). The browser driver in `src/battle/mechanics/battle.ts` feeds it wall-clock durations from `Date.now()` and `requestAnimationFrame`, so two runs of one fight tick in different steps.
- A battle record keeps the team snapshots and the outcome, not the orders given. AI trainers (`src/battle/ai/`) decide from the battle state, and a trainer's `think` and `reaction` are in milliseconds.
- docs/engine.md and docs/engine/time-and-phases.md describe the clock, the seed and the phases.
- Two ways to resume: replay the fight from its seed, its snapshots and a log of each order with the tick it was given (orders sent to the server as given); or save the state outright. Neither may let a player undo a turn by reloading.

## Steps

- [x] A replay test in `test/battle/replay/`: build one fight from fixed snapshots and a seed, drive it with a fixed tick step and a scripted order log, then drive it again and assert both end in the same state at every logged tick (health, statuses, stages, cooldowns, field). Then drive it with uneven tick steps that sum to the same times and see whether it still matches.
- [x] Find every source of divergence: wall clock reads, `Math.random`, iteration over unordered collections, AI timing, float drift across tick sizes. List each with file and line.
- [x] Write the verdict in `outcome.md`: possible or not, at what cost, which way (replay or saved state), what the server must store per order, how a reload rejoins, and how an undo by reload is prevented. If possible, write the brief of the build node beside it (`../dungeon-fight-resume-build/brief.md`, status todo) for the maintainer.

## Acceptance

- [x] `pnpm exec vitest run test/battle/replay` passes and pins what was found: same seed, snapshots, step and orders give the same fight; and whatever uneven steps do.
- [x] `outcome.md` holds the verdict and the list of divergences; the maintainer reads it before any build node runs (why `gate: true`).
- [x] Typecheck and oxlint on the touched files pass (read the exit code).

## Sizing

M: a test harness over the engine and a written verdict, no production change.
