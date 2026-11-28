# Log: dungeon-gate-model

- Read GOAL, the brief, the mockup (png and html) and the gate bullet in `docs/strategy/dungeons.md`. No direct dependencies, so no outcomes to read.
- Read how `board-scene.ts` builds the country (one mesh, vertex colours carry the light from `light(at)`) and how chunk-view feeds it (`look`, `light`, `depthAt` with spots from `shifted(cell)`, heights `level * STEP`).
- Proportions: the mockup's projection squashes ground depth to 0.55 and keeps heights at 1; the board lays the ground back to 0.87 and draws heights at 0.5 (`rise` at 60 degrees). Read the mockup as 36 units a cell across and 18 up, which puts the pillars at 1.5 cells tall, the brief's figure.
- Stone: `art/root/image.png` is not served. Cut two seamless tiles out of it (brick at 1584,465, slab at 1496,562) and kept them as pixel rows in `src/canvas/gate/stone.ts`, built into `DataTexture`s, so nothing loads at start-up.
- Emblem: a camera-facing quad, tilted back by the board's lean (`-lean` about x, then `yaw`), so it shows at full size on screen in both board modes. Flat on it lies face up.
- First light was fixed in the world from the north west, as the mockup's comment says. At yaw 0 that left both faces the camera sees in shadow. Switched to a light from the viewer's left shoulder that turns with the camera, like the board's sun, which is screen-space. Faces are reshaded when the yaw changes.
- The demo first placed gates where the player stood, on cliff faces and trees. It now walks to the nearest spot where all nine cells and their rings are flat dry ground, and hides scenery and spawns on gate cells.
- Screens: emblem grown from 0.56 to 0.7 cells, beam alpha raised, beam colour taken nearer the trim, stone tinted warm (`#ece4d4`) to match the mockup's stone.
- Checks: gate-model test 23 passed, typecheck clean, oxlint exit 0.

## Review round 1

- Emblem grown from 0.7 to 1.3 cells and raised to 3.33, medallion repainted at 44 pixels with a 26 pixel art square, padlock drawn at 2 pixels a pixel. At the default zoom the padlocks and squares now read; the default-zoom shot is the board unscaled.
- Stairwell: floor raised to 0.167, walls lightened to `#4a4438`, steps shaded 0.96 down to 0.6 and widened. The steps now show as steps rather than a dark wedge.
- Header comment in `gate-mesh.ts` corrected to the light that turns with the camera; the rule is in the outcome for the fallback.
- Veil: gate cells join chunk-view's depth-ordered stand pass, and `veil` takes any `DrawnBox`. A gate in front of the player fades as trees do. The emblem's alpha test is lowered with the fade, or it would cut out entirely.
- The beam's redraw is driven from the tick loop when the pulse step changes, instead of `animating` every frame.
- Nits: test loops over `getGateStyles()`; the keep-first test registers a kind's style in a fresh registry before the demo runs; `getRingPoint` and `withoutGates` are function declarations; `hasGateStyle` has a doc comment; `Shape` drops positions and uvs after build.
- Tests paused by the maintainer: typecheck and oxlint only.

## Review round 2

- The faded gate hid the player: blended but still writing depth, drawn before the sprite layer. A fading material now writes no depth and the gate's meshes draw at render order 2, after the sprites; both come back when solid. Retook `fades-over-player.png`: the player shows through.
- The fade box no longer measures the cell's west to east edge, which shrank at yaw 90 and 270. It is `GATE_SPAN` cells at the cell's own scale.
- The ground shadow fades with the rest.
- Outcome notes for dungeon-entrances: the emblem's overhang and keeping the cells north of a gate clear.
