---
id: elite-four-rooms
title: Elite Four rooms hold only their member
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
  - src/overworld/dungeon/kinds/elite-four.ts
shared: []
provides: []
depends_on: []
---

# Elite Four rooms hold only their member

## Goal

Ace Trainers stand in the Elite Four's rooms.

## Context

- Source: the maintainer's play review of the dungeon batch (2026-12-02).


## Acceptance

- [ ] Each Elite Four and Champion room holds only its member; filler trainers stand only on the floors leading to them, if anywhere.
- [ ] A test over every League gate seed checks it.
- [ ] Typecheck and oxlint on touched files pass.
