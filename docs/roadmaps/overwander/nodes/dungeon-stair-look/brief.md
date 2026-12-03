---
id: dungeon-stair-look
title: Floor stairs drawn like a modern mainline staircase
status: todo
priority: must
type: feature
outline: false
milestone: later
size: M
spike: false
gate: false
added: 2026-12-03
risk: low
verify: pnpm exec vitest run
owns:
  - src/canvas/dungeon/painters/stairs.ts src/canvas/dungeon/skins/ src/canvas/dungeon/board-floor.ts
shared: []
provides: []
depends_on: [puzzle-ledges-drop]
---

# Floor stairs drawn like a modern mainline staircase

## Goal

A floor's way in and way out are drawn as real staircases set into the wall, in the look of the Gen 4 and Gen 5 games (Platinum, HeartGold and SoulSilver, Black and White). They must not look like the Gen 2 tile they look like now.

## Context

- Source: the maintainer, 2026-12-03: "fix how the stairs look like for the level entrance/exit, because it looks like it came out of Gen 2 game".
- Today `painters/stairs.ts` (from `dungeon-wall-stairs`) paints a dark hole with flat grey step lines into a south-facing wall cell (`src/overworld/dungeon/stairs.ts`). It is flat, one cell, and has no depth.
- Memory: staircase means elevation. A stair must read as climbing or descending.

## Design (decided)

- **Shape:** the stair sits in a recess cut into the wall: two cheek walls in the wall's own art, and a flight of 4 or 5 treads.
- **Up stairs:** each tread is lit on top with a shaded riser, the treads climb into the wall toward its top, and a lit landing shows at the top.
- **Down stairs:** treads sink into the wall and darken step by step into shadow, with a dark landing below.
- **Up and down must be told apart at a glance**, by both the light and the direction of the treads.
- **Per kind:** the stair takes each kind's palette from its skin, for example stone for the Lair, carpet-edged marble for the League, steel for the Frontier and Hideout, and wood for the Trail. It must fit the wall it is cut into, with no seam at the cheeks.
- **Size:** at most 1 cell wide and as tall as the wall face, so the floor layout does not change.
- **Phone:** on the flat board the stair still reads as up or down, with treads and shading seen from above.

## Acceptance

- [ ] Up and down stairs are drawn in the design above on every kind, in both renderers.
- [ ] Before and after shots in the real game with its UI (`pnpm dungeon:open`) at 1440x900 and 390x844, one up and one down stair per kind, zoomed in and in context. Every shot is viewed.
- [ ] A test checks that up and down paint differently and that each kind uses its own palette.
- [ ] No floor digest changes.
