---
id: dungeon-game-ui-check
title: Check dungeons with the game's own UI
status: active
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
  - src/components/overworld/dungeon/ src/components/app/GameMenu.tsx scripts/db/
shared: []
provides: []
depends_on: []
---

# Check dungeons with the game's own UI

## Goal

Dungeon work has been checked in `/demo/board`, which does not mount the overworld UI (the game menu button, place capsule, fullscreen toggle, buddy buttons, toasts). So nobody has seen what the dungeon HUD, the transition card or the party covers in the real game. The maintainer: "you have zero idea what conflicts with the UI".

## Context

- Source: the maintainer, 2026-12-03 (memory: test dungeons with game UI).
- `dungeon-hud-layout` hid the capsule and buddy buttons during a run from code reading only.

## Acceptance

- [x] A dev-only way to open any dungeon kind and floor in the real game for the seeded dev user (a seed script option or a dev route that starts a run), refused outside development the way `pnpm seed` refuses a non `*_dev` database.
- [x] Screenshots of every dungeon kind's first floor, the League floor, a dark floor, the transition card and a fight return, in the real game at phone (390x844), tablet (820x1180) and desktop (1440x900), saved in this node's `renders/`.
- [x] Every overlap found is fixed in the same node, with before and after shots.
- [x] Typecheck and oxlint on touched files pass.
