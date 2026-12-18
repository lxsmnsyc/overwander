# Outcome: pixel-lit-scene

Built and measured. The maintainer approved the look on 2026-12-19, with `ALPHA_STEPS` kept at 3.

## Built

- `effect-batch.ts`: the shader is GLSL 3 now (`glslVersion: GLSL3`, `in`/`out`, `fragColour`), which makes `dFdx` and `dFdy` core rather than an extension. Each fragment works out its texel from `gl_FragCoord` and the `grid` uniform, and shades the quad's uv at the texel's centre, found from the uv's screen derivatives, so the snap holds through the perspective camera. Alpha and the white-hot share are cut with `stepShare` (the steps and the dither written in from `pixel-look.ts`). Colour is cut to the tint's ramp: near black, dark, base or light, by its shade against the tint. `snap(grid, bufferHeight)` sets the grid and keeps it until set again.
- `battle-scene.ts`: `snap(frontPixel)` builds `getBattleGrid` from the stage and ratio `look` was given, and snaps both `effects` and `decor`, so auras, the shiny sparkle and the battle weather are cut too. It is a call of its own after `look`, not an argument to `begin`, because the front slot's pixel is known only once the slots are placed.
- `field/draw.ts`: `getFrontPixel(slots)`, the largest base scale on the field (`slot.radius / SPRITE_SCALE_DIVISOR`).
- `effect-clock.ts` (new, since moved to `src/canvas/` by pixel-auras): `EFFECT_STEP` is two sprite ticks (12 steps a second). `advanceEffectClock` turns each battle tick's duration into whole steps and carries the rest. `stepEffectTime` holds a running time to its step.
- `field/index.ts`: with a scene, casts advance by the effect clock and decor and weather read the stepped clock. The painted fallback still advances every tick.
- `pixel-look.ts` exports `RAMP_LIGHT` and `RAMP_DARK` (contract v2.1, additive). `battle.ts` exports `MAX_FRAME` for the timing test.

## Decisions

- `hot` takes the same alpha steps and dither as alpha, then mixes toward white.
- A painted 2D effect shown over a WebGL field (a move with no lit version) also advances on the stepped clock, since casts share one `advance`. Without WebGL nothing changes.
- The ribbon's flow read `pass_look.z`, which is `uv.x`. It reads the snapped `p.x` now, so the ripple steps with the rest.

## Measured

- At the demo's size (900 device pixels tall, ratio 2) the grid is 2.74 device pixels, which matches the dummy sprite's own pixels.
- With the grid boosted 4x for a check, the glow breaks into square dithered texels through the perspective (`renders/grid-x4-check.png`). Quads smaller than a texel (thin streaks) still show partial texels at their edges.
- Frame time on `/demo/move`, Flamethrower cast every 1.5 s, 300 `requestAnimationFrame` deltas: before median 16.70 ms, p95 17.40 ms; after median 16.70 ms, p95 17.30 ms. Both sit on the 60 Hz refresh, and the p95 over 16.7 is vsync jitter that `main` shows too. GPU time in Chrome's Performance panel was not read.
- Premultiplied light still composites on a clear canvas: the dark ground frame shows the beam lit without a dark fringe (`renders/dark-flamethrower.png`).

## Checks

- `pnpm exec vitest run test/canvas`: 440 pass, including `effect-batch-grid.test.ts` (3) and `effect-clock.test.ts` (4).
- `pnpm typecheck` passes. `oxlint` on the touched files: no errors. One max-depth warning in `draw.ts` line 760 was already there.

## Review

- Approved on a bright and a dark ground (`renders/bright-flamethrower.png`, `renders/dark-flamethrower.png`). The maintainer noted the terrain's fog as the one look left off the grid.

## Follow-up: the battle haze on the grid

- The fog that dissolves the battle ground into the sky drew 3-unit squares with its own Bayer copy. Its squares are now the front slot's sprite pixel, counted from the drawing's origin, so they land on the effect texels, and it reads `ditherAt` from `pixel-look.ts` (`renders/haze-on-grid.png`). The slots are placed before the ground so both share one `frontPixel`.
- About 7x more squares made turning the camera drop to 30 fps (median 33 ms). Each row's ground points are now interpolated from its two ends (the camera never rolls), and a square compares its squared distance against 16 precomputed thresholds. Turning measured median 16.7 ms, p95 17.6 ms (`main`: 16.7, 17.1).
