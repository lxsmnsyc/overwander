# Outcome: dungeon-walk-hold

## Built

- **Pressed far cell walks there.** Cause: `onPress` in `src/components/overworld/dungeon/Layer.tsx` (`findDirectionTo` then `head`) turned every press into one step toward the cell, so a far cell moved the walker once. Now a cell beside the player is still a step (or a reach), and a far one is walked to: `store.route(cell)` (`src/game/dungeon/store.ts`) reads the way off the floor's own rules (breadth first over `stepFloor`, so an ice slide, a belt or a push is one step of the route) and ends on the nearest reachable cell when the press is on rock or a foe.
- **One walker for keys and routes.** `src/game/dungeon/hold.ts` (`createHeldWalk`) holds the pace logic that was inline in the Layer: a held direction steps every `STEP_PACE` (newest key first, the older key takes over on release), a route steps once a pace and ends when a step goes nowhere, a key press drops a route. Every step still goes through `store.step`, so forced moves resolve by the game rules as before.
- **The slide.** No second slide was written: the dungeon floor is drawn by the overworld's own chunk view, whose `slideGain`/`SLIDE_PACE` (250 ms, equal to `STEP_PACE`) already interpolates `at`. Measured in `/demo/board` with a temporary log of the view's slide position (not committed): a held key moved the walker 0.2 cell per 50 ms frame, one cell per pace, and the distance to the goal fell to 0 as each next step landed, so no frame showed a whole-cell jump. The overworld walk is untouched.

## Interpretation

The held key already stepped at `STEP_PACE` in the demo before this change, so the missing piece found was the pressed far cell. I could not reproduce a dungeon walk that jumps between cells; if the maintainer still sees one on a real run, it is not in the Layer or the slide, and a repro would help.

## Tests

`test/game/dungeon/hold.test.ts` (fake timers, a real store on the corridor fixture): a held direction reads one cell per pace and nothing between paces, key hand-over, a far press walks one cell a pace and stops on the goal, the route stops beside a foe in the doorway, a press on rock ends on the nearest cell. `test/game/dungeon`, `test/overworld/sliding.test.ts` and `test/game/overworld/walk.test.ts` pass (67 tests). `pnpm typecheck` and oxlint (exit 0) on touched files pass.

## Renders

`renders/far-press-1.jpg` to `far-press-3.jpg`: three frames about 0.6 s apart after pressing a far cell on the Corridor floor, the board scrolling toward it step by step. Stills cannot show the interpolation itself; the numbers above do.

## For the maintainer

Route cells are keyed by cell only, so a route through a puzzle room whose state changes on the way (a pushed boulder) is a best guess and is dropped when a step goes nowhere.
