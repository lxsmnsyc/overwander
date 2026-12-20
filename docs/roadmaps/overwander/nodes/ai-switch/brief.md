---
id: ai-switch
title: Switch, a move every pokemon knows, and no cooldown on Attack or Switch
status: done
priority: must
type: feature
outline: false
milestone: later
size: M
risk: medium
spike: false
gate: false
added: 2026-12-20
spent: 215187
verify: pnpm exec vitest run test/battle/moves/switch.test.ts test/battle/ai
owns:
  - src/battle/moves/switch.ts
  - src/battle/moves/attack.ts
  - test/battle/moves/attack.test.ts
  - test/battle/moves/switch.test.ts
  - test/battle/ai/switch.test.ts
shared:
  - src/data/ids/moves.ts
  - src/data/moves/battle/gen-1/engine.yaml
  - src/data/text/en/moves/gen-1/engine.yaml
  - src/data/text/ja/moves/gen-1/engine.yaml
  - src/data/text/es/moves/gen-1/engine.yaml
  - src/battle/moves/index.ts
  - src/battle/moves/switch-out.ts
  - src/battle/moves/sketch.ts
  - src/battle/moves/metronome.ts
  - src/battle/moves/assist.ts
  - src/battle/moves/mimic.ts
  - src/battle/moves/encore.ts
  - src/battle/moves/mirror-move.ts
  - src/battle/moves/last-resort.ts
  - src/battle/moves/spite.ts
  - src/battle/moves/sleeping-moves.ts
  - src/battle/mechanics/move/moves.ts
  - src/battle/mechanics/move/cooldown.ts
  - src/battle/ai/**
  - src/components/battle/battle-view/unit-reading.ts
  - test/sim/ai.sim.ts
  - docs/mechanics/battles.md
  - docs/engine/ai.md
provides: []
depends_on:
  - on: ai-order-pace
    kind: hard
    why: Both change how the trainer gives orders in src/battle/ai/trainer.ts; the switch is scored and ordered under the new one-order-per-pace loop
---

# Switch, a move every pokemon knows, and no cooldown on Attack or Switch

## Goal

Every unit is fielded knowing **Switch**, a built-in move like Attack: it takes no move slot, nobody learns it, and casting it walks the unit off and a benched teammate on. The trainer AI scores it against the unit's real moves, so a unit in a bad spot (a losing type matchup, low health with a healthy bench, a status that keeps hurting) is swapped out instead of fighting on. Players still give no orders: the trainer is the one choosing.

## Context

- Decided by the maintainer on 2026-12-20: a "natural, special move like Attack" that the trainer can order. Pacing is being tried first (this node and ai-order-pace) before the health and buff rework (battle-pace and after).
- Attack is the model to copy: id `Moves.Attack = 100002` in [src/data/ids/moves.ts](../../../../../src/data/ids/moves.ts) (engine moves live past 100000; take the next free one), data in `src/data/moves/battle/gen-1/engine.yaml`, text in `src/data/text/<locale>/moves/gen-1/engine.yaml`, the grant on `TeamAddUnit` in [src/battle/moves/attack.ts](../../../../../src/battle/moves/attack.ts), kept out of the slot count in `countMoves` and `UnitAddMove` in [src/battle/mechanics/move/moves.ts](../../../../../src/battle/mechanics/move/moves.ts). Nine call-a-move files exclude Attack by name (Sketch, Metronome, Assist, Mimic, Encore, Mirror Move, Last Resort, Spite, sleeping moves); Switch takes the same exclusions.
- The swap itself exists: the self-switch moves in [src/battle/moves/switch-out.ts](../../../../../src/battle/moves/switch-out.ts) pick the teammate with `getReplacement` (`checkTeamUnit`, refused when either end is trapped), and the walk is `SWITCHING_SPAN` (1000 ms) in `status/switching.ts`. Reuse these, do not write a second swap. Pursuit and anything else listening to `UnitSwitch` should just work.
- AI scoring: [src/battle/ai/](../../../../../src/battle/ai/) (`choose-move.ts`, `role-score.ts`, `score.ts`, `rating.ts`). `docs/engine/ai.md` describes the scoring.
- Decided by the maintainer on 2026-12-20: **Attack and Switch have no cooldown.** The trainer's order pace (one order per 250 ms, ai-order-pace) and the cast itself already ration them, and a cooldown on either only stops a pokemon from doing the one thing left to it. What keeps them rare is the AI's scoring: Attack stays below every real move (as today), and Switch scores only in the situations listed in Steps, below everything otherwise. Today Attack has PP 180, about a one-second cooldown (`engine.yaml`; `CheckUnitMoveCooldown` in [src/battle/mechanics/move/cooldown.ts](../../../../../src/battle/mechanics/move/cooldown.ts)).
- Switch is category Status, targets the user, and has **priority +4** (decided 2026-12-20): a 40-frame windup (about 0.67 s) instead of 104, then the 1-second walk, so a pokemon can still get out before a hit it sees coming, the way a mainline switch goes before moves.

## Steps

- [ ] No cooldown for Attack and Switch: answer `CheckUnitMoveCooldown` with zero for both (keep a PP in the YAML if the loader requires one, and say in its comment that it is unused). Update what states Attack's cooldown: the doc comment in `attack.ts`, the comment in `engine.yaml`, and `docs/mechanics/battles.md` (line 80, "back about once a second").
- [ ] `Moves.Switch`, its data and its en, ja and es name and description (`data-yaml`, `registry-descriptions`; the official term is the mainline's switch command: ja 「いれかえ」, es "Cambiar").
- [ ] `src/battle/moves/switch.ts`: granted to every unit like Attack, takes no slot, swaps through `switch-out.ts`. Refused (not castable, scored useless) with nobody on the bench or while trapped.
- [ ] The call-a-move exclusions and anything else that names Attack as "not a real move", unless the reason does not apply to a switch.
- [ ] AI: score Switch from what the unit faces and what the bench offers: the foe's threat to this unit versus to the replacement (types and the foe's known moves), the unit's health share versus the replacement's, harmful statuses and conditions a switch clears (Toxic, Leech Seed, Curse, Perish Song, Yawn, lowered stages), and a lock into a useless move (Choice, Encore). Never worth it when the unit has a ready knockout or is boosted. With no cooldown, nothing but the score stops a back-and-forth: a unit that switched in within the last few seconds scores Switch as useless, and so does the unit that just left (score it on the pair, not only the caster). Otherwise Switch scores below Attack.
- [ ] The battle view shows or hides Switch the way it treats Attack (`unit-reading.ts`).
- [ ] `test/sim/ai.sim.ts` reports switch casts per battle and the longest run of back-and-forth switches.
- [ ] `docs/mechanics/battles.md` (a paragraph beside the one on switching) and `docs/engine/ai.md`.

## Acceptance

- [ ] `test/battle/moves/attack.test.ts`: Attack is castable again as soon as its cast ends, at any Speed; real moves keep their cooldowns.
- [ ] `test/battle/moves/switch.test.ts`: Switch has no cooldown; every fielded unit knows Switch without losing a slot; casting it swaps with the teammate `getReplacement` picks; it is refused with an empty bench and while trapped; Pursuit catches it; Metronome, Assist, Sketch and Mimic never produce it.
- [ ] `test/battle/ai/switch.test.ts`: a unit facing a foe whose moves are super effective on it, with a bench member that resists them, switches; the same unit with a ready knockout does not; a lone unit never scores Switch above Attack.
- [ ] `pnpm ai:sim` (3v3, level 50) shows switches happening, no unit switching more than twice in 10 seconds, and no rise in timeouts. Record the numbers in the outcome.
- [ ] `pnpm exec vitest run test/battle` passes; snapshots that change because units now switch are updated and listed in the outcome.
- [ ] Fast check passes: `pnpm typecheck && rtk proxy pnpm exec oxlint src test` (read the exit code).

## Sizing

M: one new move on existing switch machinery; the scoring is the uncertain part.

## Notes for the worker

- Read [src/battle/CLAUDE.md](../../../../../src/battle/CLAUDE.md) and follow `ts-style`. Build battles with `test/battle/harness.ts`.
- Switch's windup is priority +4, decided by the maintainer. Do not change it.
- Raids: a boss has no bench, so it never switches. Raid allies may.
