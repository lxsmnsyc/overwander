---
id: gamedata-schema
title: Game data in Postgres
status: todo
priority: could
type: feature
outline: false
milestone: later
size: L
spike: false
gate: false
verify: pnpm test:db test/db/game-data
exclusive: [db-container]
owns:
  - db/migrations/0011_game_data.sql
  - src/server/game-data-sync.ts
  - src/server/game-data-sync-on-start.ts
  - test/db/game-data*
shared:
  - vite.config.ts
reserves: [migration 0011]
provides:
  - game-data-schema
depends_on: []
---

# Game data in Postgres

## Goal

A read-only copy of the registries in a `game_data` Postgres schema, so later work (box and auction search in SQL, localized names) can join against species, moves, abilities and items. The TypeScript and YAML stay the only source: the server rewrites the copy in one transaction at start, and only when a hash of the registries differs from the one stored.

## Context

- Source: `docs/todo.md`, Platform, "Game data in the database" (Schema, Sync, No foreign keys); removed, see git history.
- The server registers every registry at import ([src/server/game-data.ts](../../../../../src/server/game-data.ts)), learn sets included, so the sync can read them synchronously.
- Migrations run at start from the Nitro plugin [src/server/migrate-on-start.ts](../../../../../src/server/migrate-on-start.ts), wired in `vite.config.ts` (`plugins: [...]`). The sync is a second plugin that runs after the migration has landed.
- The database helpers are in [src/server/db.ts](../../../../../src/server/db.ts) (`getSql`, `tx`).

## Steps

- [ ] Migration `0011_game_data.sql`: schema `game_data` with
  - `species` (id, family, rank, base stats as six `smallint` columns, `types`, `egg_groups` and `biomes` as `smallint[]` with GIN indexes),
  - `species_abilities` (species, ability, hidden),
  - `species_evolutions` (from, to),
  - `learn_set` (species, move, level or method),
  - `moves`, `abilities`, `items` (id plus the columns a search filters on: type, category, power for moves),
  - `version` (one row: the hash and when it was written).
- [ ] `game-data-sync.ts`: build the rows from the registries, hash them in a stable order, and when the hash differs from `version`, replace every table's rows and the version in one transaction. Use multi-row inserts, not one statement per row.
- [ ] `game-data-sync-on-start.ts`: a Nitro plugin after `migrate-on-start`, holding requests until the sync lands, as the migration does. A failed sync logs and lets the server run (the copy is not on any request's path yet).
- [ ] `pnpm test:db` tests: a sync into an empty schema fills every table; a second sync with the same registries writes nothing; changing one row's data changes the hash.

## Acceptance

- [ ] `pnpm test:db test/db/game-data` passes: fill, no-op on the same hash, rewrite on a changed hash.
- [ ] Row counts match the registries (every registered species, move, ability and item has its row).
- [ ] No table outside `game_data` gains a foreign key into it.
- [ ] Fast check passes: `pnpm typecheck && rtk proxy pnpm exec oxlint src test` (read the exit code).

## Sizing

L: blast radius high (a schema and a start-up plugin every deploy runs), size medium.

## Notes for the worker

- Never run anything against the `db` service on port 54322 or with the root `.env`: that is production. `pnpm test:db` starts and uses the dev database itself.
- No foreign keys from player tables into `game_data`, and none inside it either: the sync deletes and rewrites, and a removed species must not block it.
- Names and descriptions are not copied here. Localized names are gamedata-names, later.
- Forms are species in the band past a million (`species-forms` skill); they get rows like any species.
- Nothing reads the copy yet. Do not move any search to SQL in this node; that is gamedata-search-sql.
