---
id: buffs-hazards
title: Entry hazards as buffs
status: todo
priority: should
type: feature
outline: true
milestone: later
size: M
risk: medium
added: 2026-12-20
depends_on:
  - on: buffs-engine
    kind: hard
    why: Moves the side conditions onto the engine it builds
---

# Entry hazards as buffs

Move entry hazards and side conditions (`src/battle/mechanics/side-conditions.ts`, Stealth Rock, Spikes, Toxic Spikes, Sticky Web and their removers) onto the buff engine, with the stacking and scaling rules from `contracts/battle-buffs.md`.
