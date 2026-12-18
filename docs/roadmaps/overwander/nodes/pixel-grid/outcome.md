# Outcome: pixel-grid

## Built

- `src/canvas/pixel-grid.ts`: `PixelGrid`, `IDENTITY_GRID`, `createPixelGrid`, `getBattleGrid`, `getBoardGrid`, `snapToGrid` and `bufferSize`, as contract `pixel-grid` v2 states them.
- `src/canvas/pixel-look.ts`: `ALPHA_STEPS` (3, so the levels are none, a third, two thirds and full), `DITHER` (Bayer 4x4, each rank moved to the middle of its sixteenth), `ditherAt`, `stepAlpha`, `createRamp` (30% toward black and 30% toward white) and `quantizeImage`.
- `test/canvas/pixel-grid.test.ts` and `test/canvas/pixel-look.test.ts`: 14 cases, covering everything the acceptance list asks for.
- Nothing is wired into a painter, and neither file reads a clock or `Math.random`.

## Contract change (v1 to v2)

- Functions are named with a verb, as ts-style asks: `pixelGrid` became `createPixelGrid`, `battleGrid` became `getBattleGrid`, `boardGrid` became `getBoardGrid` and `rampOf` became `createRamp`. The briefs of `pixel-lit-scene`, `pixel-sky` and `pixel-board-lights` were updated to the new names.
- `getBoardGrid(width, origin, ratio)` takes the fitted picture's width (`fitPicture(...).width`, CSS pixels). The board's sprite pixel is `CELL * magnify / SPRITE_STANDS`, and `magnify` is that width over `pictureWidth()`. `boardView()` does not hold the screen size, so the grid cannot be worked out from it alone. At the middle row `scaleAt(0.5)` is 1 on both boards, so it drops out.

## Decisions

- `stepAlpha` keeps a value already on a step (within 1e-6), so `quantizeImage` is idempotent despite float error at the 85 and 170 bytes.
- `quantizeImage` cuts alpha only. Colour is left for the shader or bake that owns an effect to cut to its ramp, since a painted buffer does not say which ramp its pixels belong to.

## For the nodes that follow

- Since `board-webgl-only`, the board draws only through the WebGL scene. The grid's geometry still applies there, but board effects are not painted into an `ImageData`, so `quantizeImage` fits the battle field (2D canvas) and the dungeon overlay, while the board nodes (`pixel-sky`, `pixel-board-lights`, `pixel-auras`, `pixel-raid-sites`) need the same look in a shader: `ditherAt` and `stepAlpha` as GLSL. `pixel-lit-scene` should decide that before those start.

## Checks

- `pnpm exec vitest run test/canvas/pixel-grid.test.ts test/canvas/pixel-look.test.ts`: 14 pass.
- `pnpm typecheck` passes. `oxlint` on the four files exits 0.
