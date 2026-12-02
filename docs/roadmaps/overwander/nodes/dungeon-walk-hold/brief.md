---
id: dungeon-walk-hold
title: Dungeon walking holds and slides
status: done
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
  - src/game/dungeon/ src/components/overworld/dungeon/FloorCanvas.tsx src/canvas/dungeon/
shared: []
provides: []
depends_on: []
---

# Dungeon walking holds and slides

## Goal

Walking on a dungeon floor moves one tile per press: holding a direction or a pressed cell does not keep walking. Each step also jumps from cell to cell, the "teleporting walk" the overworld fixed months ago. The overworld walk is not affected.

## Context

- Source: the maintainer's play review of the dungeon batch (2026-12-02).
- Read how the overworld fixed its teleporting walk (`git log -S` on the overworld slide, `src/canvas/overworld/metrics.ts` `SLIDE_PACE`) and reuse that path rather than writing a second one.

## Acceptance

- [x] Holding a direction, or pressing a far cell, walks there step after step at `STEP_PACE`, as on the overworld.
- [x] Each step slides between cells over the step's time, with the same interpolation the overworld board uses; no frame shows the walker jump a whole cell.
- [x] A test drives a held walk across several cells and reads positions between steps.
- [x] Typecheck and oxlint on touched files pass.
