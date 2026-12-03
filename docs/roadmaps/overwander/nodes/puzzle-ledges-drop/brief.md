---
id: puzzle-ledges-drop
title: Drop the ledge puzzle room
status: active
priority: must
type: chore
outline: false
milestone: later
size: S
spike: false
gate: false
added: 2026-12-03
risk: low
verify: pnpm exec vitest run
owns:
  - src/overworld/dungeon/puzzles/ src/canvas/dungeon/ src/components/overworld/dungeon/demo.tsx test/overworld/dungeon/ test/canvas/dungeon/
shared: []
provides: []
depends_on: []
---

# Drop the ledge puzzle room

## Goal

Dungeon floors no longer roll a ledge room. The ledge puzzle and its code are removed.

## Context

- Source: the maintainer, 2026-12-03: "I'm not sure you understand what the ledges puzzle is. Perhaps it's time to drop it." This followed `puzzle-ledges-rework` (pits and ramps) and `puzzle-ledges-mainline` (one-way lips, `b93909ad7`). Neither read as a puzzle.
- Keep the `loadPainters` fix from `b93909ad7` (it skips helper files with no factory) and its test in `test/canvas/dungeon/painters.test.ts`. That fix is not ledge code.
- Keep the generic ledge hop in the floor rules only if another theme or the Victory Road layouts still use it. Otherwise remove it as well.

## Acceptance

- [ ] No floor of any kind or depth rolls the Ledges theme. A test checks this across seeds.
- [ ] The ledge generator, its painter, the demo entry, render scripts and ledge tests are removed, and no reference to them remains.
- [ ] A stored run whose current room was a ledge room still loads. Show how it is mapped or rerolled, with a test. No migration of stored player data.
- [ ] Floor digests that change are listed old and new in outcome.md, with the reason. Themes that did not change keep their digests.
- [ ] The dungeon tests that ran close to their timeout because of ledge floors (`walls`, `stairs`, `puzzle-state`) are back to normal run times.
