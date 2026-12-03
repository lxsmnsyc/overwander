---
id: puzzle-ledges-mainline
title: Ledge rooms as one-way hops
status: active
priority: must
type: feature
outline: false
milestone: later
size: M
spike: false
gate: false
added: 2026-12-03
risk: low
verify: pnpm exec vitest run
owns:
  - src/overworld/dungeon/puzzles/ledges*
shared: []
provides: []
depends_on: []
---

# Ledge rooms as one-way hops

## Goal

The reworked ledge room (`puzzle-ledges-rework`) grows random pits with ramps. It confuses: it reads as noise, not as a puzzle, and it is not how the genre's ledges work.

## Context

- Source: the maintainer, 2026-12-03: "i'm so confused by your ledges puzzle."
- In the mainline games a ledge is a one-way lip on open ground: you hop down it (south, or sideways) and cannot climb back. A ledge maze (Route 111's desert approach, Route 210, the Victory Road ledges) is a field of such lips where the visible way is wrong and the real way loops round to come down the right lip.
- Memory: puzzles follow mainline, render samples first.

## Acceptance

- [ ] The room is one ground level with ledge lips as one-way edges, drawn as the overworld's own ledge (a lip, hop down only), not pits and ramps.
- [ ] Samples of 3 or 4 room layouts rendered in the real game, shown to and approved by the maintainer before the generator is finished.
- [ ] The tempting straight way is cut by a ledge that drops you short; the solution loops round; a dead-end drop costs a walk back; no softlock.
- [ ] Tests over 30 seeds per depth: solvable, no softlock, the loop and dead-end rules; Ledges digests updated and listed.
