---
id: dungeon-kind-looks
title: Each dungeon kind has its own look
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
verify: pnpm exec vitest run test/overworld/dungeon test/canvas
owns:
  - src/canvas/dungeon/ src/overworld/dungeon/kinds/ src/data/overworld/dungeon-floors.ts
shared: []
provides: []
depends_on:
  - on: dungeon-wall-minimum
    kind: soft
    why: The wall texture fix comes first, so each new look starts from clean wall faces
  - on: dungeon-wall-stairs
    kind: soft
    why: Each look draws its own stair in the wall
---

# Each dungeon kind has its own look

## Goal

Every dungeon is drawn as a cave today, the League's Elite Four and Champion rooms included. Each kind gets a look of its own, and the League's rooms read as grand halls.

## Context

- Source: the maintainer's play review, 2026-12-02.
- Kinds: `elite-four` (League), `summit`, `lair`, `trail`, `stair` (Endless Stair), `frontier`, `hideout`.
- A first proposal to start from, for the maintainer to change: League as a hall of polished stone and carpet, each member's room in their type's colours; Summit as a mountain path in snow and rock; Lair as a ruined shrine; Trail as forest and grass paths; Endless Stair as a tower of worked stone; Frontier as a facility of clean panels; Hideout as a base of metal floors. Caves stay for the depths that are caves.
- Settle the art route first (memory: confirm the art route): a mockup per kind on the Field Kit canvas, approved, before building. Original art in the board's tile style, not copied from any game.
- A look covers floor, wall faces and tops, the wall stair, lighting (the dark theme's lamp included) and the backdrop past the floor's edge.

## Acceptance

- [ ] One mockup per kind, approved by the maintainer.
- [x] Each kind draws its own floor, walls, stairs and backdrop in both renderers; puzzle pieces stay readable on every look.
- [x] The League's member rooms take their member's type colour.
- [ ] Renders of one floor per kind shown to the maintainer before landing.
- [x] No floor digest changes: this is drawing only.
- [x] Typecheck and oxlint on touched files pass.
