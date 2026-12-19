---
id: buff-model
title: Design the buff model
status: todo
priority: should
type: spike
outline: false
milestone: later
size: M
risk: medium
spike: true
gate: true
added: 2026-12-20
owns:
  - contracts/battle-buffs.md
  - nodes/buff-model/**
shared: []
provides: []
depends_on: []
---

# Design the buff model

## Goal

Draft the `battle-buffs` contract: one model for every timed effect on a unit or a side (stat stages, statuses, protections, hazards), built for a real-time fight instead of mainline turns. The maintainer approves its Design section before anything is built.

## Context

- The maintainer's direction (2026-12-20): pokemon place buffs, either tied to a move or general. A buff is stackable (additive or multiplicative), non-stackable, temporary, or non-renewable (Protect). Stat stages stop being permanent for the whole fight: they wear off unless a counter-stage cancels them. Entry hazards and statuses that scale (poison) fit the same model.
- Why stages change: in the mainline, a switch clears stages, which keeps setup in check. In a real-time fight nobody has to switch, so permanent stages snowball.
- What exists: stages through `addStage` and `resetStages` on `Unit` ([src/battle/unit.ts](../../../../../src/battle/unit.ts) line 1027); about 60 statuses in `src/battle/status/` built by `status/__create.ts`; side conditions in `src/battle/mechanics/side-conditions.ts`; hazards as moves (`stealth-rock.ts`, `toxic-spikes.ts`, `rapid-spin.ts`, `defog.ts`, `court-change.ts`); durations in `turns(n)` (`turn-durations` skill); Toxic already scales.
- Signatures call `addStage` 58 times, `heal` 42 times and `addStatus` 21 times (rebalance-move-audit's count). The model should let those calls keep working through the same primitives.
- Fight length after the health change: [battle-pace](../battle-pace/brief.md) outcome, if done. Durations are written in turns either way.
- Contract template: `templates/contract.md` of the parallel-roadmap skill. Set `audience: public`, `defined_by: buffs-engine`.

## Steps

- [ ] Inventory: every stage effect, status, protection, screen and hazard in the engine, grouped by how it stacks and how long it lasts today.
- [ ] Draft the Design section: the buff kinds and their rules (stacking mode, duration, refresh, renewal, counter-stages, what a switch clears), one line per kind with an example move or ability, the mainline behaviour it follows or departs from, why each field exists, and what is left out.
- [ ] Draft the Interface: the buff record, how a move or ability places one, how stacking resolves into a stat, and the events it emits.
- [ ] A migration table: each existing stage, status, screen and hazard, and the buff kind it becomes.
- [ ] Propose the split of the build into nodes (the orchestrator refines buffs-engine, buffs-statuses and buffs-hazards from it).

## Acceptance

- [ ] `contracts/battle-buffs.md` has a Design, an Interface and the migration table.
- [ ] The maintainer has approved the Design (the gate), and `approved:` is set.

## Sizing

M: research and one document, no code.
