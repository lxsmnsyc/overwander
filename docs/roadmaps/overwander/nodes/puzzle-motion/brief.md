---
id: puzzle-motion
title: Puzzle pieces and the walker move visibly
status: active
priority: must
type: feature
outline: false
milestone: later
size: L
spike: false
gate: false
added: 2026-12-02
risk: low
verify: pnpm exec vitest run
owns:
  - src/canvas/dungeon/ src/components/overworld/dungeon/FloorCanvas.tsx
shared: []
provides: []
depends_on: 
  - on: dungeon-walk-hold
    kind: hard
    why: Extends its per-step slide to forced movement and pushed pieces
---

# Puzzle pieces and the walker move visibly

## Goal

Puzzles were built for their rules, not their look. A pushed boulder jumps to its cell; on ice the player teleports to the far side instead of sliding. The maintainer asked for an evaluation of every puzzle's visuals and animations.

## Context

- Source: the maintainer's play review of the dungeon batch (2026-12-02).
- Depends on dungeon-walk-hold for the per-step slide it extends.

## Acceptance

- [ ] Write `review.md` in this node: for each puzzle theme (ice, thin ice, cracked floor, dark, warp pads, conveyors, currents, barriers, sliding stones, boulders, ledges, clues), what moves, what it looks like now, and what it should look like. Show it to the maintainer before building.
- [ ] Boulders and sliding stones slide cell by cell when pushed, with a push pose on the walker.
- [ ] Ice, conveyors and currents carry the walker cell by cell at a forced pace, with a sliding pose and no input taken until it stops.
- [ ] Warp pads, cracking floor and switching barriers each get a short effect.
- [ ] Recordings of each theme shown to the maintainer.
- [ ] Typecheck and oxlint on touched files pass.
