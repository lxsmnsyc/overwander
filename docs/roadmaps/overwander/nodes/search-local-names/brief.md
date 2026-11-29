---
id: search-local-names
title: Search by name in the player's language
status: todo
priority: should
type: feature
outline: false
milestone: later
size: M
spike: false
gate: false
added: 2026-11-23
verify: pnpm exec vitest run test/model/search
owns:
  - src/model/search/**
  - test/model/search/**
shared:
  - src/server/caught-reads.ts
  - src/auth/caught.ts
depends_on: []
---

# Search by name in the player's language

## Goal

Every search that matches a name (species, move, ability, item, ball) matches it in the player's language and in English, so a ja player who types ピカチュウ or an es player who types "Lanzallamas" finds what they mean, and an English name still works for everyone. This replaces the dropped gamedata-names node: the names are already in the registries, so no table is needed.

## Context

- Evidence (at 548b1c3ae): the catch search matches `getSpeciesData(caught.species).name`, `getMoveData(move).name`, `getAbilityData(ability).name` and `getItemData(item).name` ([fields.ts](../../../../../src/model/search/catch/fields.ts) lines 38 to 73, 147, 272), and the same pattern sits in [auction.ts](../../../../../src/model/search/auction.ts) line 107 and [gift.ts](../../../../../src/model/search/gift.ts) line 33. Ball names come from [vocabulary.ts](../../../../../src/model/search/catch/vocabulary.ts) line 118.
- In the browser, moves, abilities and items lay the active locale's text over English (`readActiveText` in `src/data/*/load.ts`), so their `name` may already be the local one there and English is lost. Species load every locale at once ([src/data/species/index.ts](../../../../../src/data/species/index.ts)). Map which name each reader returns on each side before changing anything.
- Box search runs in two halves: `planCatchSearch` narrows in SQL on the server (`searchBox` in [src/server/caught-reads.ts](../../../../../src/server/caught-reads.ts)), and the whole predicate runs over what comes back. Name terms resolve to id lists in TypeScript (`oneOf`, `childIn` in [constraints.ts](../../../../../src/model/search/catch/constraints.ts)), so the server half needs the caller's locale to resolve a local name. Pass it as an argument, checked with `check` (the `server-function-validation` and `server-function-order` skills).

## Steps

- [ ] One helper in `src/model/search/` that answers whether a value matches an entry's name in a given locale or in English, reading the registries' text for both.
- [ ] Every name match in the catch, auction and gift searches goes through it.
- [ ] The box search's server half takes the locale and resolves local names to ids.
- [ ] Tests per locale: en, ja and es names for a species, a move, an ability and an item, plus an English name searched from ja.

## Acceptance

- [ ] `pnpm exec vitest run test/model/search` covers each name field in en, ja and es, and English from every locale.
- [ ] A ja player's box search for ピカチュウ returns their Pikachu through the server half (a `pnpm test:db` case beside the existing box search tests).
- [ ] Fast check passes: `pnpm typecheck && rtk proxy pnpm exec oxlint src test` (read the exit code).

## Sizing

M: known pattern, one folder plus the box search's server function; the locale argument touches a server function's parameters.

## Notes for the worker

- Matching stays as loose as today (`holds`, case-folded). Japanese has no case: also fold katakana and hiragana together, so ぴかちゅう matches ピカチュウ.
- Do not add a names table or anything under `db/`. That approach was dropped on 2026-11-23.
