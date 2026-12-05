# Outcome: board-webgl-only

## Built

- The chunk view draws only through the scene (`chunk-view/index.ts`). Until the scene is built, `drawFrame` lays one flat colour on the pointer canvas as a CSS background (the cave's backdrop, or the hour's sky from `readSkyFill` in `daylight.ts`) and returns. After that, `batch` is the scene's own marks painter and is never null.
- Removed with the fallback: the `layer` canvas and its `QuadBatch`, the 2D context on the pointer canvas, the per-cell ground composer (`paintGround`, `layTile`, `paintFaces`, `paintSolids`, the road wash), every `batch == null` and `show == null` branch, and the 2D sprite, shadow, aura, beacon, phenomenon, sparkle, herald, ring, compass and loading-word draws.
- Deleted `gate-sprite.ts` and its test. The scene's `gate-mesh.ts` is the only gate renderer. `gate-emblems.test.ts` keeps its scene case.
- `tile-quad.ts` now holds only `findCornerDiagonal`, its one function the scene reads, as the file's default export.
- Removed 2D painters that only the fallback called: `paintSkybox` and `paintAmbient` (`daylight.ts`), `paintCavern` and `batchCavern` (`sky/index.ts`), `lightCavern` and `CavernLight` (`sky/lamp.ts`), `drawRaidBeacon` (`beacon.ts`) and `drawCellAura` (`scenery.ts`).
- No WebGL: `createBoardScene` throws, the chunk view calls `onUnsupported`, and `ChunkCanvas` shows `board_no_webgl` (en, ja, es) over the flat sky. See `renders/wo-nogl.png`.

## Kept, and why

- `terrain-cell.ts` stays whole: the scene composes its page and wall faces from it (`terrainCell`, `composeFace`, `stackFace`, `isFaceShown`, `UPRIGHT_SIDES`).
- `board-floor.ts` stays: it reads a dungeon floor into the board's terms for both the scene and the overlay. It was never a fallback.
- The dungeon overlay (`src/canvas/dungeon/index.ts`, `draw.ts`, painters) is a 2D canvas drawn over the scene for puzzle tiles, effects and the foe callout. It draws with the scene, so it is not a fallback. Moving it into the scene would be its own node.
- The flat board (`boardView().mode === '2d'`) is a camera mode of the scene and is unchanged.

## Open question, answered

- Battle: the battle field is a 2D canvas renderer with no WebGL path, so it has no fallback to remove.
- Weather and sky: the board draws weather only through `batchSky` and `batchWash` now. The 2D sky painters (`paintSky` and its sub-painters) are still used by the weather demo's WebGL switch and by `test/canvas/sky.test.ts`. Their removal is node `sky-webgl-only`.

## Checks

- `pnpm typecheck` passes. oxlint on the touched files exits 0. Two `max-depth` warnings in the chunk view were there before.
- `pnpm exec vitest run test/canvas`: 418 pass, 1 fails. `species-sprite-animation.test.ts` "gives every animation anchors and pictures" times out at 60 s, and it times out on main without this change too.
- Shots, dev server with the game UI: `renders/wo-overworld.png` (overworld, scene), `renders/wo-hideout.png` (Hideout floor 1), `renders/wo-nogl.png` (WebGL refused).
