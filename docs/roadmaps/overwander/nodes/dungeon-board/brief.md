---
id: dungeon-board
title: Drawing a floor on the board
status: done
spent: 3350000
priority: should
type: feature
outline: false
milestone: later
size: L
spike: false
gate: false
added: 2026-11-23
verify: pnpm exec vitest run test/canvas/dungeon test/components/dungeon
owns:
  - src/canvas/dungeon/*.ts
  - src/components/overworld/dungeon/**
  - test/canvas/dungeon/**
  - test/components/dungeon/**
  - src/data/text/*/dungeon.yaml
shared:
  - src/components/overworld/overworld-tab/board.tsx
  - src/components/overworld/overworld-tab/index.tsx
  - src/game/overworld/board-view.ts
  - src/canvas/overworld/board.ts
provides: []
depends_on:
  - on: dungeon-walking
    kind: hard
    why: Draws the store walking owns and forwards input to it; the store shape is the interface and it is not frozen as a contract
---

# Drawing a floor on the board

## Goal

A floor on the board: its tiles, foes, stashes and player drawn by a plain canvas loop in `src/canvas/dungeon/`, the entry, party and result dialogs, a HUD with the floor number and the party's health, and the empty painter registry the puzzle-room nodes fill. Split from dungeon-walking so each is one session.

## Context

- Source: [dungeons.md](../../../../strategy/dungeons.md), "Decided" (Art) and batch 3. Look at it in `/demo/board`.
- Mockup: [mockup.png](mockup.png), source [mockup.html](mockup.html), drawn from the real tile sheet and sprites: the board view with its HUD and cave light, the whole floor as planned, and the same plan retiled for a hideout and a lair. Approved by the maintainer on 2026-11-27. The boulder rooms in it come from [boulder-rooms.mjs](boulder-rooms.mjs), a working generator and solver that dungeon-gimmicks can start from.
- Art: a hideout is `dark-cobbles` and `ring-cliff` recoloured slate, a lair floor is the cave as the cave layer draws it ([cave.ts](../../../../../src/overworld/cave.ts), [terrain-tiles.ts](../../../../../src/canvas/overworld/terrain-tiles.ts)), ladders use the cave tiles. Spinner arrows, barriers, switches and cracked floor are drawn in code, the one agreed exception to "no drawn stand-ins".
- The board draws either laid back or flat from above, and asks which (`board-modes` skill). Draw the floor flat and let the board's own projection place it, never assume the tilt. A floor has no terraces (`terraces` skill: a cliff tile does not apply to a floor's Ledge, which is a one-way door).
- Skills: `app-logic` (a draw loop is a plain function in `src/canvas`, no Solid), `board-modes`, `terraces`, `component-layout`, `dialog-layout`, `dialog-transitions`, `ui-style`, `async-reads`, `deferred-jsx-props`. Read [src/components/CLAUDE.md](../../../../../src/components/CLAUDE.md).
- The registry: `registerPainter(tile, paint)` in `src/canvas/dungeon/painters.ts`, empty here. It loads `painters/*.ts` with `import.meta.glob(..., { eager: true })`, so each of the puzzle-room nodes adds only its own file.

## Steps

- [ ] The draw loop: tiles from the floor's `tiles` through the existing tile quad code, foes and stashes as sprites already used for stops and caches, the player and partner.
- [ ] The overworld tab switches to the floor layer when the store has a run, and back on leave or clear, with a transition that can be reversed mid-way.
- [ ] Dialogs as action forms: entry (party picker, locked-party notice, the window's state), engage, stairs, result (gold, prize), leave.
- [ ] HUD: floor, party health, foes left. Text in en, ja and es under `src/data/text/*/dungeon.yaml`.
- [ ] Paged lists where a list can grow (the party picker is 6, the standings are not here).
- [ ] The empty painter registry and a fallback painter that draws an unknown tile as a marked square, so a missing theme is visible.

## Acceptance

- [ ] `pnpm exec vitest run test/canvas/dungeon test/components/dungeon` covers: the draw loop on both fixtures in flat and laid-back modes, the dialogs' forms, the HUD text in three locales.
- [ ] A screenshot of a ladder floor and a corridor floor in `/demo/board` is attached to the outcome (the worker starts and stops `pnpm dev` and uses `pnpm db`).
- [ ] No file under `src/canvas/dungeon/` imports Solid.
- [ ] Fast check passes: `pnpm typecheck && rtk proxy pnpm exec oxlint src test` (read the exit code).

## Sizing

L: uncertainty medium-high (a second layer in a 50k-token board file), blast radius medium (`board.tsx`), verifiability medium (needs a look). Size medium.

## Notes for the worker

- Never touch the `db` service on port 54322. Stop every `pnpm dev` you start.
- Do not draw a map inside a dialog: floors are walked on the board.
- A puzzle-room node must never need to edit this node's files: keep the registry glob-loaded.
