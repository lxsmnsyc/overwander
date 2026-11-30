---
id: puzzle-pads-wing
title: Warp pads as a wing of sealed rooms
status: done
priority: could
type: feature
outline: false
milestone: later
size: M
spike: false
gate: false
added: 2026-11-29
risk: low
spent: 218710
verify: pnpm exec vitest run test/overworld/dungeon/puzzles/pads
owns:
  - src/overworld/dungeon/puzzles/pads.ts src/canvas/dungeon/painters/pads.ts test/overworld/dungeon/puzzles/pads*
shared:
  - src/data/overworld/dungeon-floors.ts
provides: []
depends_on:
  - on: puzzle-groundwork
    kind: hard
    why: Builds on its size ranges, floor-level layout, tree builders and render tool
---

# Warp pads as a wing of sealed rooms

## Goal

Silph Co. pads. The theme becomes floor-level: sealed rooms with no corridors between them, joined only by pads. The rooms form a tree from the entry room; each room holds one or more pads, and exactly one leaf pad reaches the stairs room. Every other pad leads to a dead end (a stash, horde or trainer room) or back. Rooms are big enough to walk between pads.

## Context

- Source: [dungeon-puzzles.md](../../../../strategy/dungeon-puzzles.md), "What was wrong with the first set", "Direction" and the mainline list. Contract: [dungeon-puzzle](../../contracts/dungeon-puzzle.md) v5.
- Before any code lands, run `pnpm puzzles:render` on sample seeds at depths 0, 3 and 7 and show the PNGs to the maintainer; the node waits for their go on the layouts.
- Skills: `ts-style`, `world-generation`, `plain-writing`.

## Acceptance

- [ ] Exactly one pad leads into the stairs room's tree branch; at least two dead-end branches per floor, each ending in a stash, horde or trainer room or leading back.
- [ ] The shortest way uses at least 3 pads from depth 3.
- [ ] No reachable state is cut off from both doorways (from either doorway), and the theme passes `expectPuzzleContract` over 200 seeds per depth 0 to 7.
- [ ] Renders shown and approved by the maintainer.
- [ ] Typecheck and oxlint on touched files pass; the theme's tests pass.
