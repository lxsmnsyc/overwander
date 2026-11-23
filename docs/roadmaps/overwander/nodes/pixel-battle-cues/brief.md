---
id: pixel-battle-cues
title: Battle cues on the grid
status: todo
priority: could
type: feature
outline: false
milestone: later
size: S
spike: false
gate: false
verify: pnpm exec vitest run test/canvas/battle-visual.test.ts
owns:
  - src/canvas/battle/cues/**
shared: []
depends_on:
  - on: pixel-canvas-moves
    kind: hard
    why: Cues are drawn by the same loop and buffer that pixel-canvas-moves builds; the cue painters are only edited where the buffer shows one breaking
---

# Battle cues on the grid

## Goal

Fix what is left over for the cue painters (`src/canvas/battle/cues/`) once `pixel-lit-scene` and `pixel-canvas-moves` have landed: a cue whose line or fill disappears or bands badly in the grid buffer, found by looking at each cue kind in `/demo/battle`. If neither earlier node leaves a broken cue, this node has no work and is dropped.

## Context

- Source: [pixel-effects.md](../../../../strategy/pixel-effects.md), batch 3. The plan asked for a buffer of its own and for atlas marks on the grid. Neither exists to build: cues are `casting` entries in the same loop as moves (they get their buffer from `pixel-canvas-moves`), they have lit versions in [cues/lit/](../../../../../src/canvas/battle/cues/lit/) that the lit shader already changes, and no effect atlas is left in `public/sprites/`.
- Recommendation in the roadmap report: drop this node and fold any fix into `pixel-canvas-moves`.

## Acceptance

- [ ] Every cue kind in [kinds.ts](../../../../../src/canvas/battle/cues/kinds.ts) is seen in `/demo/battle` in both paths (WebGL and WebGL off) with nothing missing; the log lists each checked kind.
- [ ] `pnpm exec vitest run test/canvas/battle-visual.test.ts` passes.
- [ ] Fast check passes: `pnpm typecheck && rtk proxy pnpm exec oxlint src test` (read the exit code).

## Sizing

S: a review pass with at most a few painter tweaks; it exists only as a possible follow-up and is a `hard` chain on the same loop as `pixel-canvas-moves`, so it merges into that node if both are kept.

## Notes for the worker

- Do not add a buffer or a setting. Edit a painter only where its output breaks on the grid.
