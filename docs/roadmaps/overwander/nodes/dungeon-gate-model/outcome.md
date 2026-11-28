# Outcome: dungeon-gate-model

## Built

- `src/canvas/gate/registry.ts`:
  - `const enum GateStyle { LeagueGate = 0, HallOfFame = 1, LegendaryLair = 2 }`, append-only.
  - `const enum GateState { Open = 0, Cleared = 1, Locked = 2 }`.
  - `interface GateLook { trim: string; caps: GateCap; emblem: GateEmblem }`.
  - `interface GateCap { sides; turn; rings: [height, radius][]; colour }`: a cap is a solid of revolution in cells, from the pillar top up. A radius of 0 is a point.
  - `type GateEmblem = (target: CanvasRenderingContext2D, size: number, trim: string) => void`: paints the art into a `size` pixel square at the top left. It must draw at once.
  - `registerGateStyle(style, look)` (throws when registered twice), `getGateStyle(style)` (throws when missing), `hasGateStyle(style)`, `getGateStyles()` (registration order).
  - Cap presets: `createPointCap(colour)`, `createOrbCap(colour)`, `createCrystalCap(colour)`.
  - `interface BoardGate { style; state }`: what the board is handed per cell.
- `src/canvas/gate/parts.ts`: `gateParts(style, state): GateParts`, pure. Units are cells, origin is the middle of the cell on the ground, `x` east, `z` south, `y` up. The parts:
  - `trim: string`
  - `dais: [lower, upper]` (`GateBox`: `x0 x1 y0 y1 z0 z1`). Lower: half 0.472, top 0.222. Upper: half 0.389, top 0.5.
  - `bands: GateBand[]` (`{ box, rim }`): trim drawn as sides only, plus a rim `rim` wide round the top when `rim > 0`. The first is the upper step's band (top two fifths), then one per lintel (top half). Each stands 0.005 proud.
  - `stairwell: GateWell`: `{ x0 x1 z0 z1, top: 0.5, bottom: 0.167, steps: GateBox[4] }`, a hole cut through both dais tops. Steps go down from the south edge to the north.
  - `pillars: GateBox[4]` at the corners (centres at ±0.306, half 0.056), from 0.5 to 2.076, north west first, clockwise.
  - `lintel: GateBox[4]` from 1.833 to 2.056.
  - `caps: GatePlacedCap[4]` (`{ x, y, z, cap, colour }`), same order as `pillars`. The base sits on the pillar top. `colour` is `#9a9a9a` when cleared.
  - `emblem: GateEmblemPart`: `{ x, y: 3.333, z, size: 1.3, art: 'style' | 'padlock', grey, back, rim, glow }`. `size` is on-screen width in cells. It is wider than the tile so the symbol reads at the default zoom, and hangs clear above the lintels. `glow` is null unless open.
  - `beam: GateBeam | null`: `{ top, bottom, topWidth, bottomWidth, pool, colour }`, only when open.
  - `shadow: 0.6`: the ground patch half width.
