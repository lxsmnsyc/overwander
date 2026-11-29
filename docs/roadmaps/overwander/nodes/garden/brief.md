---
id: garden
title: Garden
status: todo
priority: could
type: story
outline: false
milestone: later
size: L
spike: false
gate: false
owns: []
shared: []
provides: []
depends_on: []
---

# Garden

## Goal

Each player gets a private patch of 4 plots where berries from their bag grow in real time. A planted berry ripens on a clock read off its planting time, a ripe plot yields 2 to 5 berries and wilts a day later. Watering at each stage raises the yield, and Mulch speeds growth or delays wilting. Both are optional, so a player who only plants and picks still gets a harvest.

The garden ships as one feature on `feat/garden`: the rules and server first (garden-core), then the screen (garden-ui). Neither is useful to players alone.

## Context

- Source: `docs/todo.md`, Player systems, Garden (removed, see git history).
- Decisions taken for this brief (the maintainer can overrule them at review):
  - The garden is not on the map. It opens from the shell's menu, so nothing is placed on the ground and world generation is untouched.
  - Any berry in the bag can be planted, one per plot, and it is spent from the stack.
  - Growth time follows the berry's band in [berry-pool.yaml](../../../../../src/data/overworld/berry-pool.yaml): base berries ripen fastest, rare ones slowest (garden-core picks the hours and writes them in one table).
  - Two Mulches, as in Gen 4: Growth Mulch (ripens sooner, wilts sooner) and Damp Mulch (ripens later, wilts later). Sold by the vendor that carries medicine.

## Acceptance

- [ ] A player plants a berry, waters it, picks the ripe plot and finds 2 to 5 of that berry in the bag; an unpicked plot wilts a day after ripening and yields nothing.
- [ ] Every child is done and the story pull request into `main` passes `pnpm test`, `pnpm test:db`, `pnpm typecheck` and oxlint.

## Sizing

Story: the feature as a whole. garden-core is L, garden-ui is M.
