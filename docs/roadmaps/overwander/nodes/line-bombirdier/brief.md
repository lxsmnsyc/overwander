---
id: line-bombirdier
title: Bombirdier joins the game
status: todo
priority: should
type: feature
outline: false
milestone: later
size: S
spike: false
gate: false
added: 2026-12-03
verify: pnpm exec vitest run test/data
owns:
  - src/data/species/
  - src/data/text/en/ src/data/text/es/ src/data/text/ja/
  - public/sprites/pokemon/paldea/0962/
  - docs/roadmaps/overwander/inbox.md
shared:
  - public/sprites/pokemon/coats.json
provides: []
depends_on:
  - on: sprite-audit
    kind: hard
    why: Needs the synced sprite sheets
---

# Bombirdier joins the game

## Goal

Bombirdier was parked in `inbox.md` ("Blocked on art"). The sprite audit (2026-12-03) found its sheet in the fork's compact build, with a shiny made by the shiny tool. Register it on its reserved id and import its sheet.

## Context

- The inbox row holds what is already approved: signature **Heavy Load** ("While it holds an item, it takes 0.85x from every hit.") and the filler Sniper.
- Follow the `species-forms`, `data-yaml`, `signature-abilities`, `ability-pools`, `registry-descriptions` and `sprite-sheet-layout` skills. Learnsets only grow (memory).
- The sprite-audit outcome says how the import picks sheets after its fixes.

## Acceptance

- [ ] Bombirdier registered on its reserved id with stats, types, learnset, spawn pools and en, es and ja text.
- [ ] Heavy Load built and tested; the ability pool follows `ability-pools`.
- [ ] `pnpm import-sprites` and `pnpm compact-sprites` add only its sheet and coats.
- [ ] The inbox row removed.
- [ ] Typecheck, oxlint and the related data tests pass.
