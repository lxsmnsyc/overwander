---
id: puzzle-ledges-rework
title: Ledge rooms that are a puzzle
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
verify: pnpm exec vitest run
owns:
  - src/overworld/dungeon/puzzles/ledges*
shared: []
provides: []
depends_on: []
---

# Ledge rooms that are a puzzle

## Goal

The ledge room is barely a puzzle: the way through is obvious.

## Context

- Source: the maintainer's play review of the dungeon batch (2026-12-02).
- Use the render tool from puzzle-groundwork (`pnpm puzzles:render`).

## Acceptance

- [x] A ledge room forces at least one wrong-looking drop (a ledge that leads away first) and has a dead-end drop that costs a walk back.
- [x] The solver's shortest way is at least twice the straight distance on every sampled seed.
- [ ] Renders shown and approved before landing (memory: puzzles follow mainline, render samples first).
- [x] Typecheck and oxlint on touched files pass.
