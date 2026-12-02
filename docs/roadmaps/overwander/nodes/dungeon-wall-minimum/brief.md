---
id: dungeon-wall-minimum
title: Dungeon walls at least 3x3, with clean side texture
status: active
priority: should
type: bug
outline: false
milestone: later
size: M
spike: false
gate: false
added: 2026-12-02
risk: low
verify: pnpm exec vitest run
owns:
  - src/overworld/dungeon/layout.ts src/canvas/dungeon/
shared: []
provides: []
depends_on: []
---

# Dungeon walls at least 3x3, with clean side texture

## Goal

A 2x2 block of wall draws as a pyramid on the mesh: the corner heights meet in the middle with no flat top.

The wall's sides are also textured with the edge rows meant for the top of the tile. On grass terrain the grassy lip shows on the wall face instead of only along its top edge.

## Context

- Source: the maintainer's play review of the dungeon batch (2026-12-02).


## Acceptance

- [x] Generation never leaves a wall block narrower than 3 cells in either direction; a 2-wide strip is filled or opened.
- [x] A test over 30 seeds per depth finds no wall component under 3x3.
- [x] Only floor digests that had such blocks change, listed in the outcome.
- [x] A wall's side faces sample only the wall rows of the tile; the top edge (grass lip, sand rim, snow cap) is drawn on the wall's top and its rim alone, on every dungeon terrain.
- [x] Before and after renders of a grass, sand, cave and ice floor shown to the maintainer.
- [x] Typecheck and oxlint on touched files pass.
