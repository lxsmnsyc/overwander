---
id: league
title: The League tower
status: todo
priority: should
type: story
outline: false
milestone: later
size: L
spike: false
gate: false
added: 2026-11-23
owns: []
shared: []
provides: []
depends_on: []
---

# The League tower

## Goal

Each region's League as one building and one run, shipped whole on `feat/league`: the `EliteFour` lot is the League gate, the tower holds Victory Road (floors 1 to 3, puzzle floors) under a landing and the Elite Four and Champion ladder (floors 4 to 8) above it, and the `Champion` lot leaves the towns, with the Hall of Fame as a list in the gate's entrance window. The single overworld fights against the members and the Champion are removed. Players never see a tower without its road, which is why the parts ship as one story.

## Context

- Source: [dungeons.md](../../../../strategy/dungeons.md), "The League".
- Children: [dungeon-gimmicks](../dungeon-gimmicks/brief.md) (the Victory Road rooms), [dungeon-elite-four](../dungeon-elite-four/brief.md) (the tower kind, the ladder, the lots), [dungeon-victory-road](../dungeon-victory-road/brief.md) (floors 1 to 3 and the landing), [dungeon-summit](../dungeon-summit/brief.md) (the legends' own dungeon, so the release that removes the Champion seat's legend also gives them a home).
- Settled by the maintainer: one tower and one run; Victory Road cleared once per region, after which climbs start at the landing; no exceptions for players who already hold Champion titles; the Champion purse only at the top; the legends move out of the Champion's seat into the Summit, a dungeon of their own that needs a Champion title (2026-11-27).

## Acceptance

- [ ] A player with a full badge case enters at the League gate, climbs floors 1 to 8 in one run, and later climbs start at the landing; a holder of the region's Champion title without the road starts at floor 1.
- [ ] Every child is done, and the story pull request into `main` passes `pnpm test`, `pnpm test:db`, `pnpm typecheck` and oxlint.

## Sizing

Story: the feature as a whole. dungeon-gimmicks L, dungeon-elite-four L, dungeon-victory-road M, dungeon-summit L.
