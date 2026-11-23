---
id: johto-move-gaps
title: Close the Johto move gaps
status: todo
priority: could
type: feature
outline: false
milestone: later
size: M
spike: false
gate: false
verify: pnpm exec vitest run test/battle/moves
owns:
  - src/battle/moves/sketch.ts
  - src/battle/moves/beat-up.ts
  - src/battle/moves/hidden-power.ts
  - src/battle/moves/variable-power.ts
  - test/battle/moves/**
shared:
  - src/server/battles.ts
  - src/data/moves/battle/gen-2/*.yaml
  - src/components/battle/**
provides: []
depends_on: []
---

# Close the Johto move gaps

## Goal

Four moves that are still short of the mainline: Sketch keeps what it drew in fights between players too; Beat Up reads each member's Attack; Hidden Power gets its power from the genes; Present and Magnitude can be read off a move card before they are thrown.

## Context

- Source: `docs/todo.md`, Engine gaps in Johto moves (removed, see git history). All four gaps still stand at `deb76973a`:
  - Sketch: [sketch.ts](../../../../../src/battle/moves/sketch.ts) sets `unit.sketched`; `settleSketch` only runs when the fight is not a duel (`versus ? undefined : ...`, [src/server/battles.ts](../../../../../src/server/battles.ts) line 313). The raid path reports it ([overworld/raid/battle.ts](../../../../../src/overworld/raid/battle.ts) line 297).
  - Beat Up: [beat-up.ts](../../../../../src/battle/moves/beat-up.ts) only counts strikers (`beatUpStrikes`); the hits use the user's own Attack, `power: 10` in [encore-to-beat-up.yaml](../../../../../src/data/moves/battle/gen-2/encore-to-beat-up.yaml).
  - Hidden Power: [hidden-power.ts](../../../../../src/battle/moves/hidden-power.ts) sets the type from the genes; the YAML fixes `power: 60`.
  - Present and Magnitude: powers rolled per cast in [variable-power.ts](../../../../../src/battle/moves/variable-power.ts) (`PRESENT_POWERS`, `magnitudePower`, line 191); no card text states the odds.
- Skills: `move-visuals` only if a visual changes, `registry-descriptions`, `turn-durations` not needed, `ts-style`.

## Steps

- [ ] Beat Up: each strike takes the Attack of the member striking (base Attack, as the mainline's Gen 5 and later), in the order the party stands, with the hit count unchanged.
- [ ] Hidden Power: power from the genes' second bits (30 to 70, the Gen 2 to 5 formula) alongside the type; update the registered power to the range the card shows.
- [ ] Present and Magnitude: the move card states the odds (Present 40, 80 and 120 power and a heal; Magnitude 10 to 150), read from the same tables the roll uses.
- [ ] Sketch in duels: a drawn move survives a fight between players, subject to the question below.
- [ ] A test per move against real engine state.

## Acceptance

- [ ] `pnpm exec vitest run test/battle/moves` covers each of the four and passes.
- [ ] The card text for Present and Magnitude is derived from their tables (a test changes the table and the text follows).
- [ ] Fast check passes: `pnpm typecheck && rtk proxy pnpm exec oxlint src test` (read the exit code).

## Sizing

M: four independent small changes in the same folder (about 6 files); the duel part touches a server settle path.

## Notes for the worker

- Questions for the maintainer, with the defaults above: Hidden Power power (variable 30 to 70, or stay at 60); whether a Sketch kept from a duel is allowed (it makes a loss or a win rewrite a catch, so it was excluded; a stored record must stay valid, see `settleSketch`); what Beat Up should read (Gen 2 to 4 used level and base Attack).
- The four can ship in order; if the duel question is unanswered, build the other three and leave Sketch.
