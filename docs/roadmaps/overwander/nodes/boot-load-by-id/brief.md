---
id: boot-load-by-id
title: Load registry entries by id
status: todo
priority: later
type: refactor
outline: false
milestone: later
size: L
spike: false
gate: false
verify: pnpm exec vitest run test/data/lazy-registries.test.ts test/data/load-by-id.test.ts
owns:
  - src/data/load-by-id.ts
  - src/data/*/load.ts
  - test/data/load-by-id.test.ts
shared:
  - src/data/battle-data.ts
  - src/data/*/index.ts
  - docs/engine/boot.md
provides: []
depends_on:
  - on: boot-lazy-registries
    kind: hard
    why: Builds on the on-demand loaders
  - on: boot-load-by-id-measure
    kind: hard
    why: The measurement decides which registries are worth the awaits
---

# Load registry entries by id

## Goal

For each registry the measurement says is worth it, a loader map from id to its family file, an `await load(ids)` at each entry point (chunk derive, panel open, battle start, NPC team build), and getters that stay synchronous. Moves that call moves (Metronome and the like) preload their pool.

## Context

- Source: `docs/todo.md`, Platform, Deferring data and runtime at boot (removed, see git history). The game-data-in-Postgres plan that overlapped it was dropped on 2026-11-23: static files are the route here.
- Current loaders: `src/data/<registry>/load.ts` read through `ensureBattleData` ([battle-data.ts](../../../../../src/data/battle-data.ts)) and learn sets through `ensureLearnSets`; text by locale through [locale-text.ts](../../../../../src/data/locale-text.ts). The server and tests register everything eagerly (`register.ts`) and must keep doing so.
- [docs/engine/boot.md](../../../../engine/boot.md) holds the numbers and how a boot change reports before and after.
- Skills: `data-yaml`, `async-reads`, `ts-style`.

## Steps

- [ ] Read the measure node's outcome and keep to the registries it marks go.
- [ ] A loader map per chosen registry from id to the file holding its record, built from the YAML folders (blocks of 25 dex numbers for species).
- [ ] `load(ids)` at each entry point listed in the outcome; getters keep their signatures and throw a clear error for an id that was not loaded, so a missed entry point fails in a test, not silently.
- [ ] Moves that call moves preload their pool before the battle starts.
- [ ] `pnpm build && pnpm measure-boot` before and after; put both totals in `boot.md`.

## Acceptance

- [ ] `pnpm exec vitest run test/data/lazy-registries.test.ts test/data/load-by-id.test.ts` passes: an unloaded id throws, a loaded one answers, a second load shares the first.
- [ ] Startup gzip is lower than the measure node's baseline by at least the figure it predicted for the chosen registries.
- [ ] Fast check passes: `pnpm typecheck && rtk proxy pnpm exec oxlint src test` (read the exit code), then the whole suite once at the end (`pnpm test`, alone).

## Sizing

L: blast radius high (getters used everywhere now depend on an earlier load), uncertainty medium after the spike, size medium. XL without the measure spike, which is why it is separate.

## Notes for the worker

- If the outcome of the measure node is no-go for every registry, stop and report; do not build this.
- Never make a getter async. Await at the entry point only.
