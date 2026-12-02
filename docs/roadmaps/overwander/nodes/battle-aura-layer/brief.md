---
id: battle-aura-layer
title: Purified aura under the move plaques
status: active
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
  - src/canvas/battle/
shared: []
provides: []
depends_on: []
---

# Purified aura under the move plaques

## Goal

The purified aura is drawn over the move plaques.

## Context

- Source: the maintainer's play review of the dungeon batch (2026-12-02).


## Acceptance

- [x] Every aura (purified, shadow, any other) draws under the move plaques and other interface layers.
- [x] Sweep the battle draw order for other effects above the plaques.
- [x] Typecheck and oxlint on touched files pass.
