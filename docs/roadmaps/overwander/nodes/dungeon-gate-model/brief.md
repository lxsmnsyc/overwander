---
id: dungeon-gate-model
title: Dungeon gate model, registry and states
status: done
spent: 1202000
priority: should
type: feature
outline: false
milestone: later
size: L
spike: false
gate: false
added: 2026-11-23
verify: pnpm exec vitest run test/canvas/gate-model.test.ts
owns:
  - src/canvas/gate/**
  - src/canvas/three/gate-mesh.ts
  - test/canvas/gate-model.test.ts
shared:
  - src/canvas/three/board-scene.ts
provides: []
depends_on: []
---

# Dungeon gate model, registry and states

## Goal

One shared model for every dungeon entrance, on one tile, as real geometry in the board's WebGL scene, with a registry where each dungeon kind registers its trim colour, pillar caps and emblem, and the cleared and locked states. The canvas fallback is [dungeon-gate-fallback](../dungeon-gate-fallback/brief.md) and the first three emblems are [dungeon-gate-emblems](../dungeon-gate-emblems/brief.md): this node ships the shape, the registry and a plain placeholder emblem.

## Context

- Source: [dungeons.md](../../../../strategy/dungeons.md), "Decided" (the "Entrances share one gate model" bullet). The approved mockup is [mockup.png](mockup.png), with its source [mockup.html](mockup.html): an SVG projection, a reference for proportions only. Its emoji are stand-ins for the emblems.
- Why geometry: a landmark occupies one tile and the board has a rotating camera, so a flat building sprite cannot work. It was tested in `/demo/board`: stair cuts from `art/root/image.png` were 1.5 to 2 tiles wide and turned with the camera like a facade. World generation is not reworked.
- The model, on one tile:
  - a two-step stone dais with block lines and a trim band;
  - a stairwell in the middle going down (a dark hole with four steps);
  - four corner pillars about a tile and a half tall joined by a lintel frame;
  - an emblem hanging inside the frame that always faces the camera like a sprite;
  - a beam of light in the trim colour from the emblem down into the stairwell.
- Flat-shaded like the cliffs and textured with stone from the root sheet (`art/root/image.png`). Cliffs are already geometry in [board-scene.ts](../../../../../src/canvas/three/board-scene.ts) and turn with the camera: follow how it builds and lights them.
- Per dungeon: trim colour, the cap on each pillar (League gate gold points, Hall of Fame blue orbs, legendary lair violet crystals, the rest chosen in their own nodes) and the emblem.
- States: cleared this window (emblem and caps go grey, beam out); locked (a dungeon the player may not enter yet, such as the League gate before the region's badge case is complete: a padlock emblem, no beam).
- The board is drawn laid back or flat from above, and is asked which (`board-modes` skill). Never assume the tilt.
- Skills: `board-modes`, `terraces` (a gate stands on a flat cell), `app-logic` (the pure part imports no Solid), `ts-style`, `plain-writing`.

## Steps

- [ ] `src/canvas/gate/`: a pure description of the shape in tile units, `gateParts(state)` (dais steps, stairwell, pillars, lintel, emblem rect, beam), shared by both renderers so they draw the same shape.
- [ ] The registry: `GateStyle` const enum (append-only: `LeagueGate`, `HallOfFame`, `LegendaryLair`, then the kinds that come later), `registerGateStyle(style, { trim, caps, emblem })`, `getGateStyle(style)`, and `GateState` (`Open`, `Cleared`, `Locked`). Each dungeon node registers its own style. Styles register by the kind's own call, not by an edit of this file.
- [ ] `gate-mesh.ts`: builds the geometry in the board scene, with the stone texture from the root sheet, the emblem as a camera-facing quad and the beam, and the cleared and locked variants. The beam pulses on the sprite clock (see Notes).
- [ ] A placeholder emblem (a plain tinted square, a padlock drawn in code for `Locked`) until the emblems node lands.
- [ ] A hook in `board-scene.ts` to place a gate at a cell, and a way to put gates on `/demo/board` by hand (every registered style and state) so the look can be checked without entrances.
- [ ] Test: the model builds for every registered style and state.

## Acceptance

- [ ] `pnpm exec vitest run test/canvas/gate-model.test.ts` passes: `gateParts` for every registered style and state has the dais, stairwell, four pillars with their caps, the lintel and an emblem rect, nothing outside one tile plus the pillars' overhang and the emblem (1.3 cells wide, enlarged at the maintainer's request on 2026-11-28, so it reaches 0.15 cells into each side cell), a cleared gate has a grey emblem and caps and no beam, a locked gate has the padlock and no beam, and a style registered twice throws.
- [ ] Screenshots from `/demo/board` match the approved mockup (the maintainer approved it, so this is the worker's own check, not a gate): several camera angles, both board modes (laid back and flat), day and night, each style in each state.
- [ ] Fast check passes: `pnpm typecheck && rtk proxy pnpm exec oxlint src test` (read the exit code).

## Sizing

L: verifiability high (the result is a model judged by eye), uncertainty medium (cliffs are the pattern in this repo, a camera-facing emblem and a beam are new to the scene), blast radius medium (one hook in `board-scene.ts`), size medium. Split from the canvas fallback and the emblem art, which would have made it XL.

## Notes for the worker

- The dev server reads the sprite host from the root `.env`, so run `VITE_SPRITE_ORIGIN= pnpm dev` to see local art. Never edit `.env`. Stop the dev server when the check is done.
- Effect motion (the beam's pulse) steps on the sprite clock, not every display frame: every second tick of `SPRITE_TICK` at the fewest (12 steps a second), as the `sprite-fps` skill says.
- Do not touch world generation or the landmark enum: placement is [dungeon-entrances](../dungeon-entrances/brief.md).
- The registry loads nothing at start-up that a board without gates would not need: registering is a call by the kind.
