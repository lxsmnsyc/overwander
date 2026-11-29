---
id: dungeon-companion-trail
title: Companion Trail
status: done
spent: 605831
priority: could
type: feature
outline: false
milestone: later
size: L
spike: false
gate: false
verify: pnpm exec vitest run test/overworld/dungeon/trail && pnpm test:db test/db/dungeon-trail
exclusive: [db-container]
owns:
  - src/overworld/dungeon/kinds/trail.ts
  - src/data/overworld/dungeon-trail.ts
  - src/server/dungeon-trail.ts
  - src/overworld/npcs/partners/**
  - test/overworld/dungeon/trail/**
  - test/db/dungeon-trail*
shared:
  - src/overworld/raid/battle.ts
  - src/overworld/stop/battle.ts
  - src/data/text/*/dungeon.yaml
provides: []
depends_on:
  - on: dungeon-gate-states
    kind: hard
    why: A kind ships only once its gate shows cleared and locked, never a beam on a cleared gate
  - on: dungeon-walking
    kind: hard
    why: Needs the floor layer end to end
  - on: dungeon-board
    kind: hard
    why: Draws the partner walking beside the player
  - on: dungeon-fights
    kind: behavior
    via: dungeon-run
  - on: dungeon-entrances
    kind: behavior
    via: dungeon-run
---

# Companion Trail

## Goal

The easy kind, after the DPPt partners. A partner NPC meets the player at the entrance and walks the trail. Every fight is a double battle with the partner's pokemon on the player's side, driven by the AI. The partner heals the player's party after every other fight, and gives their gift at the exit on the first clear. Later clears pay a little gold.

## Context

- Source: [dungeons.md](../../../../strategy/dungeons.md), "Decided" (the Companion Trail, with the partner table) and "Gold" (2,500 to 7,500 per trainer, 45k to 75k a run), batch 7. Floors carry no puzzles: the trail uses `ladderFloor` or the corridor plan with the `Plain` theme.
- AI on the player's side: raids put several teams on one side with `fieldTeams` and `PLAYER_ALLIANCE` ([src/overworld/raid/battle.ts](../../../../../src/overworld/raid/battle.ts)), and the trainer builder `createTrainerBattle` ([stop/battle.ts](../../../../../src/overworld/stop/battle.ts)) fields one team a side. This node asks the fights builder for an `allies` team and checks the engine puts an AI-driven ally in a double battle against NPC trainers (singles are the stop default). Read [src/battle/CLAUDE.md](../../../../../src/battle/CLAUDE.md).
- NPCs are one folder under `src/overworld/npcs` ([action-forms](../../../../../.agents/skills/action-forms/SKILL.md)). The five partners: Cheryl (Chansey, Forest, Lucky Egg), Mira (Kadabra, Cave, Twisted Spoon), Riley (Lucario, Island, a Riolu egg), Buck (Claydol, Volcano, Flame Orb), Marley (Arcanine, Rough route, Quick Claw).
- The gift on the first clear only: `dungeon_clears` in dungeon-runs' migration. The egg is granted the way [src/server/eggs.ts](../../../../../src/server/eggs.ts) grants a nest egg.
- Contracts: [dungeon-run](../../contracts/dungeon-run.md) (`allies`, `partner`, `onCleared`).
- Skills: `action-forms`, `server-function-validation`, `data-yaml` (partner text and rosters), `ts-style`.

## Steps

- [ ] Partner data: the five partners, their pokemon (levels follow the player's party), the gift, and their lines in three locales.
- [ ] Each partner as an NPC folder that offers the trail at the entrance, and the entrance: a `DungeonGate` per partner placed by a named draw, standing in the biome the table gives (Forest, Cave, Island, Volcano, Rough route); the cave partner's gate on the surface by a mouth.
- [ ] `registerDungeonKind(CompanionTrail, ...)` with trainers only, `allies` from the partner, and the double-battle builder.
- [ ] The heal after every other fight: restores the party's HP, status and fainting, free, once per two fights.
- [ ] The gift at the exit, once, and the small gold on later clears.

## Acceptance

- [ ] `pnpm exec vitest run test/overworld/dungeon/trail` covers the partner roster, the AI ally driving a double battle to completion against a trainer pair (a deterministic sim), and the heal cadence.
- [ ] `pnpm test:db test/db/dungeon-trail` covers: the gift paid once per account per partner, later clears pay gold, a failed trail refights for no repeat pay, the Riolu egg lands in the nursery.
- [ ] Fast check passes: `pnpm typecheck && rtk proxy pnpm exec oxlint src test` (read the exit code).

## Sizing

L: uncertainty medium-high (an AI partner in a trainer double battle is new, the engine's raids are the nearest case), coupling medium, size medium.

## Notes for the worker

- Never touch the `db` service on port 54322. `pnpm test:db` is exclusive.
- If the engine cannot drive an ally without a raid's rules, stop at the smallest change in `src/battle` that allows it, and describe it in the outcome: do not copy raid code.
- Buck's and Marley's gifts are this game's own picks (the mainline gives none).
