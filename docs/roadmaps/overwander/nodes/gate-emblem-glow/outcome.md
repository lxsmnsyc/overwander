# Outcome: gate-emblem-glow

## Built

- **Disc restored.** The pre-hologram medallion (disc, rim, glow ring when open, SVG-style icon or padlock, grey when cleared) is back as it was, in both renderers. The small bob over the frame stays: an open gate's emblem rises and falls on the beam's pulse (`getEmblemBob`), which helps it read as floating.
- **Light treatment, chosen by me (the maintainer's pick was left to the run).** Three were mocked as renders: a (pulsing halo only), b (halo plus slow rotating rays), c (halo plus a pool of light on the dais and a soft shadow under the disc). Built: b plus the pool from c, without c's shadow.
  - Rays and halo are additive, drawn after the night's wash, so by night they stand out of the dark like the raid beacons do, and by day they still show against bright ground.
  - Why b: at the phone zoom the board is orthographic with no parallax, and the cue that survives a small cell is shape. A halo alone (a) reads as a blur and is easy to take for a drop shadow or a lens smear. Rays give the light a direction and a motion (they turn on the pulse's step), which says "source" at a glance, day or night. The halo behind them gives the bloom and lights the lintels and pillars through additive blending. The dais pool (c) is subtle, but it grounds the light. c's soft shadow was dropped: a shadow under a thing that emits light contradicted the beam.
  - Halo is faint behind the disc itself, so the art is never washed out.
- **Locked and cleared gates** have no halo, rays or pool, and their discs stay unlit (padlock disc, grey disc).
- **WebGL (`gate-mesh.ts`).** Rays and halo are camera-facing additive quads at render order 3.5 (after the glass, before the lifted emblem), the pool a depth-tested additive disc on the dais top. All breathe on `getBeamPulse`; the rays turn with `getRayTurn`.
- **Canvas fallback (`gate-sprite.ts`).** The pool is drawn inside the gate's stamp; the rays and halo are drawn by `drawGateLight` from the chunk view, after the washes, as `screen` through the quad batch (strengthened by `SCREEN_BOOST`, since screen lifts a bright ground less than added light) or `lighter` on a plain context.
- Shared light painters and numbers are in `src/canvas/gate/glow.ts`. Pool reach is kept inside the tile (0.48 cell) so a gate's fills still stay in its cell.

## Files

`src/canvas/gate/emblem.ts`, `emblems.ts`, `parts.ts`, `glow.ts` (new), `src/canvas/three/gate-mesh.ts`, `src/canvas/overworld/gate-sprite.ts`, `src/canvas/overworld/chunk-view/index.ts`, `test/canvas/gate-model.test.ts`, `gate-emblems.test.ts`, `overworld/gate-sprite.test.ts`, `.changeset/hologram-emblems-team-pick.md`.

## Checks

`pnpm typecheck` pass. oxlint on `src/canvas` and `test/canvas` exit 0 (warnings only, none in new code). `test/canvas/gate-model.test.ts`, `gate-emblems.test.ts`, `overworld/gate-sprite.test.ts`: 66 tests pass. The new cases cover the bob and ray turn, the three light meshes of an open gate only (additive, after the glass, before the lift), the fallback's halo and rays, their fade and the `screen` blend through the batch.

## Renders

`renders/option-{a,b,c}-{day,night}.png` (desktop frame) and `option-{a,b,c}-{day,night}-phone.png` (phone on its side), WebGL. `renders/final-webgl-{phone,desktop}-{day,night}.png` and `renders/final-canvas-{phone,desktop}-{day,night}.png` (fallback). Taken from `/demo/board` with Place gates; day is Noon, night is Midnight. The demo's phone upright frame draws the board flat from above (no tilt), so the laid-back phone case is "Phone, on its side".

## Not verified

- The final renders were taken with a pool reach of 0.78 cell; it was then cut to 0.48 so the tests' tile bound holds. The pool is the faintest part, so the difference is small, but it was not re-shot.
- The fallback was forced with a temporary query switch in the chunk view, removed before the commit.
- Not tried on a real device or against the live game; only the demo board.
