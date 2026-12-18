---
id: pixel-lit-scene
title: Lit scene on the grid
status: active
priority: should
type: feature
outline: false
milestone: later
size: L
spike: false
gate: true
verify: pnpm exec vitest run test/canvas/effect-batch-grid.test.ts test/canvas/battle/effect-clock.test.ts test/canvas/battle-visual.test.ts
owns:
  - src/canvas/three/effect-batch.ts
  - src/canvas/three/battle-scene.ts
  - test/canvas/effect-batch-grid.test.ts
shared:
  - src/canvas/battle/field/index.ts
  - src/canvas/pixel-look.ts
depends_on:
  - on: pixel-grid
    kind: contract
    via: pixel-grid
---

# Lit scene on the grid

## Goal

The fragment shader of the battle scene's effect batch snaps each fragment to the pixel grid before it shades, cuts alpha to steps with the 4x4 dither, and cuts colour to the ramp. All 12 shapes change at once, with no painter edited. This is the node that decides the look every other pixel node copies, so the maintainer reviews it in the demo and settles the alpha step count (plan: "Still to decide") before dependents start.

## Context

- Source: [pixel-effects.md](../../../../strategy/pixel-effects.md), batch 1.
- Reach is larger than the plan says: `EffectBatch` ([effect-batch.ts](../../../../../src/canvas/three/effect-batch.ts), fragment shader at line 83) draws every move landing and wait with a lit version (a test requires every shape to have one: `test/canvas/battle-visual.test.ts`), every cue's lit version, the battle weather's rain, snow, sand and fog ([field-weather.ts](../../../../../src/canvas/battle/field-weather.ts)), and the shadow and purified auras and the shiny sparkle in battle ([decor.ts](../../../../../src/canvas/battle/decor.ts)). Batches 3 and 4 are mostly done once this lands.
- The scene is a perspective camera, so a quad's uv is not linear in screen space. Snapping a fragment means recovering the uv of the snapped point, for example with `dFdx` and `dFdy` of `pass_uv`. The shader is GLSL 1.00 in a three `RawShaderMaterial` (three 0.186, WebGL2 context): whether derivatives need the extension line or a `glslVersion` switch is unverified, find out first.
- Grid input: `getBattleGrid(...)` from the pixel-grid contract, set once a frame in `battle-scene.ts` `look()` and passed to `effects.begin(...)`. The front slot's sprite pixel is computed in `field/index.ts` where `scene.look` is called (line 754).
- Timing (decided 2026-11-23): Effect animations step on the sprite clock, not every display frame, at no fewer than 12 steps a second (every second tick of the 24fps `SPRITE_TICK`; see the `sprite-fps` skill), so they line up with sprite frames. Battle effects take their time from the battle engine's tick, not from the display frame: the field already advances on `BattleEvents.Tick` in [field/index.ts](../../../../../src/canvas/battle/field/index.ts), and the engine steps at 60 ticks a second with lost time capped at 250ms by `MAX_FRAME` in [battle.ts](../../../../../src/battle/mechanics/battle.ts), so a dropped frame never puts an effect out of step. The shader only reads the time it is given: the node that owns the effect batch passes it a sprite-clock step, never the raw display time.
- Not touched on purpose: the `marks` batch (floor, sprites, baked puffs, `batchHaze` washes). Lights and washes keep their gradients (plan, "Decided").

## Steps

- [ ] Build against `IDENTITY_GRID` first, with a fixed size of 4 device pixels to see the look, then pass the real grid.
- [ ] Snap in the fragment shader, then step alpha through `ALPHA_STEPS` and `DITHER` (injected into the shader source from `pixel-look.ts`, so one definition serves the shader and the 2D path), then cut colour to the ramp.
- [ ] Feed the effect batch its time from the battle tick, stepped on the sprite clock at no fewer than 12 steps a second, so the dither and every effect shape change on sprite frames and a dropped frame does not put one out of step.
- [ ] Decide what happens to `hot`, the shape's white-hot share, which is a second gradient: it takes the same steps.
- [ ] Review in `/demo/move` with the maintainer; tune the steps in `pixel-look.ts`.

## Acceptance

- [ ] `pnpm exec vitest run test/canvas/effect-batch-grid.test.ts test/canvas/battle-visual.test.ts` passes. The new test builds an `EffectBatch` (no GL needed), calls `begin` with a grid, and asserts the grid uniform holds the contract's size and origin and that the fragment source reads it.
- [ ] Speed, measured by hand (WebGL cannot run under Vitest): on `/demo/move` with the busiest landing found (pick the shape with the most quads by counting `kit` calls in a throwaway script, record its name), record 300 `requestAnimationFrame` deltas through a console snippet, and read the GPU time in Chrome's Performance panel. After the change, p95 frame time stays under 16.7ms (60fps). Record the before and after medians and p95 in `outcome.md`.
- [ ] Timing: a test steps the effect batch's time through a battle tick run at 60 ticks a second and shows the effect advances in sprite-clock steps of at least 12 a second, and that a 250ms stall advances it by the capped time and no more.
- [ ] The maintainer approves the look in `/demo/move`, on a bright and a dark ground (this is why `gate: true`).
- [ ] Fast check passes: `pnpm typecheck && rtk proxy pnpm exec oxlint src test` (read the exit code).

## Sizing

L: uncertainty high (derivatives in a RawShaderMaterial under WebGL2 and snapping through a perspective quad are unverified), blast radius medium (one shared shader that every lit painter goes through), verifiability medium (a manual frame measure and a look review). Size is medium: three files, well under 400 lines.

## Notes for the worker

- Read the `move-visuals` skill. Every move is painted twice (canvas and lit); this node changes only the lit pass. Never edit a painter except where its output breaks on the grid, and say which in the log.
- The 2D fallback (no WebGL) is left as it is: the node that would have redone it was dropped on 2026-11-23, since it only touches the fallback. Do not touch `paintWeather` or `cast.visual.draw`.
- Alpha cut to steps removes the premultiplied soft edge: check the `cover` and `glare` split near the end of the shader still composites light correctly on a clear canvas.
- Run `pnpm dev` and `pnpm db` only for the demo check, and stop the dev server afterwards.
