---
id: sprite-audit
title: Sync new and updated sheets from SpriteCollab
status: active
priority: should
type: feature
outline: false
milestone: later
size: M
spike: false
gate: false
added: 2026-12-02
risk: low
verify: pnpm exec vitest run test/canvas test/data
owns:
  - public/sprites/pokemon/ public/sprites/pokemon/coats.json docs/roadmaps/overwander/inbox.md
shared:
  - ../SpriteCollab (the fork, branch compact-sprites)
provides: []
depends_on: []
---

# Sync new and updated sheets from SpriteCollab

## Goal

Find which sprites upstream PMDCollab/SpriteCollab has added or changed since the fork last merged it, bring them through the fork's `compact/` build, and import them into the game, so the game draws the newest art and any line waiting on art can be built.

## Context

- Source: the maintainer, 2026-12-02.
- The fork is `../SpriteCollab`, branch `compact-sprites`, remotes `origin` (lxsmnsyc) and `upstream` (PMDCollab). Last upstream merge: 2002d82f2e, 2026-12-01. Its `CLAUDE.md` holds the rules there: never delete source folders without asking, edit `sprite/` and rebuild `compact/` unless a sheet is in `EDITS.md`, keep credits.
- The game side is `pnpm import-sprites` then `pnpm compact-sprites` (`scripts/sprites/import.ts`), which also rewrites `coats.json` and the sprite credits.
- The `sprite-sheet-layout` skill holds the sheet format.

## Acceptance

- [x] An audit table, in this node's `log.md`: every species and form upstream added or changed since the last merge, what changed (new form, new clip, new shiny or female coat, redrawn frames), and whether the game registers it.
- [x] Shown to the maintainer before merging upstream into the fork.
- [x] Not needed per the audit (upstream changed no art): upstream merged into `compact-sprites`; the changed forms rebuilt in `compact/`; any sheet in `EDITS.md` that upstream changed is checked by hand and its edit carried over or dropped with the maintainer's word; `GAPS.md` updated.
- [x] `pnpm import-sprites` and `pnpm compact-sprites` run; only the audited sheets change in `public/sprites/pokemon/`.
- [x] Lines in `inbox.md` ("Blocked on art") whose sheets landed are listed for the maintainer, to be turned into nodes.
- [x] Spot renders of the changed sheets in the game (sprite processor demo) shown to the maintainer.
- [x] Sprite and data tests pass.
