# Outcome

## Built

Cause: `src/canvas/battle/field/index.ts` drew the field once at setup and then only from the battle's `Tick` listener. The fight is held through the countdown, so no tick came: the one first draw ran before the sprite sheets and the biome floor had loaded, and nothing drew again. The field stayed empty until the battle started.

Fix: until the battle's first `Tick`, the field redraws itself every animation frame and advances the sprite sheets by the frame time, so the floor and every unit appear as they load and idle behind the countdown. The first tick cancels the loop and the existing tick-driven drawing takes over. Teardown cancels it too.

## Tests

No test: the field has no existing test scaffolding (it needs a canvas, a 2D context and sheet loading), so a frame mid-countdown was not pinned. Checked by `pnpm typecheck`, oxlint (exit 0) and oxfmt on the touched file, plus `test/canvas/battle-visual.test.ts`. Not seen running in a browser: reasoned from the code.

## Notes

The countdown overlay (`Countdown.tsx`) is semi-opaque paper over the middle of the field by design and was not changed.
