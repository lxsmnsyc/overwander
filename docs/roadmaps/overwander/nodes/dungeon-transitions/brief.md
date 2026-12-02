---
id: dungeon-transitions
title: Transition screens into dungeons and between floors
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
  - src/components/overworld/dungeon/ src/canvas/dungeon/
shared: []
provides: []
depends_on: []
---

# Transition screens into dungeons and between floors

## Goal

Entering a dungeon and taking the stairs cut straight to the next floor. They need a transition screen.

## Context

- Source: the maintainer's play review of the dungeon batch (2026-12-02).
- Mock it on the Field Kit canvas first (memory: approved boards are the spec).

## Acceptance

- [ ] Entering shows a full-screen transition with the dungeon's name and kind before the first floor; taking stairs shows the floor number going to the next.
- [ ] The transition covers the floor's load, so no half-drawn floor shows.
- [ ] Reduce motion swaps the animation for a fade.
- [ ] A mockup approved by the maintainer before it is built.
- [ ] Typecheck and oxlint on touched files pass.
