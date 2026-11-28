---
id: dungeon-gate-emblems
title: First three gate emblems
status: active
priority: should
type: feature
outline: false
milestone: later
size: S
spike: false
gate: true
added: 2026-11-23
verify: pnpm exec vitest run test/canvas/gate-emblems.test.ts
owns:
  - scripts/art/gates/**
  - test/canvas/gate-emblems.test.ts
shared: []
provides: []
depends_on:
  - on: dungeon-gate-model
    kind: hard
    why: Registers each emblem in the style registry and replaces the model's placeholder, which are code in the model node and not a frozen contract
---

# First three gate emblems

## Goal

The pixel-art emblems of the League gate, the Hall of Fame and the legendary lair, each in its normal, grey (cleared) form, drawn by a script and registered with its style. The mockup's emoji are stand-ins. The padlock for the locked state is drawn here too, replacing the model node's code-drawn placeholder (the maintainer found the placeholder symbols hard to read, 2026-11-28).

## Context

- Source: [dungeons.md](../../../../strategy/dungeons.md), "Decided" (the shared gate model). Mockup: [mockup.png](../dungeon-gate-model/mockup.png).
- Trim and caps per style: League gate gold points, Hall of Fame blue orbs, legendary lair violet crystals. The emblem takes the trim colour.
- Art is drawn by scripts and packed into an atlas, as the board's landmark art is ([scripts/art/landmarks/tera.ts](../../../../../scripts/art/landmarks/tera.ts)). Follow that route; generated sheets are regenerated after merging, never merged by hand.

## Acceptance

- [ ] `pnpm exec vitest run test/canvas/gate-emblems.test.ts` passes: each of the three styles has an emblem in both forms, at one size, with only opaque and fully transparent pixels.
- [ ] The maintainer approves the three emblems on the gate in `/demo/board` (this is why `gate: true`).
- [ ] Fast check passes: `pnpm typecheck && rtk proxy pnpm exec oxlint src test` (read the exit code).

## Sizing

S: a known pattern (art script and atlas), three small sprites; the look is judged by eye.

## Notes for the worker

- `VITE_SPRITE_ORIGIN= pnpm dev` shows local art; never edit `.env`. Stop the dev server after.
- Other dungeons' emblems are drawn in their own nodes.
