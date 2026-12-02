---
id: dungeon-hud-layout
title: Dungeon HUD clears the overworld UI and names the locked party
status: active
priority: must
type: bug
outline: false
milestone: later
size: S
spike: false
gate: false
added: 2026-12-02
risk: low
verify: pnpm exec vitest run
owns:
  - src/components/overworld/dungeon/Hud.tsx src/components/overworld/dungeon/hud-text.ts src/components/overworld/dungeon/party.ts
shared: []
provides: []
depends_on: []
---

# Dungeon HUD clears the overworld UI and names the locked party

## Goal

Inside a dungeon the HUD overlaps the overworld's own interface (menu button, player chip, location bar). The Locked Party display does not show which pokemon are in the party.

## Context

- Source: the maintainer's play review of the dungeon batch (2026-12-02).
- Follow `src/components/CLAUDE.md` and the Field Kit board for the HUD.

## Acceptance

- [ ] The overworld controls that make no sense inside a run are hidden, and those that stay do not overlap the HUD, on phone, tablet and desktop sizes.
- [ ] The Locked Party shows each member's sprite and name, with fainted members marked.
- [ ] Screenshots at the three screen sizes shown to the maintainer before landing.
- [ ] Typecheck and oxlint on touched files pass.
