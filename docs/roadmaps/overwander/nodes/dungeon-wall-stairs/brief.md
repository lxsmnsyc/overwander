---
id: dungeon-wall-stairs
title: Floor exits as stairs set into the wall
status: active
priority: should
type: feature
outline: false
milestone: later
size: M
spike: false
gate: false
added: 2026-12-02
risk: low
verify: pnpm exec vitest run test/overworld/dungeon
owns:
  - src/canvas/dungeon/ src/overworld/dungeon/layout.ts
shared:
  - test/overworld/dungeon/floor-digests.test.ts
provides: []
depends_on:
  - on: dungeon-wall-minimum
    kind: soft
    why: Both change how walls are generated and drawn; land the wall shapes first
---

# Floor exits as stairs set into the wall

## Goal

A floor's way up and way down are drawn as a stair cut into a wall, climbing into it or going down into it, the way caves in the genre's 4th and 5th generation handheld games do. Today they are tiles on open floor.

## Context

- Source: the maintainer's play review, 2026-12-02.
- Placement changes floor generation: the stairs cell must sit against a wall face the player can walk up to from the floor side, on every theme and puzzle room.
- Settle the art route first (memory: confirm the art route): mock the up and down stair in the board's own tile style and get the maintainer's pick before building. Our own drawing, not copied tiles.

## Acceptance

- [x] Mockups of the up and down wall stair, by day and in the dark theme (pick decided by the run, not yet approved by the maintainer).
- [x] Generation puts every floor's stairs against a south-facing wall (the face the camera sees), reachable from the floor; a test over 30 seeds per depth and every theme checks it, puzzles' shortest ways included.
- [x] Both renderers draw the stair in the wall, with the wall texture continuing round it.
- [x] Changed floor digests listed in the outcome.
- [x] Typecheck and oxlint on touched files pass.
