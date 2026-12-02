# Review: how each puzzle theme moves

Read before building, from the rules (`src/overworld/dungeon/puzzles/*.ts`), the board's drawing (`src/canvas/dungeon/`, the chunk view's slide) and `/demo/board` Dungeon select. Reference is the mainline Gen 3 to 5 feel: motion is cell by cell at a fixed pace, the player has a pose for what is happening to them (a held stand frame on ice, a lean on a push), and a piece never teleports.

Common cause of every "teleport" below: the rules resolve a move as one step (`PuzzleRoomSpec.step` returns the final state), and the board draws the walker from the final cell. The chunk view eases `at` toward the goal at 250 ms a cell, but any jump past 2 strides (about 2.8 cells) snaps, and a jump of 2 slides at walking speed. Pieces are board scenery keyed by cell, so they hop at once.

| Theme | What moves | Looks now | Should look like |
| --- | --- | --- | --- |
| Ice | The walker, 1 to 15 cells in one step | Snaps to the far cell for any slide past 2 cells; the stand frame is never held | Gen 4 Ice Path: the walker glides cell by cell at a fixed pace faster than walking, frozen on the stand frame facing the way of travel, no input until it stops |
| Thin ice (cracked floor) | The tile the walker steps off | Is broken the instant they step; no crack, no sound of weight | Gen 3 Sootopolis/Gen 4 Mt. Coronet cracked floor: the tile cracks, then gives way (dust), and it is a hole after |
| Dark | Nothing moves; the lamp radius follows the walker | Fine: the light pool already travels with the walker | Unchanged |
| Warp pads | The walker, to the partner pad | The camera snaps across the room, no cue at either end | Gen 3 Silph Co. warp tiles: the walker steps on, the pad flashes, they are carried and a flash marks the landing |
| Conveyors | The walker, along a belt, through turns and spinners | Same snap as ice, and the stand frame is never held | Gen 4 Team Galactic/Gen 5 Plasma belts: carried cell by cell, facing the belt's push, standing pose, no input until off the belt |
| Currents | The walker, along the water | As conveyors | Gen 3 Seafloor Cavern water: ridden cell by cell like a belt |
| Barriers (switching) | The barrier cells of the set a switch flips | Swap on the frame the switch is stepped on | Gen 4 Lost Tower/Gen 5 colored barriers: they lower and raise over a short beat so the change reads as caused by the step |
| Sliding stones | A stone, until it meets rock or a hole | The stone jumps to its last cell; the walker takes its first cell | Gen 3 Ruins ice blocks/Gen 4 Strength: the stone slides cell by cell while the walker leans into it |
| Boulders | A boulder, one cell, or into a hole | The boulder jumps one cell with no lead-in, the walker steps in the same frame | Gen 3 to 5 Strength: the boulder moves one cell as the walker pushes, push pose on the walker |
| Ledges | The walker, over the ledge (2 cells, down a level) | Slides 2 cells at walking speed, level to level, like a walk | Gen 3 to 5 ledge hops: a short hop arc, the shadow staying on the ground |
| Clues | Nothing (rocks and links stand still) | Fine | Unchanged |

## What gets built

- A motion layer in the game (`src/game/dungeon/motion.ts`): the rules stay the truth, `readMotion(before, after, way)` reads what the step passed through (the cells of an ice slide, `readRidePath` for belts and currents, the line a pushed piece took, the pad ends, the tile that broke, the barrier set that flipped), and a player shows it beat by beat on the clock. The board reads the player's view (the shown cell, the shown piece, tiles still whole, effects) instead of the final cells until the motion is over.
- Carries run at 150 ms a cell (faster than the 250 ms walk; the chunk view's slide keeps up at this speed without snapping), in a `slide` pose: the view holds the stand frame facing the way of travel. Input is refused until it stops, and `hold.ts` waits for it before its next step.
- Pushes: the piece leaves its cell 110 ms in, as the walker arrives on it, then one cell each 140 ms for a stone. The walker has a `push` pose: the walk cycle plays and the sprite leans 7 percent of its height into the push. The charsets carry no push frames (three walk frames per direction), so a lean is what there is.
- Hops: `hop` pose over 340 ms, the standing frame lifted in a sine arc over the move, the shadow staying.
- Effects on the overlay canvas: a pad's flash at both ends (lit cell, ring, climbing beam), a crack across the tile (the tile stays whole until it gives way, then dust), and a barrier rising or lowering as a block over its cells.
- Dark, clues: nothing to build.
- `/demo/board` Dungeon select gets a room per moving theme, so each can be watched and recorded.
