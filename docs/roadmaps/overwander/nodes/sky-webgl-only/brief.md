---
id: sky-webgl-only
title: The weather is drawn only through WebGL, with no 2D sky painters
status: todo
priority: could
type: refactor
outline: true
milestone: later
size: M
spike: false
gate: false
added: 2026-12-05
verify: pnpm exec vitest run test/canvas/sky.test.ts && pnpm typecheck
owns:
  - src/canvas/sky/**
shared:
  - src/components/demo/WeatherDemo.tsx
  - test/canvas/sky.test.ts
provides: []
depends_on:
  - on: board-webgl-only
    kind: hard
    why: Drops the 2D sky only once the board itself is WebGL only
---

# The weather is drawn only through WebGL, with no 2D sky painters

## Goal

The sky module keeps only its batched painters (`batchSky`, `batchWash` and what they read). The 2D painters, `paintSky` and its sub-painters (`paintFall`, `paintCurtain`, `paintSheen`, `paintShower`, `paintLamplit`), are removed.

## Context

- Follows `board-webgl-only` (2026-12-05), which removed the board's 2D canvas fallback. Since then the board draws weather only through the batch.
- The 2D painters are still reached from two places: the weather demo's WebGL switch (`WeatherDemo.tsx`), and `test/canvas/sky.test.ts`, which drives `paintSky` with a stub context to check the sheen field, the aurora and the cost per window size.

## Scope

1. Move the sky tests that check shared work (the sheen and aurora fields, drop placement, cost) onto the batched painters or the field code they share.
2. Remove the demo's WebGL switch and its 2D pass.
3. Remove the 2D painters and anything only they read.

## Acceptance

- Nothing in `src/canvas/sky` takes a `CanvasRenderingContext2D` to draw the weather.
- The weather demo and the board draw every weather as before.
- `pnpm typecheck`, lint on touched files and `pnpm exec vitest run test/canvas/sky.test.ts` pass.
