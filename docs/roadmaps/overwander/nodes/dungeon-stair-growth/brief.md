---
id: dungeon-stair-growth
title: The Endless Stair grows past level 100
status: done
spent: 143418
priority: could
type: feature
outline: false
milestone: later
size: S
spike: false
gate: false
added: 2026-11-29
risk: low
verify: pnpm exec vitest run test/overworld/dungeon/stair
owns:
  - src/data/overworld/dungeon-stair.ts
  - src/server/dungeon-stair.ts
  - test/overworld/dungeon/stair/**
shared:
  - src/server/dungeon-fights.ts
  - src/server/dungeon-registry.ts
  - docs/roadmaps/overwander/contracts/dungeon-run.md
provides: []
depends_on:
  - on: dungeon-endless-stair
    kind: hard
    why: Changes the Stair's level rule and its server hooks, which that node wrote
---

# The Endless Stair grows past level 100

## Goal

Once a floor's ace reaches the level cap, the Stair keeps getting harder through better stats and held items instead of levels (decided by the maintainer, 2026-11-29). Today `getStairLevels` in [dungeon-stair.ts](../../../../../src/data/overworld/dungeon-stair.ts) stops at `MAX_LEVEL`, and every floor fields `ACE_OUTFIT` ([fights/index.ts](../../../../../src/overworld/dungeon/fights/index.ts)), so a level 100 party meets the same foe from floor 6 for ever.

## Context

- The outfit ladder in [outfits.ts](../../../../../src/overworld/stop/outfits.ts) already holds the steps: `ACE_OUTFIT` (no items, Elite training), `ELITE_OUTFIT` (1 item, 2 abilities, built sets), `CHAMPION_OUTFIT` (2 items, 4 polished stats), `LEGEND_OUTFIT` (3 items, every stat at the ceiling, signatures).
- The AI gets sharper with the outfit: [trainer-skill.ts](../../../../../src/overworld/trainer-skill.ts) (`skillOf`) reads the trainer's skill off what its party carries, up to `TOP_SKILL`. There is no AI above `TOP_SKILL`; making one is out of scope.
- The `levels` hook (dungeon-run v12) returns a band only, and [dungeon-fights.ts](../../../../../src/server/dungeon-fights.ts) merges it over `stageDungeonFoe`'s staging.

## Steps

- [x] One pure rule beside `getStairLevels`: the floor's uncapped top level (party top minus `STAIR_START_UNDER` plus the floors climbed) past `MAX_LEVEL`, stepped every `STAIR_MILESTONE_EVERY` floors: under 8 past the cap `ACE_OUTFIT`, then `ELITE_OUTFIT`, `CHAMPION_OUTFIT`, and `LEGEND_OUTFIT` from 24 past on, which is the ceiling. A level 100 party meets Elite gear on floor 14, a champion's on 22, a legend's on 30.
- [x] The band's low end rises to the cap too, so past it every foe stands at 100, not 97 to 100.
- [x] Let the `levels` hook also give the outfit (bump the dungeon-run contract to v15 and fold it). Only the Stair uses it.
- [x] Check that `skillOf` gives `TOP_SKILL` from the Elite step on; if it does not, say so in the outcome rather than changing `skillOf`.

## Acceptance

- [x] `pnpm exec vitest run test/overworld/dungeon/stair` covers the steps for a level 100 party (floors 6, 13, 14, 22, 30, 200), a level 50 party staying on `ACE_OUTFIT` until its foes reach 100, and the band at the cap being `[100, 100]`.
- [x] Typecheck and oxlint on the touched files pass (read the exit code).

## Sizing

S: one rule, one hook field and its test.
