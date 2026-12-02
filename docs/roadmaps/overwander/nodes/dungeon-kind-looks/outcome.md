# Outcome: dungeon-kind-looks

## Built

Every dungeon kind that is not a cave is drawn from its own look, not from a country's sheet. A look is a `SkinSpec` (`src/canvas/dungeon/skins/types.ts`): the materials of the floor, a ledge trench, the wall top and the wall face, the wall's rim colours, an optional carpet, a stair palette, the lamp colour, the backdrop colour and how much ambient light reaches the floor.

- **How it plugs in.** `skins/rim.ts` cuts a look's materials into the same thirteen tiles the sheet holds for a country (3x3 patch, 2x2 inner corner, fill), as a `Terrain` under an id from `SKIN_BASE` (1000) up. `terrain-tiles.ts` gained `addTerrainSource` (a pack asks the sources when an id is past every country) and an `upright` flag on `Terrain`; `terrain-cell.ts` skips the quarter-turn of a cliff for an upright terrain, since a pillar or a course of blocks turned on its side is wrong. `BoardGround.terrain` gives the id per cell; `chunk-view` reads it ahead of `biome`. Both renderers go through `terrainCell`, so WebGL and the 2D fallback share every tile.
- **Wall-face rule kept.** A wall's face is still the bottom row cut to its lower ten rows (`WALL_LIP`), and each look draws its face in those rows. The wall top (a snow cap, canopy, ceiling) only shows on the ring cells, as the sheet's rock did.
- **Stairs.** `findStairMark` takes the look's `StairPalette` (frame, tread, riser, dark), so the doorway and steps match the wall they are set into.
- **Lighting and backdrop.** `ChunkCanvas` takes `lampColour` and `backdrop`; `FloorCanvas` passes the look's. A look's `ambient` replaces the shared `FLOOR_DIM` (a hall and the open Summit are lit, a lair and a hideout are not); a floor with a Dark room still keeps its glimmer. The 2D fallback now lets the ambient and the lamp colour through (`paintCavern` took a `CavernLight`), which it ignored before: it painted the cave's black on every floor, so floors that are dim past the lamp in WebGL were black past it in the fallback. Marks on a fallback floor are lit by the same ambient.
- **Carpet.** A hall's carpet is the board's paving: `src/canvas/dungeon/runner.ts` finds the way from the entry to the foot of the stairs (or the Champion's seat) with the fewest steps and turns, plus the aisle on to the far wall, never over the entry or the stairs. Only a look with a carpet reads it.
- **Member rooms.** A League hall reads its member the same way the foe's coat does: `findKeyTower(readFloorKey(floor.id))`, `getFloorMember`, then `ELITE_MEMBER_TYPES[member]` and `TYPE_COLORS`. The type colour tints the marble, the carpet, the pillar capitals and the wall ceiling. A key that names no tower (the demo's) gets the Normal grey. The Champion's floor is a fixed ivory and gold hall with crimson banners and carpet.

## The looks

- **League (floors 3 and up of the tower).** A hall of polished slabs in a checker, tinted by the member's type, a gold-trimmed carpet in the type colour from the way in to the stairs and down the aisle, walls of fluted pilasters with capitals and bases trimmed in the type colour under a dark ceiling, a warm-white chandelier lamp. The Champion's: ivory floor with gold diamonds inlaid, crimson carpet, gold-capped pillars with crimson banners between them.
- **Summit.** A path of grey gravel dusted and drifted with snow, walls of layered rock with a ragged snow lip, a pale sky behind it, cold lamp, the brightest floor.
- **Lair.** A ruined shrine: cracked flagstones with moss in the seams, walls of old masonry with moss hanging off the top course, overgrown rubble above, torch-amber lamp, dim.
- **Companion Trail.** A forest path: mown grass in stripes, clipped hedge walls (stems at the foot, now and then a flower), canopy above, dappled-light lamp.
- **Endless Stair.** A tower of worked stone: ashlar floors in long courses, squared-block walls with a narrow arrow slit in each cell, capstone roof, an indigo night behind, torch lamp.
- **Frontier.** A facility: blue-grey panelled floor with rivets and small lights, steel walls with a glowing cyan strip, dark steel roof, cool white lamp.
- **Hideout.** A base: dark diamond plate floor with rust, riveted panel walls with a yellow and black hazard stripe at the foot, a red-framed stair, hot orange lamp, the darkest.
- **Caves stay.** Victory Road (tower floors 0 to 2) and the Reserved `VictoryRoad` kind keep the mountain's stone.

## Digests changed

None. Drawing only. `test/overworld/dungeon/floor-digests.test.ts` passes (14 tests).

## Tests and checks

- `test/canvas/dungeon/skins.test.ts` (new): which kind gets which look, caves stay caves, halls from the landing up and the Champion's, id ranges, the rim's face and outline rows, the carpet's cells.
- Run and pass: `test/canvas/dungeon` (3 files), `floor-digests`, `test/overworld/board`, `test/overworld/cave.test.ts`, `test/canvas/overworld/terrain-cell.test.ts`, `test/canvas/overworld/board.test.ts`, `test/canvas/sky.test.ts`, `test/components/dungeon`.
- `pnpm typecheck` exit 0, `oxlint` on `src/canvas`, `src/components/overworld/dungeon`, `src/overworld/board`, `test/canvas/dungeon` exit 0, `oxfmt` on every touched file.
- Not run: the full suite, e2e, the database suite.

## Renders

`renders/mock-<kind>.png` are the first pass of each look drawn through the real board (not separate drawings; they predate the refinements to Summit's floor, the Frontier's floor tone and the hall's tint). `renders/final-{desktop,phone}-{gl,2d}-<kind>.png` are from `/demo/board`, Dungeon select, by day, for `elite-four-member`, `elite-four-champion`, `summit`, `lair`, `trail`, `stair`, `frontier` and `hideout`, plus `lair-dark` (a Lair floor with a Dark room) for the dark theme. Desktop is the laid-back board, phone is the flat board. The 2D files are the fallback (WebGL switched off in the browser). The demo's Dungeon select gained League hall (four members and the Champion), Summit, Endless Stair, Frontier and Lair with a dark room.

## For the maintainer

- The mockups and the finals were judged by the run; none of the looks is approved. Each look is one file under `src/canvas/dungeon/skins/looks/`, so a change of palette or pattern is local.
- Puzzle marks keep the colours they had on the cave floor. Ice, boulder holes, barriers and switches read on every look when tried on the Frontier (the palest floor) and the Summit (snow); the Frontier's floor was darkened for ice to stand out from it. Marks were not re-tinted per look.
- The side walls of a hall show the pilasters sheared, since the board paints a wall's tile on a slope; the front wall shows them upright.
- A League hall's carpet is one cell wide. The room is 9 by 9 and the carpet is an L from the way in to the stairs plus the aisle, so it is a runner rather than a rug.
- The League is the only kind with a per-floor tint. Lair and Summit are one look each; a lair could take its country's colours later.
- The wall's top (the part seen over the rock) is only drawn on the ring cells, as the sheet's rock was, so most of what shows beyond the floor is the backdrop colour. Each look's backdrop is chosen for that.
- The fallback now draws ambient light on floors that are dim past the lamp (it drew black). Overworld caves are unchanged (they pass no ambient).
