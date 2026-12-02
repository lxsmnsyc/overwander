---
id: npc-battle-no-dismiss
title: An NPC battle prompt cannot be dismissed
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
  - src/components/overworld/dungeon/flows.ts
shared: []
provides: []
depends_on: []
---

# An NPC battle prompt cannot be dismissed

## Goal

The dialog before a trainer battle in a dungeon can be dismissed, so the player walks past a trainer who has spotted them.

## Context

- Source: the maintainer's play review of the dungeon batch (2026-12-02).
- See the `dialog-layout` skill: a dialog has one way out; this one has none by design, so say so in its code.

## Acceptance

- [ ] A trainer's challenge has no way out but the fight: no close button, Escape or outside press dismisses it.
- [ ] Sweep other forced dialogs (gym leaders, Elite Four, stops) for the same and list them in the outcome.
- [ ] Typecheck and oxlint on touched files pass.
