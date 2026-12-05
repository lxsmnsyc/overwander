# Outcome: dungeon-upright-walls

## Built

- `SkinSpec.upright`: true for `base` (Hideout), `facility` (Frontier), `tower` (Endless Stair) and both `hall` looks (League). False for `lair`, `summit` and `trail`, which keep the slope.
- A new `top` terrain role: the rim of rock without its face, laid whole over an upright wall cell (`terrain-cell.ts` `layersAt`, `skins/index.ts`).
- An upright wall cell keeps all four corners at its own height, in the WebGL scene and the 2D fallback.
- Faces: each edge from an upright cell down to lower ground gets a vertical quad from the top to the floor, unturned, in the look's face art. WebGL draws them as one mesh (`board-scene.ts` `placeFaces`, tinted by `lightAt`). The 2D fallback projects them and draws them before the ground (`chunk-view` `paintFaces`). `UPRIGHT_SIDES` is shared by both. Two faces meet on a vertical edge, so corners are square inside and out, with no mitre.
- Stairs: a wall stair on an upright look is carried by the south face (`faceMark`, `composeFace` cuts the window). `buildStairFaces` stands the cheeks and back wall the full height (`upright`).
- Near walls: a wall that would hide the ground behind it from the camera is cut down to a rim (`readWallLevel`, `CUT_RIM`), as in the mainline buildings. The cut follows the camera's quarter turn. Without it, a player standing on the south row of the League hall was hidden behind the wall.
- No face drops into rock that draws nothing (`isFaceShown`), which removed long faces running off into the dark below a room.

## Follow-up: taller walls, doorway stairs, back faces culled

- An upright wall stands one level over its own (`UPRIGHT_EXTRA`): four cell widths, which the camera's tilt shows as about two tiles. Its face art is one tile stretched over the whole height. The walk layer does not change.
- A stair in an upright wall stands behind a doorway the face's whole width, under a one-pixel lintel (`doorway`, `buildDoorwayFlight`). Its treads keep a stair's pitch (0.3 cell deep, 0.22 high), not a ladder's, and run back through up to three cells of rock. The rock behind a doorway draws its top (`covered`), so the flight is roofed rather than floating in the dark. The flight stays inside its wall: both ways darken as they go back, and each tread has a lit front edge. From the default camera the way up still reads mostly as bands, since the camera looks down more steeply than the flight climbs.
- A face turned away from the camera is culled: `FrontSide` with outward winding in WebGL, and a winding test on screen in the 2D fallback.
- Gap: when the camera is turned so a stair's wall is the near one, the wall is cut to a rim but the flight still stands under it.
- Renders: `renders/tall-*.png`, `renders/doorway-stair-*.png`.

## Follow-up: the Summit under the open sky

- The Summit drew rock walls round each room with its sky showing where the rock beyond should be, so it read as a cave under a sky. It now stands outdoors (`SkinSpec.outdoors`, true for the Summit alone): all its rock draws its snowy top, and the rim by the floor keeps its slope.
- The player stepping down a flight had their feet hidden by the tread they were crossing: their depth was read at the end of the step, below them. It is now read at the height they are drawn at (`chunk-view`, `standingOn`).

## Tests

- `pnpm exec vitest run test/canvas`: 451 passed. New cases cover the top-only upright cell, the doorway flight's pitch and cut, which skins are upright, the near-wall cut at two turns, and `isFaceShown`.
- Floor digests and board tests: unchanged (no walk-layer change).
- `pnpm typecheck` clean; oxlint on touched files exits 0, with only the pre-existing `max-depth` warnings.

## Renders

In `renders/`, at 1440x900 in the game with its UI (`pnpm dungeon:open`). Each shot was viewed.

- `before-hideout.png`: the sloped wall, before.
- `after-hideout.png`, `after-hideout-stair.png`: upright walls, square inside and outside corners, and the stair window in the face.
- `after-frontier.png`, `after-frontier-2d.png`: Frontier in WebGL and 2D. The near wall is a rim.
- `after-stair.png`, `after-stair-2d.png`: Endless Stair.
- `after-league.png`, `after-league-2d.png`: the League hall, with the player visible on the south row.
- `lair-natural.png`: a natural look, still sloped.

