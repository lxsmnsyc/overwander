# Outcome: dungeon-stair-look

## Built

A floor's way in and way out are now a flight of five treads standing in a recess cut into the wall, in the Gen 4 and 5 manner. The laid-back board draws real geometry; the flat board draws the same flight seen from above.

**Geometry (laid-back WebGL scene).** The board's level and `corner` machinery cannot hold treads, since a cell has one height per corner, so a new layer was added next to it:

- `BoardGround.solids` (`src/overworld/board/ground.ts`): faces in cell-local coordinates (across, down, height over the ground south of the cell). `board-floor.ts` puts one flight in the wall cell north of the entry and one north of the stairs, with the wall's rise read from `ground.level`.
- `buildStairFaces` (`painters/stairs.ts`): per tread a top face and a riser, a cheek wall each side (from the tread up to the wall's own sloped face, in the palette's lit and shade stone), and a back wall in three dark bands. Up: treads rise 0.2 cell each, lit, risers shaded, the last tread a lit landing under a lintel. Down: the first tread is flush with the floor and each next one sinks 0.06 cell and darkens (tread, riser and cheeks mix toward the palette's dark), ending in a dark landing under a lower lintel.
- `board-scene.ts` gets `solids()`: one vertex-coloured mesh parented to the country mesh (so it shares the camera shift), lit by the same light callback as the ground (re-tinted whenever `light` runs). Depth testing orders it against the ground and the sprites.
- The wall's tile has a window cut through it: `CellMark.cut` (new, applied with `destination-out` in `terrain-cell.ts`), so the country quad's alpha test discards the window and the flight shows through. A one-pixel jamb (lit left, shaded right, dark under the lintel) is drawn round it. The up window is cut high (rows 6 to 15) so the flight climbs under the wall's lip; the down window is a lower mouth (rows 8 to 15) so its treads fill it.
- Canvas fallback: `chunk-view` projects the same faces (`projectBoardCell` with a height) and fills them far to near before the ground pass, so the cut window shows them. Same depth as far as 2D goes, no cell-layer changes.
- Flat board (phone): no wall face exists, so the flight is painted on the floor cell: cheek strips, five treads with shaded edges, lighter toward a warm landing for up, darker into a dark landing for down. The laid-back board no longer paints steps on the floor cell.
- Per kind: the palette is the skin's `StairPalette` (lair stone, summit grey and snow, hideout steel with the red jamb, frontier pale steel, trail wood, stair sandstone, tower cave grey for the League's Victory Road floors). No palette data changed.

Files outside the brief's `owns` that had to change, because the geometry needs a renderer hook: `src/overworld/board/ground.ts`, `src/canvas/overworld/terrain-cell.ts`, `src/canvas/three/board-scene.ts`, `src/canvas/overworld/chunk-view/index.ts`.

## Digests changed

None. No generator file was touched.

## Tests and checks

- `test/canvas/dungeon/stairs.test.ts` (new, 4 tests): five treads that rise (up) and fall from the floor (down); up and down differ in geometry, tread light (top brighter than first for up, darker for down) and flat pixels; each of the six skinned kinds builds its flight from its own palette tread, none the cave's, all six distinct.
- `pnpm typecheck` exit 0, `oxlint` on the seven touched files exit 0 (warnings only: the existing `max-depth` ones in `chunk-view`), `oxfmt` run on touched files. `vitest run test/canvas/dungeon test/canvas/overworld test/overworld/dungeon/floor-digests.test.ts`: 14 files, 181 tests passed.

## Renders (real game with its UI, dev db, `pnpm dungeon:open <kind> 0`, headless Chromium)

`renders/before-<kind>-<up|down>-<desktop|desktop-2d|phone>-<full|zoom>.png` and the `after-` set, for lair, summit, hideout, league, frontier, trail and stair: 1440x900 and 390x844 at 2x, WebGL, the 2D fallback (WebGL contexts refused) and the phone (flat board). The player stands two cells south of the stair. League floor 0 is a Victory Road cave: the League's hall floors (3 and up) have no wall stair (they use the doormat and flight from `league-approach-rework`), so the League's wall stairs only exist on the cave floors, in the cave's grey stone.

Viewed by me: before: lair up and down (desktop), hideout up (desktop), stair up (desktop). After: lair up and down (desktop), lair up (2D), lair down and up (phone); summit up (desktop), summit down (2D and phone), summit up (phone); hideout up and down (desktop), up (2D), down (phone); league up and down (desktop), up (phone); frontier up and down (desktop); trail up and down (desktop); stair up (desktop), stair down (2D). The lair desktop shots viewed were from before the last palette tweak only for the first of three passes; the final set was viewed for lair down.

Not viewed: every other file (all `-full` in-context shots except the lair before pair, the remaining before crops, the other 2D and phone crops, and the later shots of the other kinds). They were taken with the same camera as the viewed ones. After the last edit (moving the 2D face painting into a helper in `chunk-view`, plus lint renames), the desktop 2D set was rendered again for all seven kinds, up and down, and every 2D crop plus the lair 2D in-context pair was viewed. Each still shows a lit flight for up and a dark mouth for down in its kind's palette.

## For the maintainer

- The flight is about a cell wide and a cell and a half tall on screen. The player two cells south hides none of it, but the guard standing on the cell south of the stairs covers the foot of the down flight in most shots.
- The way down reads mostly by darkness: seen from the 60 degree camera each sunken tread only shows a few pixels, so the pit is a dark mouth with dim bands. Say if it should be shallower or lit.
- Phone: the flat board has no wall face, so the stair is a painted flight on the floor cell; up is light with a warm landing, down is dark.
- The 2D fallback is not lit per vertex: it takes the board's ambient overlay like everything else.

## Follow-up: the flight fills its wall

On review the flight looked small in its wall. The window is now the whole cell width inside a one-pixel jamb, under a two-pixel lintel, and the way up climbs most of the window's height (`UP_CLIMB`), on sloped and upright walls alike. The floor mark is widened to match. Renders: `renders/full-width-hideout.png`, `renders/full-width-lair.png`.
