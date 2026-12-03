---
id: dungeon-wall-corner
title: Wall corners show no ground
status: active
priority: must
type: bug
outline: false
milestone: later
size: S
spike: false
gate: false
added: 2026-12-03
risk: low
verify: pnpm exec vitest run
owns:
  - src/canvas/overworld/terrain-cell.ts src/canvas/overworld/terrain-tiles.ts src/canvas/dungeon/skins/
shared: []
provides: []
depends_on: []
---

# Wall corners show no ground

## Goal

Since `dungeon-wall-minimum` the wall faces are rock to the top, but the corner of an L-shaped wall still shows a small patch of the ground texture.

## Context

- Source: the maintainer, 2026-12-03.
- `dungeon-wall-minimum` dropped the inside-corner piece on the laid-back board and cut the lip rows with `Terrain.wall`; the outside and inside corners of the rim, and the per-kind skins from `dungeon-kind-looks` (cut into the same thirteen tiles), are where to look.

## Acceptance

- [ ] Inside and outside corners of walls show only wall art on every dungeon kind and terrain, in both renderers, at desktop and phone.
- [ ] Before and after zoomed renders of each corner shape, checked in the real game with its UI (dungeon-game-ui-check).
- [ ] A test on the cell layers of both corner shapes.
- [ ] No floor digest changes.
