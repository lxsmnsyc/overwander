---
id: buffs-statuses
title: Statuses and protections as buffs
status: todo
priority: should
type: feature
outline: true
milestone: later
size: L
risk: high
added: 2026-12-20
depends_on:
  - on: buffs-engine
    kind: hard
    why: Moves the statuses onto the engine it builds
---

# Statuses and protections as buffs

Move the statuses in `src/battle/status/` onto the buff engine: scaling statuses (poison and the like), non-renewable protections (Protect and its family), screens. Refine from the migration table in `contracts/battle-buffs.md`.
