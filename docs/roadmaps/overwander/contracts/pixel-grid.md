---
name: pixel-grid
version: 2
status: frozen
defined_by: pixel-grid
---

# Contract: pixel-grid

## Purpose

The size and origin of the effect pixel (one texel per sprite pixel) for the battle field and for the board at any zoom, the look every texel is cut to (alpha steps, dither, colour ramp), and one function that applies that look to a painted buffer. Every `pixel-*` node reads these and nothing else to decide what a texel is. [pixel-effects.md](../../../strategy/pixel-effects.md) has the design.

## Interface

Plain TypeScript, no Solid and no component imports (`src/canvas` rule). All lengths are device pixels of the canvas backing store unless a name says otherwise.

```ts
// src/canvas/pixel-grid.ts
export interface PixelGrid {
  /** Device pixels one texel spans. At least 1, may be fractional. */
  size: number;
  /** Where a texel edge falls, in device pixels from the canvas's top left, in [0, size). */
  originX: number;
  originY: number;
}

/** One texel per device pixel: the look every surface has today. The stub consumers build against. */
export const IDENTITY_GRID: PixelGrid;

/** A grid from the drawn size of one sprite pixel and the drawing's origin, both in CSS pixels, and the canvas's pixel ratio. */
export function createPixelGrid(pixel: number, origin: { x: number; y: number }, ratio: number): PixelGrid;

/** The battle's grid: `frontPixel` is drawing units per sheet pixel of a size-1 species at the front slot, `stage` is the field's transform. */
export function getBattleGrid(
  frontPixel: number,
  stage: { scale: number; offsetX: number; offsetY: number },
  ratio: number,
): PixelGrid;

/**
 * The board's grid for the view in hand. `width` is the fitted picture's width (`fitPicture(...).width`) and
 * `origin` the board's centre, both in CSS pixels. Reads `boardView()` through `pictureWidth()`, so it answers
 * for the laid-back and the flat board alike.
 */
export function getBoardGrid(width: number, origin: { x: number; y: number }, ratio: number): PixelGrid;

/** The middle of a fitted picture, in CSS pixels: the origin `getBoardGrid` takes. */
export function getPictureMiddle(picture: { x: number; y: number; width: number; height: number }): { x: number; y: number };

/** The centre of the texel holding a device-pixel point. */
export function snapToGrid(grid: PixelGrid, x: number, y: number): [number, number];

/** How many texels cover a device-pixel area, rounded up: the size of an offscreen buffer drawn at the grid. */
export function bufferSize(grid: PixelGrid, width: number, height: number): { width: number; height: number };
```

```ts
// src/canvas/pixel-look.ts
/** Alpha levels an effect may have: none, a third, two thirds, full. Tuned by pixel-lit-scene. */
export const ALPHA_STEPS: number;
/** A 4x4 ordered-dither threshold matrix, row-major, every value in (0, 1). */
export const DITHER: readonly number[];
/** The threshold for texel (x, y): `DITHER[(y & 3) * 4 + (x & 3)]`. */
export function ditherAt(x: number, y: number): number;
/** Alpha cut to its step, rounding up where the dither says so. Returns one of the step levels. */
export function stepAlpha(alpha: number, x: number, y: number): number;
/** How far toward white a ramp's light shade goes, and toward black its dark shade, for a shader to write in. */
export const RAMP_LIGHT: number;
export const RAMP_DARK: number;
/** An effect's colour with one lighter and one darker, for a shader or a bake to cut to. */
export function createRamp(rgb: readonly [number, number, number]): { dark: [number, number, number]; base: [number, number, number]; light: [number, number, number] };
/** Cut a painted buffer to the look, in place. `image` is already at grid size, so pixel (x, y) is texel (x, y). */
export function quantizeImage(image: ImageData): void;
```

## Behavior

- A grid is never smaller than one device pixel. A zero or negative sprite pixel (a slot that has not laid out yet) answers `IDENTITY_GRID`.
- `size` is the sprite pixel as drawn, not rounded. Sprites sampled with nearest filtering at a fractional scale already have texels of alternating widths, and the effect grid matches them.
- The grid is one size for the whole picture, taken at one reference: the front slot in battle, the middle row of the board. A slot at the back draws its sprite pixels smaller than a texel. This is decided, not a bug.
- `origin` is the drawing's own origin (the stage offset in battle, the board's centre on the board), reduced modulo `size`, so a texel edge never falls inside a sprite pixel of the reference.
- `ALPHA_STEPS`, `DITHER` and the ramp factors are values, not names: `pixel-lit-scene` tunes them against the demo and consumers read them, never copy them.
- Nothing here reads the clock or `Math.random`.

## Stub

`IDENTITY_GRID` above, and `quantizeImage` as a no-op until the node lands. A consumer reads the grid through `getBattleGrid` or `getBoardGrid`, so swapping the stub for the real one changes no call site.

## Contract tests

`test/canvas/pixel-grid.test.ts` and `test/canvas/pixel-look.test.ts`, written by `pixel-grid`: grid size and origin at several stage scales, ratios and both board modes, `snapToGrid` and `bufferSize` round trips, `stepAlpha` returns only step levels and is monotonic, the dither has 16 distinct thresholds, `quantizeImage` is idempotent.

## Changes

- v1: initial.
- v2.2 (pixel-sky, additive): `getPictureMiddle`, so the board and the weather demo give `getBoardGrid` the same origin.
- v2.1 (pixel-lit-scene, additive): `RAMP_LIGHT` and `RAMP_DARK` are exported, so the effect shader writes the ramp in from the same values.
- v2: functions named with a verb (`createPixelGrid`, `getBattleGrid`, `getBoardGrid`, `createRamp`), as ts-style asks. `getBoardGrid` takes the fitted picture's width, since the board's sprite pixel depends on the screen and `boardView()` does not hold it.
