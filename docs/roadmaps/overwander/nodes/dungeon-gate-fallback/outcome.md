# Outcome: dungeon-gate-fallback

## Built

- `src/canvas/overworld/gate-sprite.ts`:
  - `paintGate(target, gate, view)`: paints one gate from `gateParts`, back to front, through `view.project(x, z, y)` (cells from the cell's middle, as the parts are written). `GateView` is `{ project, cell, yaw, flat, clock }`.
    - Shadow (0.28 solid to 0.75 of its reach, half past it), dais with brick sides and slab tops cut round the stairwell, the upper step's trim band and rim, the stairwell clipped to its hole (dark walls, floor, four steps darkening 0.96 to 0.6), the beam's pool, then pillars with caps, lintels with their bands and the beam sorted by depth, then the medallion.
    - Light from the viewer's left shoulder, turning with the camera, with the scene's numbers: top 1, lit 1, across 0.76, away 0.6 on `#ece4d4`.
    - The beam is a camera-facing trapezoid, `lighter`-composited, pulsed by `getBeamPulse(clock)`. Flat on there is no beam; the pool stays and the medallion lies over the gate.
    - Cleared caps and medallion are grey and there is no beam or pool; a locked gate's medallion holds the padlock (both come from `gateParts` and `paintMedallion`).
  - Boxes are drawn back to front by how far down the screen their foot falls (`view.project(...).y`).
  - `measureGate` and `getEmblemRect`. `paintGate`, `measureGate` and `getEmblemRect` take the parts, so `gateParts` is read once per gate per frame.
  - `createGateStamps()`: `stamp(context, batch, index, gate, view, alpha, ratio)` paints the gate into its own picture at the device ratio and draws it at the gate's fade, through the layer's quad batch when there is one, onto the 2D canvas otherwise. The picture grows to fit and never shrinks. It is painted again only when its key changes: style, state, yaw, flat, cell size, ratio, the sub-pixel offset and box size (in quarter pixels), and the beam's pulse step for an open gate, so a cleared or locked gate is not repainted while the board is still. It answers a `StampedGate` with the cell, the medallion, its rect and the fade. `forget(kept)` drops pictures of gates gone.
- `src/game/overworld/board-view.ts`: `BoardView.gates`, built where each chunk's landmarks are carried: every landmark cell whose dungeon registered a gate style (`getEntranceStyle(chunk, cell)`, and `hasGateStyle`) becomes `{ style, state: Open }` at its board cell. `src/components/overworld/overworld-tab/board.tsx` passes it as chunk-view's `gates`.
- `src/canvas/three/gate-mesh.ts`: an open gate's emblem is drawn again in front of the night's wash (`EMBLEM_LIFT`, render order 4) at `ScenePlacedGate.lift` times the gate's fade; cleared and locked emblems stay in the night. `src/canvas/three/board-scene.ts`: `SceneGate.lift`, passed through. chunk-view hands every gate `min(1, night depth * BEACON_NIGHT_LIFT)`, 0 underground, the same lift the canvas board uses.
- `src/canvas/gate/parts.ts`: the light and shading moved here from gate-mesh.ts, so both renderers read one copy: `getGateLight(yaw)`, `getGateShade(normal, towardX, towardZ)`, `GATE_SHADE_TOP`, `GATE_STONE`, `GATE_WELL_DARK`, `GATE_WELL_FLOOR_DARKEN`, `GATE_STEP_SHADES`. `src/canvas/three/gate-mesh.ts` imports them; its look is unchanged (gate-model test 23 of 23).
- Shared `src/canvas/overworld/chunk-view/index.ts`:
  - reads `props.gates` (none when not handed any) for the stand order, the veil and the scene, and passes the cell's style to `landmarkPicture` as its fourth argument, so a gate cell has no landmark sprite.
  - The scene is handed only the gates the stand pass reached, as for everything else standing.
  - With no scene, the gate is stamped in the stand pass right after the cell's landmark, at its veil fade.
  - `gatesPulsing` comes from the gates actually drawn: the stamped ones, or the ones handed to the scene.
  - An open gate's medallion is drawn again over the night (`BEACON_NIGHT_LIFT`), times the gate's veil fade.
- `test/canvas/overworld/gate-sprite.test.ts`, 48 cases through a recording context. The medallion counts load the module afresh (`vi.resetModules`), so they do not depend on test order or the cache.
  - Every registered style and state paints at yaw 0, 45, 180 and flat.
  - Cleared: grey caps, no beam or added light, one greyed medallion per style. Open: no grey fill, a beam and pool laid back, the pool only when flat, no greyed or locked medallion. Locked: one padlock medallion per style.
  - Every fill but the shadow stays inside the tile's column up to the caps' top, the shadow inside `parts.shadow`, the emblem `GATE_SPAN` wide and inside `GATE_REACH`. `measureGate` bounds every fill.
  - Stamps: drawn at the given fade; a locked gate paints once across clock changes; an open one repaints on a new pulse step only; the picture grows and never shrinks; `forget` drops a picture and a returning gate gets a new one.
- `test/overworld/board-view-gates.test.ts`, 2 cases: with a test kind placing gates in the League gate's style, a placed `DungeonGate` lands in `view.gates` as open with that style, `landmarkPicture` given that style answers null for every gate cell, and a landmark without a styled dungeon is not a gate.

## Deviations

- The brief put the `gates` map in chunk-view. It is built in board-view instead, which holds each chunk (orchestrator's decision in review round 1), and handed to chunk-view as its `gates` prop.
- Every gate the board builds is `GateState.Open`. Nothing on the board knows a run's cleared or locked state yet.
- The shadow reaches 0.6 cells, past the tile, as the model's does. The test bounds it by `parts.shadow` rather than the tile.
- Faces are flat colour times the tinted stone tile, without the scene's per-cell light. The 2D board's night and cave dark are laid over the whole picture afterwards, as for every sprite.

## Stubs left

- Cleared and locked states on the game board wait for whoever tracks a run's window per entrance.

## Gotchas

- `getEntranceStyle` closes dungeon registration as any chunk read does; board-view already reads every chunk first, so nothing new closes it.
- An open gate on a board with no scene is repainted on every step of its beam, 12 times a second, as the scene redraws for it.
- An open emblem is lifted over the night on both boards. In the scene the lift is a second emblem mesh at render order 4, after the glass (order 3) where the night's wash is drawn; it is skipped by the fade's render-order switch.

## Verification

- `pnpm exec vitest run test/canvas/overworld/gate-sprite.test.ts`: 48 passed.
- `test/overworld/board-view-gates.test.ts` 2 passed, `test/canvas/gate-model.test.ts` 24 passed (one new case: the open emblem lifted at lift times fade, cleared and locked not lifted, hidden by day), `test/overworld/board-view.test.ts` 11 passed.
- check-touched (see the final run in the report): typecheck 0, oxlint 0.
- Screens from `/demo/board`, "Place gates" (rows League gate, Hall of Fame, legendary lair from south to north; columns open, cleared, locked), the fallback forced by stubbing `getContext('webgl*')` to null:
  - `shots/yaw0-canvas.png` and `shots/yaw0-gl.png`: Desktop frame, laid back, yaw 0, canvas fallback then WebGL.
  - `shots/yaw45-canvas.png` and `shots/yaw45-gl.png`: wide phone frame, laid back, turned about 45 degrees (retaken after review round 1).
  - `shots/night-canvas.png` and `shots/night-gl.png`: wide phone frame at 10pm, open emblems lifted over the night on both (retaken after the night decision).
  - `shots/veil-canvas.png` and `shots/veil-gl.png`: the player behind the open League gate, which fades over them on both boards.
  - `shots/flat-canvas.png` and `shots/flat-gl.png`: upright phone frame, flat.
  - The two boards match at each angle, in the veil and at night.

## Size

- Estimated M, actual M: about 900 lines in gate-sprite.ts (with comments), 90 in chunk-view, 15 in board-view, 70 moved into parts.ts, 520 test lines.
- Risk: medium. board-view and chunk-view run for every player; with no kind registering a gate style, board-view's gates map stays empty and nothing else changes. Reverts alone, no stored data.
