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

Viewed: `floor-desktop-held-1/2` (held walk on a Lair floor, board scrolling), `floor-desktop-far-1/2` (far press, goal marker, walks the corridor bend), `world-desktop-held-1/2`, `world-desktop-switch`, `world-desktop-far-1/2` (overworld). The window was 1200x819 (the 1440x900 resize did not take). Stills, not a GIF: the pacing evidence is the timed cell samples in `log.md`. A floor key switch was checked by timed probe, not by frames.

## Not done

- No 390x844 capture: the browser tool would not narrow the window (innerWidth stayed 1200).
- The overworld's pacing was not timed; only its tests and frames were checked.
- Keys in the real game were synthetic keyboard events dispatched on `window`.
