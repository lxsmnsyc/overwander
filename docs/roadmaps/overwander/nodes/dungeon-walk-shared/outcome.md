# Outcome: dungeon-walk-shared

## Built

- **One walking layer.** `src/game/overworld/held-walk.ts` (plain TypeScript, no Solid): `createHeldKeys({ stepBy, untilNextStep, accepts?, onPress? })` is the board's key loop moved out of `board.tsx` unchanged (newest-key ways, diagonal first, fallback ways, `untilNextStep` scheduling, release, stop on blur), and `createPacedRun(untilNextStep)` is the pressed-walk loop that `walk.ts` had inline (a stride, then the next when the slide lands, the stride re-plans itself).
- **Overworld** uses both: `board.tsx` calls `createHeldKeys`, `walk.ts` runs its journey through `createPacedRun`. Behaviour is the same; its tests pass.
- **Dungeon.** `DungeonStore` gains `stepBy(ways)` and `untilNextStep()` (`store.ts`): refused until the slide lands (`nextStepAt`) and while a forced move plays (then `untilNextStep` is a 30 ms wait); a diagonal is skipped, the first way the rules let the walker act on (move, push, foe, door) is stepped, and when none is, the walker turns toward the first. `src/game/dungeon/walking.ts` wires the store to the shared layer: keys through `createHeldKeys` (a press while carried is let go, a key held before the carry walks on after), a pressed cell through `createPacedRun` re-reading `store.route` every step, a key press drops it. `Layer.tsx` uses it; a press beside the player reaches first if it is what they face, then walks (or turns) there.
- **Removed** `src/game/dungeon/hold.ts`.

## Symptoms and causes

In `log.md`. Cause: `hold.ts` ran a fixed `STEP_PACE` timer from each press and stepped on every press (taps and key switches mid-slide stepped at once, three taps in 237 ms), took only the newest key, and read the route once.

## Tests

`test/game/overworld/held-walk.test.ts` (pacing against `untilNextStep`, ways order, newest-key priority and hand-back, release, blur, refused input and a key held through a forced move, a forced-move wait, paced run). `test/game/dungeon/walking.test.ts` (ported from `hold.test.ts`, plus store `stepBy`: mid-slide refusal, turn, diagonal fallback, far press re-plan and key takeover). `motion.test.ts` ported to the new walk. Ran `test/game/dungeon`, `test/game/overworld`, `test/overworld/sliding.test.ts`, `test/dungeon` (includes floor-digests): 110 passed.

## Checks

`pnpm typecheck` clean. `oxlint` on touched files: exit 0 (warnings only). `oxfmt` run. No floor digest changed.

## Renders (`renders/`)

Viewed: `floor-desktop-held-1/2` (held walk on a Lair floor, board scrolling), `floor-desktop-far-1/2` (far press, goal marker, walks the corridor bend), `world-desktop-held-1/2`, `world-desktop-switch`, `world-desktop-far-1/2` (overworld). The browser tool window was 1200x819 (the 1440x900 resize did not take), so desktop frames are 1200 wide. Stills, not a GIF: the pacing evidence is the timed cell samples in `log.md`. A floor key switch was checked by timed probe, not by frames.

## Phone (390x844, touch, headless Playwright, Chromium)

Signed in as the seeded user, `__dungeon.resume` on Lair floor 0, taps by `page.touchscreen.tap`.
- **Floor far tap:** one cell about every 250 ms (cells at 3090, 3332, 3582, 3840, 4106, 4362 ... ms), 19 cells, bending right then down the corridor, re-planned each step.
- **Floor cell beside:** below, above, right, left each stepped one cell and faced it (`stepBy` called with that way, route read again and empty on arrival). A wall beside turned the walker to face it (facing 3 to 0, cell unchanged). A second tap on the faced wall called `store.reach` once.
- **World far tap:** the shared loop's pace timers (`setTimeout` calls of 150 to 260 ms recorded in the page) were 250, 249, 250, 249, 250, 250, 250, 250 ms apart over the walk, and the same on a held key; the board scrolled continuously (frame shift measured on 24 screenshots).
- **World cell beside:** tapped, the board scrolled one cell.
- Nothing wrong found, no fix needed. A first set of floor taps missed because the player's cell centre is lower than the sprite (my tap coordinates, not a game bug).
- Frames: `renders/floor-phone-far-1..3`, `floor-phone-beside-step-1`, `floor-phone-beside-left-step`, `world-phone-0`, `world-phone-far-1..4`, `world-phone-beside-1..2`. All viewed except `floor-phone-far-2`, `world-phone-far-1..3` and `world-phone-beside-1`.

## Not done

- A GIF: stills and timed samples only.
- Keys in the real game were synthetic keyboard events dispatched on `window`.
