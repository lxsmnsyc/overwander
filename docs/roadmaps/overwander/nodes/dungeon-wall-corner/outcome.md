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

## Second round: the 2D wedge and the south-end notches

3. **The 2D fallback wedge.** `drawTileQuad` (`src/canvas/overworld/tile-quad.ts`, the unchanged `context.transform(...)` call) drew a cell as the parallelogram of three corners. A corner cell has one corner sunk by `cornerLifts`, so its fourth corner is far off the parallelogram and the triangle between them was left unpainted (the backdrop showed). Now a cell whose fourth corner is more than 2 px off (`WARP`, line 65) is drawn as its two triangles, each with its own affine map and a clip grown 3% so the halves overlap (`drawHalf`, line 76; the split is at line 147). Cells on the usual tilt (under a pixel off) still take the one transform. Test: `test/canvas/overworld/tile-quad.test.ts` (one draw for the usual tilt; two clipped draws for a sunk corner, whose transforms map the tile's corners onto the quad's four).
4. **The south-end notches (all kinds, WebGL and 2D).** Not a geometry gap: a tile cut. A wall cell with rock on all four sides and only a diagonal low (the joint of two walls, e.g. the room's south-west and south-east corners) was given a face tile turned a quarter by `downhill`, so the face's own mark (stair's arrow slit, frontier's trim, hideout's hazard stripe) lay across the crease of its sunken corner as a dark bar. Now such a cell (`joint`, `src/canvas/overworld/terrain-cell.ts:315`) takes the front face unturned and `Terrain.joint` (`terrain-tiles.ts:433`) draws the columns 2 to 5 over columns 6 to 9 of the tile, which removes a mark standing in the middle. Test: `terrain-cell.test.ts` ("lays the front face, unturned, where two walls meet").
- Renders (all in `renders/`): `before-joint-` and `after-joint-<kind>-<spot>-<gl|2d>.png` for stair (bl, br, out), frontier (bl, br, out), and summit, lair, hideout, league, trail (out, in), plus `*-full-stair-desktop*-joint.png`. Viewed: stair bl and br (GL, before and after), stair bl (2D, after), stair out (2D and GL, after), frontier br (GL, before and after), frontier bl (2D, after), frontier in (GL, after), summit in (GL, after) and out (2D, after), lair out (GL, after), hideout in (GL, after), league in (GL, after), trail in (2D, after). Not opened: the remaining before crops of the other kinds and the 2D crops of lair, hideout and league.
- Checks: `pnpm typecheck` 0, oxlint on `src/canvas/overworld` and `test/canvas/overworld` 0, oxfmt run, `test/canvas` plus `floor-digests.test.ts`: 453 passed.

## Notes for the maintainer

- The 2D fallback leaves a small triangle at the outside corner of a wall showing the backdrop (stair kind, visible before and after). It is the corner quad's geometry in `chunk-view`, not a cell layer, so it is left alone.
- The league "before" crops are darker only because that shot caught the light fading in.
- I could not tell which kind showed the patch most. The skin kinds (opaque tiles) showed it as a ground-coloured wedge only in Summit and League before the fix.
