---
id: dungeon-walk-shared
title: Dungeon floors walk on the overworld's own walk loop
status: done
priority: must
type: bug
outline: false
milestone: later
size: M
spike: false
gate: false
added: 2026-12-03
risk: medium
verify: pnpm exec vitest run
owns:
  - src/game/dungeon/hold.ts src/components/overworld/dungeon/Layer.tsx src/components/overworld/overworld-tab/board.tsx src/game/overworld/
shared: []
provides: []
depends_on:
  - on: dungeon-game-ui-check
    kind: hard
    why: Builds on what the game-UI check found
---

# Dungeon floors walk on the overworld's own walk loop

## Goal

Walking on a dungeon floor feels exactly like walking on the overworld, because both use the same code. There is one held-key loop and one pacing rule, and a pressed cell is walked to the same way in both places.

## Context

- Source: the maintainer, 2026-12-03: "the movement is bugged too. Why do you have a different implementation of the movement compared to the overworld?"
- `dungeon-walk-hold` wrote `src/game/dungeon/hold.ts` as a second walker instead of reusing the overworld's. The overworld's key loop lives in `src/components/overworld/overworld-tab/board.tsx` (around `onward`, `keepPace`, `down`, `up`), and it steps through `createBoardWalk` (`src/game/overworld/walk.ts`).
- The two differ in four ways:
  - **Pacing.** The overworld schedules the next step with `untilNextStep()`, the time left on the current slide. The dungeon runs a fixed `STEP_PACE` timer from each press, and a new press steps at once, even mid-slide.
  - **Held keys.** The overworld builds a list of ways from every key held: it walks diagonals, falls back to the first walkable way, and turns to face a blocked one. The dungeon takes only the newest key.
  - **Pressed cell.** The overworld re-plans the journey at every step. The dungeon reads the route once.
  - **Step paths.** There are two: `BoardWalk.stepBy` and `DungeonStore.step`.

## Approach

- Take the held-key loop out of `board.tsx` into a plain module under `src/game/overworld/` that knows nothing about Solid. It takes `stepBy(ways)`, `untilNextStep()` and the key list, and both boards use it.
- `DungeonStore` provides `stepBy` and `untilNextStep` with the overworld's meaning: slide timing, turning to face a blocked way, and diagonals where the floor's rules allow them. Floor rules (ice, belts, pushes, one-way ledges) stay in `rules.ts`; while a forced move plays out, `untilNextStep` waits for it.
- A pressed cell re-plans at every step, as `journey` does.
- Delete `hold.ts` once nothing uses it. Port its tests to the shared loop.

## Acceptance

- [x] One held-key loop is used by both the overworld board and the dungeon layer. `hold.ts` is gone.
- [x] Holding a key, tapping it, switching between two held keys, and holding two keys feel the same on a floor as on the overworld. A step never starts before the slide in progress lands.
- [x] A pressed far cell is walked to and re-planned at every step. A key press takes over from it.
- [x] Forced moves still take no input until they stop. A key still held when one stops carries on walking.
- [x] Tests for the shared loop cover pacing against `untilNextStep`, newest-key priority, release, blur and forced-move waits.
- [ ] Checked in the real game with its UI, using the dungeon-game-ui-check opener: a GIF or a frame series of a held walk, a key switch and a far press, on the overworld and on a floor, at desktop and phone.
- [x] No floor digest changes.
