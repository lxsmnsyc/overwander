---
id: battle-countdown-scene
title: The battle scene shows during the countdown
status: active
priority: must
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
  - src/components/battle/battle-view/Countdown.tsx src/canvas/battle/
shared: []
provides: []
depends_on: []
---

# The battle scene shows during the countdown

## Goal

During the countdown before a battle none of the sprites or the floor tiles are drawn.

## Context

- Source: the maintainer's play review of the dungeon batch (2026-12-02).


## Acceptance

- [x] The field, its tiles and every unit are drawn behind the countdown.
- [ ] A test or recording shows a frame mid-countdown.
- [x] Typecheck and oxlint on touched files pass.
