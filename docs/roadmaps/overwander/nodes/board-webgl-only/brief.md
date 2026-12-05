---
id: board-webgl-only
title: The board is WebGL only, with no 2D canvas fallback
status: done
priority: could
type: refactor
outline: true
milestone: later
size: L
spike: false
gate: false
added: 2026-12-04
verify: pnpm exec vitest run test/canvas && pnpm typecheck
owns:
  - src/canvas/overworld/gate-sprite.ts
  - src/canvas/overworld/terrain-cell.ts
  - src/canvas/overworld/tile-quad.ts
  - src/canvas/dungeon/board-floor.ts
shared:
  - src/canvas/overworld/chunk-view/index.ts
  - src/canvas/overworld/board.ts
  - src/canvas/three/board-scene.ts
  - src/canvas/dungeon/**
  - src/components/demo/**
provides: []
depends_on: []
---

# The board is WebGL only, with no 2D canvas fallback

## Goal

The overworld and dungeon board draws only through the WebGL scene (`src/canvas/three/board-scene.ts`). The 2D canvas path that draws the board when there is no scene is removed, with every branch that exists only to serve it.

## Context

- Decided by the maintainer on 2026-12-04: "remove the fallback to 2d canvas. We'll go full webgl."
- Today the board keeps two renderers in step. Every look change has to be made twice or the fallback drifts. Known drift at the time of writing: the 2D fallback draws no side walls in the League's halls, and its gates (`gate-sprite.ts`) stand square to the page, while the scene's gates and emblems lean with the camera's height perspective (commits `bf21fb31f`, `b388cd725`, `58988278e`).
- The fallback is reached when the scene is not built yet or WebGL is missing: `chunk-view/index.ts` has about 36 `show == null` / `batch == null` branches, and paints ground per cell (`paintGround`, "the fallback for a board with no scene").
- The flat board (`boardView().mode === '2d'`, the phone's straight-down view) is **not** the fallback. It is a camera mode of the scene and stays.

## Scope

1. List every path that draws the board without the scene: the chunk view's no-scene branches, the per-cell ground composer, `gate-sprite.ts`, the dungeon painters' canvas drawing in `board-floor.ts` and `src/canvas/dungeon/`, and the demos that force 2D.
2. Decide what a browser without WebGL sees: a plain message in the board's place, not a second renderer.
3. Remove the fallback code and the tests that only cover it. Keep anything the scene still reads (for example sprite sheets, tile packs, the board projection).
4. Keep the loading state: until the scene is built, the board shows the flat colour it shows now, not a canvas drawing.

## Acceptance

- [x] No board drawing path runs without the WebGL scene.
- [x] The flat (phone) camera mode still works.
- [x] A browser without WebGL gets a clear message rather than a blank or broken board.
- [x] `pnpm typecheck`, lint on touched files and `pnpm exec vitest run test/canvas` pass (one sprite metadata test times out on main as well).

## Open questions

- Whether the battle scene or any other canvas (weather, sky) has its own 2D fallback that goes in the same node, or stays.
