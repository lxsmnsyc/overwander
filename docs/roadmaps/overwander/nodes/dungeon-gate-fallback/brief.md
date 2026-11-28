---
id: dungeon-gate-fallback
title: Dungeon gate on the canvas fallback
status: done
spent: 1180000
priority: should
type: feature
outline: false
milestone: later
size: M
spike: false
gate: false
added: 2026-11-23
verify: pnpm exec vitest run test/canvas/overworld/gate-sprite.test.ts
owns:
  - src/canvas/overworld/gate-sprite.ts
  - test/canvas/overworld/gate-sprite.test.ts
shared:
  - src/canvas/overworld/chunk-view/index.ts
provides: []
depends_on:
  - on: dungeon-gate-model
    kind: hard
    why: Draws the shape `gateParts` describes and reads the style registry, which are code in the model node and not a frozen contract
---

# Dungeon gate on the canvas fallback

## Goal

The canvas board (used when WebGL is absent) draws the same gate as the WebGL scene: the dais, stairwell, pillars, lintel, emblem and beam, from `gateParts` and the style registry, at the fixed angles the canvas board has, with the cleared and locked states.

## Context

- Source: [dungeons.md](../../../../strategy/dungeons.md), "Decided" (the shared gate model). Model, registry and states: [dungeon-gate-model](../dungeon-gate-model/brief.md) and its outcome.
- The fallback lives in `src/canvas/overworld/chunk-view/` (the `chunk-canvas` folder named in the decision does not exist in the tree; this is where the canvas board draws landmarks). Landmarks are drawn there with `stampBeacon`-style helpers: follow how a raid site is stamped.
- Skills: `board-modes`, `app-logic`, `ts-style`.

## Acceptance

- [ ] `pnpm exec vitest run test/canvas/overworld/gate-sprite.test.ts` passes: through a recording context, every registered style and state paints, the cleared gate paints grey with no beam, the locked gate paints a padlock, and the painted extent stays inside the gate's tile plus the pillars' height.
- [ ] The maintainer's look check in the dungeon-gate-model node covers this node's picture: open `/demo/board` with WebGL off and compare each style and state.
- [ ] Fast check passes: `pnpm typecheck && rtk proxy pnpm exec oxlint src test` (read the exit code).
- [ ] The board draws placed gates (from dungeon-entrances' review): chunk-view builds its `gates` map from `getEntranceStyle(chunk, cell)` and passes the style to `landmarkPicture` (its fourth argument), so a `DungeonGate` cell draws the model, or this fallback, instead of a landmark sprite.

## Sizing

M: uncertainty low (the same shape as the model, drawn with canvas primitives), blast radius medium (two lines in the shared `chunk-view/index.ts`), size medium.

## Notes for the worker

- The beam steps on the sprite clock (at least 12 steps a second), not every display frame.
- Keep `chunk-view/index.ts` edits to the call that draws a gate.
- `VITE_SPRITE_ORIGIN= pnpm dev` shows local art; never edit `.env`.
