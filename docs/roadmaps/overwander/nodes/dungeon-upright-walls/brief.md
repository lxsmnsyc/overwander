---
id: dungeon-upright-walls
title: Built dungeons stand their walls upright, with square corners
status: done
priority: must
type: feature
outline: false
milestone: later
size: L
spike: false
gate: false
added: 2026-12-03
risk: medium
verify: pnpm exec vitest run test/canvas
owns:
  - src/canvas/three/board-scene.ts src/canvas/overworld/tile-quad.ts src/canvas/overworld/terrain-cell.ts src/canvas/overworld/chunk-view/ src/canvas/dungeon/skins/ src/canvas/dungeon/board-floor.ts src/canvas/dungeon/painters/stairs.ts src/overworld/board/ground.ts
shared: []
provides: []
depends_on: []
---

# Built dungeons stand their walls upright, with square corners

## Goal

The built dungeon looks draw their walls as upright blocks that meet at 90 degree corners, like the buildings of the Gen 5 games, in place of the sloped rock the overworld's cliffs use. The natural looks keep the slope.

## Context

- Source: the maintainer, 2026-12-03, on the corner cells: "maybe perhaps instead of a 'slant', you can make a 90 degree wall orientation for modern dungeons instead of the natural wall formation in the overworld?"
- Today a wall cell is one tile tilted from the wall's top down to the floor beside it (`terrain-cell.ts`, the corner heights in `board-scene.ts`, two triangles in `tile-quad.ts` for the 2D fallback). Two such slopes meeting at an inside corner always leave a diagonal fold in the corner cell. That fold is the slant, so square corners need upright faces, not new corner art.
- `3e66781ae` and `9b73be0e4` mitred the corner cells, inside and out, so each half is turned like its wall, and `822ea83d7` split those cells through their odd corner so both halves slope. That stays for the natural looks.
- `dungeon-stair-look` already draws upright geometry beside the tiles (`BoardSolid` in `ground.ts`, a mesh in the WebGL scene, projected faces in the 2D fallback). The faces here use the same path.
- Memory: think in 3D. The board is a 3D scene, and a wall needs real height.

## Design (decided)

- **Which looks:** built ones are `base` (Hideout), `facility` (Frontier), `tower` (Endless Stair) and the League halls (`hall-*`). Natural ones are `lair`, `summit`, `trail` and the Victory Road caves, which keep the slope. `SkinSpec` gains `upright: boolean`, so the choice is part of the look.
- **Wall cell:** on an upright look, a wall cell is flat at the wall's height, with its top art over the whole cell. No corner of it sinks to the floor.
- **Faces:** each edge between a wall cell and lower ground gets a vertical quad from the wall top down to the floor, painted with the look's face art, unturned (an upright face's up is up). Faces toward the camera are seen square on, side faces at an angle, and faces turned away are hidden behind the wall top.
- **Corners:** two faces meet on a vertical edge at 90 degrees, inside and outside alike. No diagonal and no mitre.
- **Floor:** floor cells keep their full cell, so rooms keep their size and the walk layer does not change.
- **Stairs:** the wall stair's recess and flight (`painters/stairs.ts`) stand in the upright face rather than in a slope, with cheeks in the face art.
- **Flat board (phone):** it does not change. It already draws walls from above.
- **Both renderers:** the WebGL scene and the 2D fallback draw the same faces.

## Acceptance

- [x] On every built look, walls stand upright and meet at square corners, inside and outside, in the WebGL scene. The 2D fallback half moved to `board-webgl-only`, which removes that renderer (maintainer, 2026-12-04).
- [x] Natural looks and the overworld render exactly as before.
- [x] Stairs, doors, sprites standing by a wall, and the camera's tilt and turns all read right against an upright face.
- [x] Before and after shots in the real game with its UI (`pnpm dungeon:open`) at 1440x900, inside and outside corners for each built kind plus one natural kind, WebGL and 2D, zoomed in and in context. Every shot is viewed.
- [x] Tests: an upright look keeps a wall cell's corners at the wall's height and lays a face on each low edge, and a natural look is unchanged.
- [x] No floor digest changes.
