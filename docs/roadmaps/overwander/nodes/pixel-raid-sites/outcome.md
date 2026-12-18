# Outcome: pixel-raid-sites

Built and left for look approval (`gate: true`). The status stays `todo` until the maintainer approves the kinds.

## Second pass: every raid site, at landmark size

After the first review the Alpha, Noble and Tera sites were moved off the sheet onto models too, and every model was drawn larger than its tile.

- New kinds in `RaidBeacon`, each with a lit form (somebody home) and a quiet one:
  - **Alpha** (`Alpha`, `AlphaQuiet`): trampled earth round a big boulder, loose rocks along the front, and two red eyes over the boulder that blink every few seconds.
  - **Noble** (`Noble`, `NobleQuiet`): a raised stone ring with a gold ring on it, a red shrine gate across the back, and two braziers in front whose flames run out of step with each other.
  - **Tera** (`Tera`, `TeraQuiet`): a cluster of crystal (a tall shard and five leaning ones, facets in alternating colours) on a bed of rock, with many-coloured glints flaring round it.
- `chunk-view` picks the lit or quiet form from the cell's aura (a fight waiting, or a Noble in residence) and no longer draws those three off the sheet or lays the red fight ring under them: the model's own light says it. The won ring still shows.
- Parts gained a `base` and a `lean` for stones, `facets` colours, boxes (`RaidBlock`) for the gate, and any number of lights, each at its own spot and phase.
- **Scale.** Each kind's parts are given for one tile and the model is drawn `scale` times larger: 1.6 for dens, 2 for Totem, Alpha and Noble, 1.8 for Tera. The lights and the pool grow with it, except the pillar's and the aura's height.
- The sheet pictures for Alpha, Noble and Tera stay in `landmarks.yaml` for anything that is not the board.

Renders: `max-scaled.png`, `totem-scaled.png`, `alpha-scaled.png`, `noble-scaled.png`, `tera-scaled.png`.

## Built

- `beacon.ts`, rewritten. `RaidBeacon` stays.
  - `getRaidSiteParts(beacon)` gives what each kind is made of, in cells, on its own tile: rocks or stones (prisms narrowing to a flat or pointed top), discs on the ground, the trial ring, the standing light (`pillar` or `aura`) and the light on the ground.
    - Den: 11 rim rocks round a dark hole, lit from below in the kind's colours. The pillar is 24 cells tall, 0.9 wide (1.2 times that for a Gigantamax).
    - Spent: the rocks and the dark hole, no light.
    - Totem: an eight-sided floor slab with a gold ring, four pointed standing stones, and an aura 3.4 cells tall.
  - `paintRaidLight` paints the pillar (halo, body, core, a band climbing it, motes) or the aura (five tongues of flame, a heart, motes) one texel per sprite pixel, with hard edges and only step alphas (`stepAlpha`, dithered). `paintRaidPool` paints the light on the ground the same way.
  - `getRaidTime` and `getRaidPulse` step on the sprite clock (`stepEffectTime`, 12 steps a second).
  - `getRaidLightSize` gives the light `cos(lean)` fewer rows than its height, so its texels are square on the laid-back board.
- `three/raid-site-mesh.ts` (new), built the way `gate-mesh.ts` is:
  - one model per kind, shared;
  - flat shaded by the gate's light from the viewer's left shoulder (`getGateLight`, `getGateShade`);
  - each site stands in the light at its cell.
  - The standing light is a quad turned round the upright to face the camera, its texture repainted only when the step or its size changes. It is hidden flat on, as the gate's beam is.
  - The light and the pool are drawn after the night's wash (render order 3.5), so a site carries its own light at night. This replaces the old second stamp at `BEACON_NIGHT_LIFT`.
- `board-scene.ts`: `SceneRaidSite` and `BoardScene.raidSites(sites, clock)`, beside `gates`. Nothing is built until the first site.
- `chunk-view/index.ts`: `stampBeacon` and the night re-stamp are gone. The stand pass collects the raid cells it reaches, and they go to `show.raidSites` after the gates. A site keeps the board drawing, as before.

## Deviations

- No canvas fallback. The board is WebGL only: with no scene, `drawFrame` draws one flat colour and returns, so a 2D painting of the sites would never be seen. The old gradient painting is removed, not cut to the look.
- `paintRaidBeacon` and `beaconCorners` are removed, not kept. Nothing outside `chunk-view` used them (the brief named `board-view.ts` and `BoardDemo.tsx`, which no longer do). `drawRaidBeacon` did not exist.
- Light blending: normal, not additive. Additive turned the red pillar white over bright grass.
- Footprint: the old picture spanned 4.4 cells with a den about 1.5 cells across. The models keep to one tile, as the brief's title asks, so a den reads smaller than before. The pillar's height is kept (it runs off the top of the screen as before).

## Measured

`/demo/board`, desktop screen (960 by 560, laid back), Max Raid, two pillars on screen, 300 frame deltas:

| | median | p95 |
| --- | --- | --- |
| before (main) | 16.70 | 17.90 |
| after | 16.70 | 18.50 |

Both are over 16.7 ms at p95. On this machine the same page sits at 17.2 to 18.3 ms p95 with no raid site at all (see `pixel-sky` and `pixel-board-lights`), so the 0.6 ms gap is within run-to-run spread. The light repaints at most 12 times a second: 19 by 252 texels for a pillar.

Renders:
- `max-day-before.jpg` and `max-day-after.jpg`: the same view, main against this branch.
- `max-night-after.jpg`: midnight; the pillars keep their light.
- `max-close.png`: the den and pillar up close.
- `totem-close.png`: the trial site.
- `max-flat-close.png`: the flat board (rocks, lit hole and dithered pool; no pillar).

## Checks

- `pnpm exec vitest run test/canvas/overworld/raid-sites-art.test.ts`: 45 pass after the second pass (13 in the first). The test checks:
  - every kind builds its parts on its own cell;
  - lights stand only over lit kinds;
  - every light and the pool hold only step alphas;
  - texels are square laid back;
  - the light holds still within a step and moves across one.
- `pnpm exec vitest run test/canvas`: 498 pass after the second pass.
- `pnpm typecheck` passes; `oxlint` on the touched files is clean (the `max-depth` warnings in `chunk-view` were there before).

## For review

- The maintainer approves each of the four kinds on `/demo/board`: by day and at night, laid back and flat, at several camera angles. Gigantamax and Spent were not looked at in the browser, only in the tests.
- Open question: whether a den should stay one tile or grow toward the old 1.5-cell rim. The size is `HOLE`, `RIM` and the rock sizes at the top of `beacon.ts`.