- `GATE_REACH` in `parts.ts`: how high a gate reaches as drawn laid back, as a height in cells (the emblem's middle plus its width), for a box round the drawn gate.
- `getBeamPulse(clock)` in `parts.ts`: 0.7 to 1, one step every second `SPRITE_TICK`, 24 steps a breath.
- `mixColour(from, to, share)` in `parts.ts` for `#rrggbb`.
- `src/canvas/gate/emblem.ts`: `MEDALLION_PIXELS` (44), `paintMedallion(target, part, art, trim)` (glow ring, cream rim, disc, the art in a 26 pixel square, all grey when `part.grey`), `paintPlainEmblem` (the placeholder: a lighter square of the trim), `paintPadlock` (drawn at as many whole pixels as the square allows, 2 in 26).
- `src/canvas/gate/stone.ts`: `BRICK` and `SLAB` tiles cut from `art/root/image.png`, `readStoneTile(tile)` to RGBA bytes.
- `src/canvas/gate/demo-styles.ts`: `registerDemoGateStyles()`, the three mockup styles for `/demo/board`. It skips any style already registered. The game never calls it.
- `src/canvas/three/gate-mesh.ts`: `createGateMeshes(scene)` returns `{ place(gates, view, clock): boolean, dispose() }`. One model per style and state, shared. Each placed gate has its own materials, tinted by the light at its cell. Brick sides and slab tops on textures; trim, caps and the stairwell in vertex colours. Flat shaded by a light from the viewer's left shoulder that turns with the camera. The emblem turns to face the camera, the beam turns about the upright and is hidden flat on. Open emblems ignore the night; the rest stand in it. Each `ScenePlacedGate` carries an `alpha`; below 1 the stone, emblem, beam and pool fade.
- `board-scene.ts`: `SceneGate { spot: SceneSpot; style; state; alpha }` and `BoardScene.gates(gates, clock): boolean`. Call it after `look` and `light`, with spots written as `depthAt` reads them. It builds nothing until the first gate. It answers true while a beam pulses; the caller redraws when `getBeamPulse(clock)` steps, not every frame.
- `chunk-view`: an optional prop `gates?: Map<number, BoardGate>` by board cell, passed to the scene each frame at the cell's height.
  - Gate cells join the depth-ordered stand pass. A gate drawn after the player that covers `VEIL_SHARE` of them fades to `VEIL_ALPHA` through the same `veil` easing as trees (`Standing.Gate`). Its box is `GATE_SPAN` cells wide at the cell's own scale, whatever the yaw, from its foot to `GATE_REACH`.
  - While it fades, every gate material (stone, emblem, beam, pool and shadow) is blended at the fade, writes no depth, and the gate's meshes draw at render order 2, after the sprites at 1, so the player shows through at about 65%. Solid again, depth writing and order 0 come back.
  - The frame is marked dirty when the beam's pulse step changes, from the tick loop, not every frame.
- `/demo/board`: a "Place gates" button. It walks to the nearest flat spot and places every registered style (rows, going north) in each state (columns: open, cleared, locked).
- Test: `test/canvas/gate-model.test.ts`, 23 cases.

## How a kind registers

From the kind's own module, once, before its gate is drawn:

```ts
import { GateStyle, createPointCap, registerGateStyle } from '../canvas/gate/registry';

registerGateStyle(GateStyle.LeagueGate, {
  trim: '#c79a2c',
  caps: createPointCap('#e0b03a'),
  emblem: paintLeagueEmblem, // (target, size, trim) => void
});
```

A new kind appends to `GateStyle`. A new cap shape is a new ring list in a `GateCap`, not new drawing code. To put a gate on the board, pass `gates` to `ChunkCanvas` (a `Map` from board index to `{ style, state }`). Placement belongs to dungeon-entrances.

## Deviations

- `gateParts` takes `(style, state)`, not `(state)`. The grey caps and the trim need the style.
- The light is screen-space, not fixed in the world as the mockup's script has it. A world light left both faces the default camera sees in shadow. The board's sun is screen-space too.
- The emblem is drawn as a medallion (disc, rim, glow ring) round the art, as in the mockup. The placeholder art is a plain lighter square, as the brief asks.

## Stubs left

- `paintPlainEmblem` until dungeon-gate-emblems lands real art.
- `registerDemoGateStyles` stands in for the three kinds' own registrations. Once a kind registers its own, the demo keeps it.

## For dungeon-gate-fallback

- Draw from `gateParts` only. Boxes are axis-aligned in cells. The stairwell is a hole through both dais tops: draw the tops round it, then the dark walls, floor and the steps.
- Paint the emblem with `paintMedallion` into a `MEDALLION_PIXELS` canvas, then draw it at `emblem.size` cells, full size on screen, at `emblem.y` above the cell.
- The light rule: the light comes from the viewer's left shoulder and turns with the camera, never fixed in the world. Toward the light, across the ground, is 0.6 of screen left plus 0.8 toward the camera. A side faces it when the dot of its normal with that is above 0.3, away below -0.3, across between. So of the two sides a gate turns to the camera, the left is lit and the right is not, at every angle.
- Shades: top 1, the side toward the light 1, across 0.76, away 0.6, on the warm stone `#ece4d4`. The stairwell walls and floor are `#4a4438`. The steps darken 0.96, 0.84, 0.72, 0.6 going down.
- Pulse the beam with `getBeamPulse(clock)`.

## For dungeon-gate-emblems

- An emblem is a `GateEmblem` painter. It gets a 26 pixel square inside the 44 pixel medallion, and the trim colour. Load any image before the style registers: the mesh paints each medallion once per style and state and caches it.
- The padlock and the grey of a cleared gate are drawn by the medallion, not by the emblem.

## For dungeon-entrances

- The emblem is 1.3 cells wide, so it reaches 0.15 cells into the cells either side, and it hangs over the cells north of the gate, about 3.3 to 4 cells up as drawn. It covers trees, NPCs and spawns standing there, and only the player gets the fade. Keep the cells north of a gate clear when placing entrances.

## Gotchas

- `gateParts` throws for an unregistered style. Register before drawing.
- A gate's light is read from the scene's last `light(at)` call, at the cell's middle. Call `gates` after `light` each frame.
- Flat on, the emblem lies face up and covers the whole gate, so the flat board shows the medallion only. The beam is hidden and the pool stays.
- The test lets the emblem reach 0.66 from the middle, past the tile, by the maintainer's call in review round 1.

## Verification

- `pnpm exec vitest run test/canvas/gate-model.test.ts`: 23 passed.
- `pnpm typecheck`: clean.
- `rtk proxy pnpm exec oxlint src test`: exit 0.
- Screens (all nine gates in each, rows League gate, Hall of Fame, legendary lair from south to north, columns open, cleared, locked): `shots/default-zoom-yaw45.png` (the whole board at the default zoom, unscaled), `shots/laid-back-day-yaw0.png`, `shots/laid-back-day-yaw135.png`, `shots/laid-back-day-yaw270.png`, `shots/laid-back-night-yaw45.png`, `shots/flat-day.png`, `shots/flat-night.png`, `shots/close-up-yaw45.png`, `shots/fades-over-player.png` (the player behind the middle gate, which fades).
- Review round 1: tests paused by the maintainer, so the test changes were typechecked and linted, not run.
