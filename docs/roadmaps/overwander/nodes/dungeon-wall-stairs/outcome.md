# Outcome: dungeon-wall-stairs

## Built

- **Look (picked by the run, not by the maintainer).** Three versions were drawn through the real board (`renders/option-{a,b,c}-*.png`: desktop WebGL by day and dark, desktop 2D fallback by day and dark, phone by day). A is an arched doorway with eight pixels of opening, B a square portal with a two-pixel lintel and jambs ten pixels wide, C a tapering cleft with a warm glow. B is the pick: its opening is wide enough that the treads climbing inside it still read as steps at phone and desktop zoom, and the lit lintel and shaded jamb read as a built doorway rather than a cave crack (C read as a crack, A's treads were thin). The way up is that doorway with treads rising into it and the steps continuing onto the floor cell; the way down is the steps sinking to the north into a dark recess, ending in a low dark mouth at the wall's foot.
- **Generation.** `src/overworld/dungeon/stairs.ts`: `isStairCell` (floor with rock north and floor south) and `findStairCell` (top row of a room, never beside a side doorway). Every floor's entry (the way up) and stairs (the way down) now stand on a room's top row against a south-facing wall, the stairs entered from the cell south of them, where the guard stands. Corridor floors: entry in the middle of the first room's top row, stairs on the guard room's top row farthest from its doorway (`contents.ts`); a room with no such cell, or a mend that spoils it, draws the floor again. Floor-level (wing) themes: entry at the end of the entry room's top row farthest from the exit room, stairs as far from it on the exit room's top row; both and their south cells are kept from `mendWalls`. Ladder floors: entry at column 3, stairs at column 8 of the top row, the guard south of the stairs. Maze fallback: entry in node 0, stairs at the deepest node with no passage to the north.
- **Drawing.** Marks, not landmarks (`src/canvas/dungeon/painters/stairs.ts`): the steps on the floor cell and the opening on the rock cell north of it, painted over the face tile so the rock texture runs round it. `BoardGround.mark` and `CellLook.mark` take `standing` (laid-back), so the opening is only drawn on the laid-back board; the flat board draws the steps alone. Both renderers draw through `terrainCell`, so WebGL and the 2D fallback share it. The cave mouth landmark is no longer set for the entry and stairs.

## Digests changed

Every theme: null, Plain (0), Ice (1), Boulders (2), Gates (3), Pads (4), Conveyors (5), Barriers (6), Cracked (7), Dark (8), Ledges (9), Stones (10), Clues (11), Currents (12). The digest hashes whole floors, and the entry cell moved on all of them. Floors of existing runs change shape.

## Tests

- `test/overworld/dungeon/stairs.test.ts`: for null and every theme, 8 depths x 30 seeds: entry and stairs are stair cells, the floor passes `checkFloor` (puzzle solutions included), the cell south of the stairs is walked to (wings: it is plain floor, since the whole floor is one puzzle link); ladder floors at 8 depths.
- `test/overworld/dungeon/fallback.test.ts` checks the maze fallback's entry and stairs; `test/canvas/dungeon/draw.test.ts` now expects no cave mouth.
- Checks: `pnpm typecheck` exit 0, oxlint on `src/canvas/dungeon`, `src/overworld/dungeon`, the touched tests exit 0, oxfmt on touched files. Test runs listed in the commit message.

## Renders

`renders/option-*.png` (mockup) and `renders/final-{desktop,phone}-{gl,2d}-{day,dark}.png`, from `/demo/board` Dungeon select, Ladder floor, no guard (the demo was patched locally to leave the guard out, not committed) and the player one step off the entry. Phone is the flat board: steps only, no opening.

## For the maintainer

- The mockup pick was decided by the run; say if another option is wanted (a one-file change in `painters/stairs.ts`).
- A ladder floor's walk now runs along the top row, so its room fights, which look across the middle, are no longer on the straight way.
- The wall's face is short, so the doorway is about a cell wide and a cell and a half tall on screen. The player standing on the entry covers most of the up stair.
