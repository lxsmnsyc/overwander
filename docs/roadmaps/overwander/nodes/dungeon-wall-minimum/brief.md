---
id: dungeon-wall-minimum
title: Wall blocks at least 3x3
status: todo
priority: should
type: bug
outline: false
milestone: later
size: S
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

# Wall blocks at least 3x3

## Goal

A 2x2 block of wall draws as a pyramid on the mesh: the corner heights meet in the middle with no flat top.

## Context

- Source: the maintainer's play review of the dungeon batch (2026-12-02).


## Acceptance

- [ ] Generation never leaves a wall block narrower than 3 cells in either direction; a 2-wide strip is filled or opened.
- [ ] A test over 30 seeds per depth finds no wall component under 3x3.
- [ ] Only floor digests that had such blocks change, listed in the outcome.
- [ ] Typecheck and oxlint on touched files pass.
