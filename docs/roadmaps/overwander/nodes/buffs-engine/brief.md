---
id: buffs-engine
title: Buff engine, with stat stages on it
status: todo
priority: should
type: feature
outline: true
milestone: later
size: L
risk: high
added: 2026-12-20
provides: [battle-buffs]
depends_on:
  - on: buff-model
    kind: hard
    why: Builds the design approved at that gate
---

# Buff engine, with stat stages on it

Build the buff model from `contracts/battle-buffs.md` in the engine and move stat stages onto it, so stages wear off unless renewed and a counter-stage cancels them. Signature calls to `addStage` keep working through the same primitive. Refine into a full brief once the design is approved.
