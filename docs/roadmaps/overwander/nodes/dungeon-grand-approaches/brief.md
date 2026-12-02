---
id: dungeon-grand-approaches
title: Grand staircases to the Legend, the Elite Four and the Champion
status: active
priority: should
type: feature
outline: false
milestone: later
size: L
spike: false
gate: false
added: 2026-12-02
risk: medium
verify: pnpm exec vitest run test/overworld/dungeon
owns:
  - src/overworld/dungeon/kinds/elite-four.ts src/overworld/dungeon/kinds/summit.ts src/overworld/dungeon/floor.ts
shared:
  - src/data/overworld/dungeon-floors.ts test/overworld/dungeon/floor-digests.test.ts
provides: []
depends_on:
  - on: elite-four-rooms
    kind: hard
    why: Decides who stands in the League's rooms, which this floor is built round
  - on: dungeon-wall-stairs
    kind: soft
    why: The grand staircases join the stair drawing it adds
  - on: dungeon-kind-looks
    kind: soft
    why: The staircases are drawn in the League and Summit looks
---

# Grand staircases to the Legend, the Elite Four and the Champion

## Goal

The last stretch of the Summit and the League is a walk up wide staircases rather than a ladder of one-room floors.

## Context

- Source: the maintainer, 2026-12-02.
- Now (`elite-four.ts`, `summit.ts`): League floors 3 to 6 are one ladder room each with an Elite Four member, floor 7 is the Champion alone; Summit floor 4 is one room with the legend.
- Wanted:
  - **Summit**: a long, wide staircase climbs to the legend's room.
  - **Elite Four**: one floor. The four members' rooms are on it, each joined to the next by a wide staircase, in the manner of the League in the genre's third generation games. Beating a member opens the staircase onward.
  - **Champion**: a staircase to the Champion's room, shorter than the Summit's and longer than the ones between Elite Four rooms.
- Length order: Summit > Champion > between Elite Four rooms.
- Floor count and indices change for League and Summit runs. Check `src/model/dungeon-record.ts`: a run stored mid-League or mid-Summit must still load and land somewhere sensible, without a backfill of stored rows (memory: no refactor migrations). Write how in the outcome.
- Render samples first (memory: puzzles follow mainline, render samples first): `pnpm puzzles:render` or a floor render, shown to the maintainer before landing.

## Acceptance

- [x] Summit: the legend floor is reached by a staircase of at least N cells (N agreed from the renders), walkable, drawn wide.
- [x] League: the four member rooms on one floor, in order, each staircase closed until the member before is beaten; the Champion's staircase after the fourth.
- [x] Staircase lengths keep the order Summit > Champion > Elite Four links; a test checks it.
- [x] A run stored on an old League or Summit floor index loads and puts the player on the matching new floor; a test covers it.
- [x] Changed floor digests listed in the outcome; no other kind's digest changes.
- [ ] Renders approved by the maintainer.
- [x] Typecheck and oxlint on touched files pass.
