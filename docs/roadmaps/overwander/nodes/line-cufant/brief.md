---
id: line-cufant
title: Cufant and Copperajah join the game
status: todo
priority: should
type: feature
outline: false
milestone: later
size: M
spike: false
gate: false
added: 2026-12-03
verify: pnpm exec vitest run test/data
owns:
  - src/data/species/
  - src/data/text/en/ src/data/text/es/ src/data/text/ja/
  - public/sprites/pokemon/galar/0878/ public/sprites/pokemon/galar/0879/
  - docs/roadmaps/overwander/inbox.md
shared:
  - public/sprites/pokemon/coats.json
provides: []
depends_on:
  - on: sprite-audit
    kind: hard
    why: Needs the synced sprite sheets
---

# Cufant and Copperajah join the game

## Goal

The line was parked in `inbox.md` ("Blocked on art"). The sprite audit (2026-12-03) found both sheets in the fork's compact build: Cufant drawn with its shiny, Copperajah polyfilled. Register the line on its reserved ids and import its sheets.

## Context

- The inbox row holds what is already approved: signature **Patina** ("Each hit it takes turns it greener: +1 Special Defense, up to +3.") shared by the line, and Copperajah's fillers Thick Fat and Steelworker.
- Follow the `species-forms`, `data-yaml`, `signature-abilities`, `ability-pools`, `registry-descriptions` and `sprite-sheet-layout` skills. Learnsets only grow (memory).
- Copperajah's Gigantamax form has no sheet: leave it out.
- The sprite-audit outcome says how the import picks sheets after its fixes.

## Acceptance

- [ ] Cufant and Copperajah registered on their reserved ids with stats, types, learnsets, evolution, spawn pools and en, es and ja text.
- [ ] Patina built and tested; ability pools follow `ability-pools`.
- [ ] `pnpm import-sprites` and `pnpm compact-sprites` add only the two sheets and their coats.
- [ ] The inbox row removed.
- [ ] Typecheck, oxlint and the related data tests pass.
