---
id: boot-load-by-id-measure
title: Measure what loading by id would save
status: todo
priority: later
type: spike
outline: false
milestone: later
size: S
spike: true
gate: true
added: 2026-11-23
verify:
owns:
  - docs/engine/boot.md
shared: []
provides: []
depends_on: []
---

# Measure what loading by id would save

## Goal

Answer one question before boot-load-by-id is built: after the on-demand loaders for moves, abilities, items and learn sets, what is left in the startup set that a load by id could move out, and is it worth making every getter's caller wait for a load? The answer goes in `docs/engine/boot.md` and the outcome.

## Context

- [docs/engine/boot.md](../../../../engine/boot.md): startup is 1150 KiB gzip after `boot-lazy-registries` (measured at `a34ff6ddb`). The big chunks left are `species` (284 KiB), `facing` (131 KiB), `stats` (127 KiB) and `trainers` (56 KiB). Moves, abilities and items were already moved out whole and now load later at 49, 34 and 32 KiB gzip; learn sets at 154 KiB. The registry the by-id design was written for is no longer the big one.
- Species are read synchronously by the world and every first-frame draw, so a by-id load there means an `await` before the chunk derive. That is where the risk of the parent node sits.
- Tools: `pnpm build && pnpm measure-boot`, run on the current commit (the numbers above are old).

## Acceptance

- [ ] A table in `boot.md` of the startup chunks on the current commit, and for `species`, `stats`, `facing` and `trainers`: which module reads them in the first frame, and how many ids a first frame needs against the whole registry.
- [ ] The outcome states a go or no-go per registry with the KiB the by-id load would remove from startup and from the first battle, and the entry points that would need an `await`.
- [ ] The maintainer has read the answer (the gate).

## Sizing

S: a build, a measurement and a table. No source change.

## Notes for the worker

- Change no source file. Stop `pnpm dev` if you start it.
- If the answer is no-go for every registry, say that boot-load-by-id should be dropped.
