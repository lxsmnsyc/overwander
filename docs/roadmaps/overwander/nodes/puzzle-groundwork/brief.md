---
id: puzzle-groundwork
title: Puzzle rework groundwork, sizes per theme, puzzles across rooms and a render tool
status: done
spent: 752845
priority: could
type: feature
outline: false
milestone: later
size: L
spike: false
gate: false
added: 2026-11-29
risk: medium
verify: pnpm exec vitest run test/overworld/dungeon
owns:
  - src/overworld/dungeon/layout.ts
  - src/overworld/dungeon/puzzle-tree.ts
  - test/overworld/dungeon/puzzle-tree*
  - test/overworld/dungeon/puzzles/render*
  - test/overworld/dungeon/puzzles/contract.ts
shared:
  - src/game/dungeon/rules.ts
  - src/game/dungeon/store.ts
  - src/overworld/dungeon/floor.ts
  - src/overworld/dungeon/puzzles/index.ts
  - src/data/overworld/dungeon-floors.ts
  - docs/roadmaps/overwander/contracts/dungeon-puzzle.md
provides: []
depends_on: []
---

# Puzzle rework groundwork

## Goal

What every reworked puzzle theme needs before it can be built, from [dungeon-puzzles.md](../../../../strategy/dungeon-puzzles.md), "Direction":

1. **Room size per theme.** A theme spec declares its own size range; `PUZZLE_ROOM` (8 to 11 by 7 to 9) stays the default. The floor layout reserves a theme's space before the other rooms, so a 20 by 20 ice room fits on a 30 by 24 block floor.
2. **Puzzles across rooms.** A theme can be laid out at the floor's level instead of in one room: it asks for a set of sealed rooms and joins them with its own moves (pads, barriers, clue exits). The floor's stash, horde and trainer rooms become nodes of that structure, so a dead end holds a stash or a fight. The stairs room is the exit node.
3. **Tree and list builders.** `puzzle-tree.ts`: draw a random tree rooted at the entrance with a chosen leaf as the exit, a single-path list as the degenerate case, and a dense self-avoiding path through a region's cells (for thin ice). Pure, seeded by `AleaRNG`.
4. **A render tool.** A command that writes top-down PNGs of sample rooms (or wings) of each theme, with the solver's route drawn, into a folder given on the command line. Every rework node uses it to show the maintainer rooms before it lands.

## Context

- Contract [dungeon-puzzle](../../contracts/dungeon-puzzle.md) v4 goes to v5: the size range on `PuzzleRoomSpec`, the floor-level variant (its name and shape are this node's call), and the builders. Existing themes keep working unchanged at the default size.
- Generation is shared by every client: a floor of an existing theme must come out the same after this node (pin a few floor digests before and after).
- The render tool: a scratch version ran on 2026-11-29 as a vitest file in `test/` (it needs `import.meta.glob`) that wrote SVG, converted with `sharp` (already a dependency). Keep it out of `pnpm test`: a skipped-unless-env test or its own vitest config, and `pnpm puzzles:render <dir>`.
- Skills: `ts-style`, `world-generation`, `plain-writing`.

## Acceptance

- [x] Existing floor digests unchanged; every existing theme still passes `expectPuzzleContract`.
- [x] A test theme with a large size range gets rooms in that range on floors 1, 3 and 5.
- [x] A test floor-level theme gets its sealed rooms, the stash, horde and trainer rooms hang off it as dead ends, and the floor walk reaches the stairs only through the theme's moves.
- [x] The builders' tests: the tree's exit is a leaf, the list visits each node once, the dense path covers its region with no thin-corridor stretch longer than a set bound.
- [x] `pnpm puzzles:render <dir>` writes one PNG per theme.
- [x] Typecheck and oxlint on touched files pass.

## Sizing

L: layout and floor generation change, a contract bump, three new pieces. No theme is reworked here.
