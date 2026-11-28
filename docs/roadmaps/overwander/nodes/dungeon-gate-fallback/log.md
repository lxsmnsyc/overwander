# Log: dungeon-gate-fallback

- Read the brief, GOAL.md, the roadmap rules and the outcomes of dungeon-gate-model, dungeon-entrances and dungeon-board.
- chunk-view holds no chunk and no world, only board cells and `props.origin`. To build `gates` from `getEntranceStyle(chunk, cell)` inside chunk-view, it reads the shared world (`getWorld` at the board's layer) and each landmark cell's own chunk. A board laid past the world's edge (a dungeon floor, at -10,000,000) reads a clamped chunk, so a chunk whose coordinates do not match is skipped. Handed `gates` (the demo) still win.
- Fallback paths: with no scene, `batch` is either the layer's quad batch (WebGL2 without the scene) or null (no WebGL, the 2D canvas, whose backing store is one pixel while a batch draws). Each gate is painted into a picture of its own and then drawn onto the board whole: through the batch when there is one, onto the canvas otherwise. One picture per gate also lets a fading gate fade as a whole.
- The painter: `gateParts` put through the board's projection a point at a time, so yaw, perspective, terraces and the flat board come for free. Faces culled by screen winding, sorted back to front (dais, stairwell clipped to its hole, pool, then pillars, shortened lintels and the beam by depth, then the emblem). Lintels are drawn between the pillars' inner faces so no two boxes cross. Shade numbers and the light rule copied from gate-mesh.ts (it imports three, so it is not imported here).
- Stone: the BRICK and SLAB tiles, tinted per shade into small canvases, laid on each face as a pattern with an affine transform.
- First lint run: a shadowed `kept`, a negated `if/else` and two test assertions. Fixed; the max-depth warnings at 3309 and 4277 were there before.
- Screens through Playwright against `/demo/board` with `getContext('webgl*')` stubbed to null for the fallback, SwiftShader for the WebGL model. Canvas and WebGL match at yaw 0, yaw 45 and flat.

## Review round 1

- D1: `gates` built in board-view next to the landmarks and passed from board.tsx. `gatesOn`, its `getWorld` read and clamp guard are gone from chunk-view. New `test/overworld/board-view-gates.test.ts` registers a test kind before any chunk is read.
- D3: light, shade rule and stone colours moved into parts.ts; gate-mesh and gate-sprite import them, without aliases (sort-imports sorts by the local name).
- The night lift takes the veil fade; `gatesPulsing` reads the drawn gates; the scene gets only gates the stand pass reached.
- Stamps grow, never shrink, and repaint on a key change only. The first pulse test used a clock that landed on the same step (24 steps wrap every 2 s); it now steps by `SPRITE_TICK * 6`.
- Depth by `view.project(...).y`; parts passed through.
- Tests load the sprite module afresh for counts; no callback array methods.
- Night and veil shots taken. The WebGL board does not lift open medallions at night visibly; the fallback does. Flagged.

## Night decision

- The orchestrator ruled the WebGL board wrong at night. gate-mesh now adds a second emblem mesh for open gates at render order 4, after the glass layer (order 3) that holds the night's wash, with opacity `lift * alpha`. `board-scene.ts` carries `lift` through `SceneGate` (one field and one line, outside the original paths). chunk-view computes the lift as the canvas path does.
- The fade's render-order loop would have reset the lift mesh, so it skips it.
- Night shots retaken; the two boards match.
