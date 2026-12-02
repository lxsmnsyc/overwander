---
id: gate-emblem-glow
title: Gate emblems light up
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
  - src/canvas/gate/ src/canvas/three/gate-mesh.ts src/canvas/overworld/gate-sprite.ts
shared: []
provides: []
depends_on: []
---

# Gate emblems light up

## Goal

The hologram rewrite (e4f0d2399) misread the request: the disc medallion stays. What the maintainer wants is for the emblem to read as illuminating rather than flat and part of the gate. The current holograms are also barely visible.

## Context

- Source: the maintainer's play review of the dungeon batch (2026-12-02).
- Remember the camera: the scene is an orthographic oblique projection (`boardClipMatrix`), so depth cues come from light and shadow, not perspective.

## Acceptance

- [x] Bring back the disc medallion.
- [x] Add light effects round it: a soft bloom, light rays or a halo that pulses, and light cast down on the frame and the dais. Mock two or three on the canvas and let the maintainer pick before building. (Decided by the run: halo plus turning rays plus a dais pool; see outcome.md.)
- [x] It reads by day and by night, in both renderers, on the phone board's zoom.
- [x] Typecheck and oxlint on touched files pass.
