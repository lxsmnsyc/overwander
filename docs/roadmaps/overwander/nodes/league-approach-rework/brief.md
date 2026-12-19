---
id: league-approach-rework
title: League and Summit stairs climb
status: done
priority: must
type: feature
outline: false
milestone: later
size: L
spike: false
gate: false
added: 2026-12-03
risk: low
verify: pnpm exec vitest run
owns:
  - src/overworld/dungeon/approach* src/data/overworld/dungeon-approaches.ts src/canvas/dungeon/
shared: []
provides: []
depends_on:
  - on: dungeon-game-ui-check
    kind: hard
    why: Builds on what the game-UI check found
---

# League and Summit stairs climb

## Goal

The grand approaches (`dungeon-grand-approaches`) are flat: the flights are step marks painted on one level, so nothing climbs. The Elite Four links are too short, the floor's entrance sits oddly in a corner beside the first flight, and the carpet is one cell wide.

## Context

- Source: the maintainer, 2026-12-03: "why didn't you consider terrain elevation? I thought saying 'staircase' would be obvious" (memory: staircase means elevation).
- The board already draws terrace levels and cliffs (`terraces` skill); the dungeon floor has levels from the ledge theme.

## Acceptance

- [x] Every flight climbs: each step row is a terrace level higher than the one below, so each hall stands higher than the last and the Champion and the legend stand highest. The flight's sides are cliff faces, drawn in both renderers.
- [x] Lengths: Elite Four links at least 10 cells, the Champion's longer, the Summit's longest; a test keeps the order.
- [x] The League floor is entered from the south end of the first hall, centred on the carpet, walking north; no wall stair in a corner beside a flight.
- [x] The carpet is 3 cells wide and runs from the entrance up each flight to each member and the Champion.
- [x] Seals, member sight, legacy run mapping and the hall looks keep working; their tests pass.
- [ ] Renders in the real game with its UI at phone and desktop, shown to the maintainer before landing (taken and viewed by the worker; not yet shown to the maintainer).
