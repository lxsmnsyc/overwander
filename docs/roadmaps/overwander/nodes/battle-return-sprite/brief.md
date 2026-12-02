---
id: battle-return-sprite
title: After a battle the player keeps their own sprite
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
  - src/components/overworld/dungeon/ src/canvas/dungeon/
shared: []
provides: []
depends_on: []
---

# After a battle the player keeps their own sprite

## Goal

When a battle in a dungeon ends, the player is drawn as the default Red sprite even when another charset is equipped.

## Context

- Source: the maintainer's play review of the dungeon batch (2026-12-02).
- The overworld reads the charset from the profile in `board.tsx` (`watchProfile`); the dungeon floor likely starts from `DEFAULT_CHARSET` and never reads it.

## Acceptance

- [x] The walker is drawn in the equipped charset after every battle, in dungeons and on the overworld.
- [x] Sweep every place that draws the player after a scene change (battle end, floor change, run end) for the same default.
- [x] Typecheck and oxlint on touched files pass.