## For the maintainer

- The overworld is untouched. Its outer corners keep the mitred slope; you said that is fine for now.
- Side faces at the default yaw are nearly edge-on, so they read as thin lines until the camera turns.
- The near-wall cut is a choice made here, not in the brief. Say if you would rather keep the full wall and fade it instead.

## Follow-up: one wall model, and the Summit's peak

- Natural cliffs (the overworld, and the Lair, Summit and Trail looks) keep their slope. On the laid-back board the slope is drawn from the ring's rock rows alone (`Terrain.wall`), and the plateau's lip is laid on the flat top above it, along the edge they share (`Terrain.lip`). Built looks stay upright.
- The Summit's last floor stands on a mountain stood up as the world's ground is: a height field highest at the legend's hall, roughened by simplex noise, cut into levels and settled by the same 2x2 rule (`settleLevel`, shared with `levelAt`) so no terrace is one cell wide (`canvas/dungeon/peak.ts`). Lower down, the rock beside the flight keeps its level over the steps.
- The peak's slopes each fall one level onto a flat cell before the next (`readLedges` in `peak.ts`): rock is cut back so no cell stands more than a level over another within two king's moves, as the world's ground does, then lifted back where a walkable cell needs it. Two terraces against each other had made one slope fall two levels and stretch its tile. One-cell pits are filled where the rule allows. The mountain falls a level every three cells (was two), so the cut keeps its shape.
- A cliff more than a level tall (`isTall`) stands flat at its height as an upright wall does, and its face is a tile for each level (`stackFace`) on both boards, the last cut short. The stairway runs 20 levels in 20 rows while the mountain falls a level every two cells, so the rock beside it stands up to 7 levels over the steps; one sloped tile had stretched over all of them.
- On the mountain the stairway climbs a level every two rows (`FLIGHT_ROWS`), the pace the mountain itself falls at, so the hall stands 10 levels over the base room rather than 20. At a level a row the stairway ran down a cutting and its foot stood in a pit walled by cliffs stacked 8 to 10 levels high. Rock beside the steps and rooms stands level with them and climbs a level for every two cells away, until the mountain is lower.
- The League floor's walls are flat on top (`readApproachWalls`): a hall and the flight above it share one wall, a level over the hall the flight climbs to, and the last hall's walls stand 4 levels over it. They had climbed a level a row with the treads, a ledge of pillars per row that ran off past the floor. Off the floor the ground falls to 0, so nothing past the walls stands a face.
- The League's halls are grand: 17 cells wide (`LEAGUE_HALL_WIDTH`), 12 rows for a member and 16 for the Champion, joined by flights 7 wide, and each stands a colonnade down both sides, 3 cells in from the walls, a column every other row (`FloorTile.Pillar`, solid to the walk and the solver). The laid-back board stands each column as geometry, free in its cell with the architrave running to the next (`painters/columns.ts`); the flat board lays its top as a mark. A member's guard now sees to the hall's walls (`wide` is half the hall). The walls are dressed stone, two staggered courses to a level, so a tall face reads as one wall. Victory Road's road-floor test fails on main as well, before this change.

## Closing check (2026-12-05)

Shot in the game with its UI (`pnpm dungeon:open <kind> 1`), WebGL, 1440x900, after the camera's height perspective (`bf21fb31f`), the leaning sprites (`b388cd725`) and the upright gate emblems (`58988278e`): `renders/closing-stair.png`, `closing-hideout.png`, `closing-frontier.png`, `closing-league.png` and `closing-lair.png`. Each was viewed.

- Endless Stair, Hideout and Battle Frontier: walls upright, inside and outside corners square, the up flight and down mouth set in the face, the player standing clear of the wall.
- League floor 2 is a Victory Road cave, natural by design, and keeps its sloped rock. The halls were checked in the colonnade and ashlar work (`66839608e`, `f6acaf2ff`).
- Lair: natural, sloped as before.
- Not met: the 2D fallback draws no side walls in the League's halls. The maintainer decided to drop the 2D fallback, so that half of the first acceptance line went to `board-webgl-only` rather than being fixed twice.
