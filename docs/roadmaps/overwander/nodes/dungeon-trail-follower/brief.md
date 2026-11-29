---
id: dungeon-trail-follower
title: The trail partner walks behind the player
status: done
spent: 227361
priority: could
type: feature
outline: false
milestone: later
size: M
spike: false
gate: true
added: 2026-11-29
risk: low
verify: pnpm exec vitest run test/game/dungeon test/canvas/dungeon
owns:
  - src/canvas/dungeon/board-floor.ts
  - test/canvas/dungeon/**
shared:
  - src/game/dungeon/store.ts
  - src/game/dungeon/rules.ts
  - src/canvas/overworld/chunk-view/index.ts
  - src/components/overworld/dungeon/**
  - test/game/dungeon/**
provides: []
depends_on:
  - on: dungeon-companion-trail
    kind: hard
    why: Replaces that node's placePartner, which stands the partner as a still trainer
---

# The trail partner walks behind the player

## Goal

On a Companion Trail floor the partner follows the player the way a partner or a following pokemon does in Gen 4 and 5: on the cell the player just left, walking at the same pace with the walking frames of their own sheet, facing the way they move (asked by the maintainer, 2026-11-29).

Today `placePartner` in [board-floor.ts](../../../../../src/canvas/dungeon/board-floor.ts) stands the partner as a `Landmark.Trainer` on the cell behind the player's facing. They jump when the player turns, snap a cell at a time while the player glides, and vanish when that cell is rock, a foe or a landmark.

## Context

- The player is drawn by `ChunkCanvas` ([chunk-view/index.ts](../../../../../src/canvas/overworld/chunk-view/index.ts)) in the middle of the picture, with `slide`, `stepped` and `heading` easing each step. The partner needs the same easing, but as a sprite that crosses the board, since the ground moves under the player and not under them.
- The partner's sheet is `getPartnerNpc(partner).sheet` (`characters/dppt/...`), with the eight `SPRITE_DIRECTIONS`.
- `DungeonWalk` (`src/game/dungeon/store.ts`, `FloorWalk` in `rules.ts`) holds `cell` and `facing` only. The trail of cells the partner follows is walk state on the client; nothing goes to the server.
- `ChunkCanvas` is shared with the overworld. A new optional prop for a follower draws nothing when it is absent, so the overworld board is unchanged.

## Steps

- [x] The walk keeps the player's last cell (`behind`) as they step: set on each step to the cell left, on entering a floor to the cell behind the start (as `placePartner` picks it today, or the player's own cell when that one is blocked), unchanged on a turn without a step or a refused step, and following the walker on a boulder push (the walker moves).
- [x] `ChunkCanvas` takes an optional follower (`{ at, sheet }` in board cells) and draws it as a walker: eased toward `at` at the player's pace, in the walking frames while it moves, facing the way it last moved and standing still when it stops. It sorts with the other people on the board by depth, so walls and trainers cover it as they cover the player.
- [x] `placePartner` goes. The dungeon board hands the follower to `ChunkCanvas` from `walk.behind` on trail runs only.
- [x] On the stairs and through a fight start the partner stays drawn, since they fight beside the player. A new floor starts them behind the player again rather than gliding across the board.

## Acceptance

- [x] `pnpm exec vitest run test/game/dungeon test/canvas/dungeon` covers: `behind` after a step, a turn in place, a boulder push (it follows the walker) and a refused step; the follower only on trail runs; no follower prop on other kinds.
- [x] The maintainer approves the walk in `/demo/board` (this is why `gate: true`): straight lines, corners, a turn in place, the stairs.
- [x] Typecheck and oxlint on the touched files pass (read the exit code).

## Notes for the worker

- `VITE_SPRITE_ORIGIN= pnpm dev` shows local art; never edit `.env`. Stop the dev server after.
- Read the `board-modes` and `terraces` skills: the follower stands on terrace levels like the player and must look right on both boards.

## Sizing

M: a walk field, a new walker in the shared board and its wiring; the look is judged by eye.
