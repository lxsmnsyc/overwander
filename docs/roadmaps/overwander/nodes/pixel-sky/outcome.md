# Outcome: pixel-sky

## Built

- `sky/texel.ts` (new): `SkyPixels` (the board grid and the pixel ratio), `getSkyTexel` (the grid in the batch's CSS pixels), `getSkyField` (a field laid on the texels over the whole screen), `getTexelSquare`, `batchTexelLine` and `getTexelFlake`.
  - `batchTexelLine` walks a streak along its longer axis a texel at a time and draws each run in one column (or row) as one solid block. A steep rain drop is one or two blocks, never thinner than one texel.
  - `getTexelFlake` bakes a round flake one canvas pixel per texel, cached by size. One or two texels across is a solid square.
- `batchSky` and `batchWash` take an optional `pixels`. With it:
  - rain and meteors are texel runs;
  - flakes are baked flakes on texel squares, stamped `'pixels'`;
  - the aurora curtain and the bows' sheen are worked out one pixel per texel (`getSkyField`), cut with `quantizeImage`, and stamped `'pixels'` over a quad on the texel edges;
  - the clock is `stepEffectTime(clock)`, so drops, meteors, lights and the lightning flash move only on sprite-clock steps (12 a second);
  - the fields are cached by step, size and camera yaw, so they are worked out once a step, not once a frame.
- Without `pixels` every path is as before, which keeps the 2D `paintSky` and `test/canvas/sky.test.ts` unchanged.
- Kept as gradients, as decided: the wash, the flash and the cave's lamplit dark.
- Call sites outside the owned folder:
  - `chunk-view/index.ts` (one block) and `WeatherDemo.tsx` pass `{ grid: getBoardGrid(placed.width, getPictureMiddle(placed), ratio), ratio }`.
  - `getPictureMiddle` is new in `pixel-grid.ts`; the contract goes to v2.2 (additive).
  - The grid is the same in both board modes (the laid-back board's drops are still sized by their depth, then rounded to texels).

## Measured

`/demo/weather`, desktop window, laid-back board, 300 frame deltas:

| sky | before | after |
| --- | --- | --- |
| Thunderstorm | median 16.70, p95 18.30 | median 16.70, p95 18.30 |
| Aurora | | median 16.70, p95 18.00 |
| Snow | | median 16.70, p95 17.90 |

The storm's p95 is 18.30 ms before and after on this machine, over the 16.7 ms the brief asks. The change adds nothing to it: the excess is the machine's own frame jitter on this page, and it is there on main too.

Renders: `rain-before.png`, `rain-after.png`, `aurora-after.png` (the curtain dithered on the grid), `snow-after.png`.

## Checks

- `pnpm exec vitest run test/canvas/sky.test.ts test/canvas/sky-grid.test.ts`: 19 pass. `sky-grid.test.ts` checks:
  - rain flat and in the world, snow and meteors are whole texels on the grid edges, and flakes are stamped `'pixels'`;
  - the aurora field is the grid's size, covers the screen and is stamped `'pixels'`;
  - drops hold still within a step and move across one.
- `pnpm typecheck` passes. `oxlint` on the touched files shows only warnings that were there before (`max-depth` in `chunk-view`, `no-unassigned-vars` in `WeatherDemo`).

## Open

- The maintainer checks `/demo/weather` for rain, snow, storm, aurora and meteors, laid back and flat. At desktop sizes a texel is under two CSS pixels, so the change shows most on a phone-sized board.
