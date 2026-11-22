---
id: garden-core
title: Garden rules, table and server functions
status: todo
priority:
type: feature
story: garden
outline: false
milestone:
size: L
spike: false
gate: false
verify: pnpm exec vitest run test/model/garden && pnpm test:db test/db/garden
exclusive: [db-container]
owns:
  - db/migrations/0011_garden.sql
  - src/model/garden*.ts
  - src/server/garden.ts
  - src/auth/garden.ts
  - src/data/items/mulch.ts
  - test/model/garden*
  - test/db/garden*
shared:
  - src/data/ids/items.ts
  - src/data/items/index.ts
  - src/data/items/records/**
  - src/data/text/*/items/**
  - src/data/overworld/vendor.ts
  - src/server/live/**
reserves: [migration 0011]
provides: []
depends_on: []
---

# Garden rules, table and server functions

## Goal

Everything the garden decides, with no screen: the `garden_plots` table, the pure growth rules read off a plot, the server functions that plant, water, mulch and pick, and the two Mulch items. garden-ui draws it.

## Context

- Story brief: [garden](../garden/brief.md) holds the decisions (4 plots, any berry, band sets the growth time, Growth and Damp Mulch).
- The server boundary is fixed (root `CLAUDE.md`, "Reads, writes and the server boundary"): `src/auth/garden.ts` wraps inner `'use server'` functions that `check` every argument and call `requireUid` (writes) or `requireReader` (reads). Load the `server-reads`, `server-function-validation` and `server-function-order` skills.
- Item stacks: `readStacksIn` and `writeStackIn` in [src/server/stacks.ts](../../../../../src/server/stacks.ts); the vendor shows a stack and gold moving in one transaction ([src/server/npcs/vendor.ts](../../../../../src/server/npcs/vendor.ts)).
- New items: ids append to `src/data/ids/items.ts`, records are YAML with words under `src/data/text/<locale>/items/` (the `data-yaml` and `registry-descriptions` skills). Write the en, ja and es names and descriptions.

## Steps

- [ ] Migration `0011_garden.sql`: `garden_plots` (owner, plot index 0 to 3, berry, planted_at, mulch, waterings as a small bitmask of stages watered), primary key (owner, plot).
- [ ] `src/model/garden-record.ts`: the record shape and normaliser, and the rules as pure functions of a plot and a time: its stage (seed, sprout, growing, flowering, ripe, wilted), when each stage starts, and the yield (2 base, plus 1 per watered stage up to 5). The hours per band are one table here.
- [ ] Mulch: Growth Mulch and Damp Mulch registered as items, marketable, stocked by the medicine vendor.
- [ ] `src/server/garden.ts` and `src/auth/garden.ts`: read my plots; plant (spends one berry, refuses an occupied plot); water (marks the current stage, once per stage); mulch (before the sprout stage only, spends the item); pick (ripe only: grants the yield, clears the plot); clear a wilted plot. Each write runs in one transaction with the stack it spends or grants.
- [ ] Tests: the rules under `test/model/`, the server functions under `test/db/` with `pnpm test:db`.

## Acceptance

- [ ] `pnpm exec vitest run test/model/garden` covers every stage boundary, both Mulches and the yield cap.
- [ ] `pnpm test:db test/db/garden` covers plant, water once per stage, pick only when ripe, the yield landing in the bag, and the refusals (occupied plot, no berry, another player's plot).
- [ ] Fast check passes: `pnpm typecheck && rtk proxy pnpm exec oxlint src test` (read the exit code).

## Sizing

L: size medium-high (a migration, a model, server and client wrappers, two items in three locales), blast radius medium (the item ids and the vendor are shared).

## Notes for the worker

- Never touch the `db` service on port 54322 or the root `.env`. `pnpm test:db` runs on the dev database.
- The clock is the server's. The browser may show a countdown, but the server decides the stage from `planted_at` when a pick arrives.
- Item ids are append-only const enums: add the two Mulches at the end.
