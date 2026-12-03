# Outcome: dungeon-wall-corner

## Causes

1. **Ground in the corner.** `layersAt` (`src/canvas/overworld/terrain-cell.ts`) laid the ground first and then the wall's face over it, with the ground's tone as the face's `over`. The face tile's outer-corner and edge pieces leave gaps (and the sheet kinds, such as Summit and League, have rounded transparent corners), so the ground texture, or the ground's colour painted through the skirt, showed in a wall's corner cell. Fix: a wall on the laid-back board lays no ground and passes `over: null` (`lays.length = 0`, `over: rock ? null : ...`), and `Terrain.wall` (`terrain-tiles.ts`) draws the terrain's own rock fill under the cut tile.
2. **Wall textures rotated 90 degrees.** The same function picked the face's turn as `standing && !face.upright ? downhill(near) : 0`. Every dungeon skin is `upright`, and the sheet walls were forced onto the bottom row, so a wall facing east or west was never turned: its tile's down ran along the wall instead of down the slope the quad falls. Brick courses then ran down the face and pillars lay along it. Now a wall (`rock`) is always turned with `downhill`, upright art or not (`const spin = standing && (rock || !face.upright) ...`). Ground cliffs keep the old rule.

Both renderers share `terrainCell`, so the WebGL scene and the 2D fallback both change.

## Tests

`test/canvas/overworld/terrain-cell.test.ts`: both corner shapes (outside corners, and the cells round a notch for inside ones) have one lay, the face, with no ground and no `over`; each wall side pins its turn (south 0, north 2, east 1, west 3). The first fails on the old code. Related canvas tests and `floor-digests.test.ts` pass (144 tests), so no floor digest changed: no generator file was touched.

## Renders (real game, UI on screen, dev db, `pnpm dungeon:open <kind> 0`)

`renders/` (all viewed): `before-` and `after-corner-<kind>-<in|out>-desktop.png` and `-desktop-2d.png` for `lair`, `summit`, `hideout`, `league`, `frontier`, `trail`, `stair` (1440x900, 3x, WebGL and the 2D fallback forced by refusing WebGL contexts), plus `*-full-summit-desktop`, `*-full-stair-desktop`, `*-full-summit-phone`, `*-full-lair-phone`. Not every crop was opened: I viewed summit in and out (WebGL), summit in (2D), league in, hideout in, frontier in, trail in and out, stair in (WebGL) and out (both), lair out (2D) after, and the matching before for summit, league and stair out. The rest were taken with the same camera and not opened.

## Phone

At 390x844 the board is flat from above, which has no wall face, so nothing here applies: before and after phone shots are identical files (checked by size and by viewing Summit's corners at 8x). I found no ground patch in a flat corner.

## Notes for the maintainer

- The 2D fallback leaves a small triangle at the outside corner of a wall showing the backdrop (stair kind, visible before and after). It is the corner quad's geometry in `chunk-view`, not a cell layer, so it is left alone.
- The league "before" crops are darker only because that shot caught the light fading in.
- I could not tell which kind showed the patch most. The skin kinds (opaque tiles) showed it as a ground-coloured wedge only in Summit and League before the fix.
