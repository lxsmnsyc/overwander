---
id: boxes-search
title: Box filter in search
status: todo
priority: could
type: feature
outline: false
milestone: later
size: S
spike: false
gate: false
verify: pnpm exec vitest run test/model/search/catch.test.ts
owns:
  - src/model/search/catch/box.ts
  - test/model/search/box.test.ts
shared:
  - src/model/search/catch/fields.ts
  - src/model/search/catch/shared.ts
  - src/model/search/catch/vocabulary.ts
  - src/server/caught-reads.ts
  - src/components/catches/catch-picker/index.tsx
provides: []
depends_on:
  - on: search-local-names
    kind: hard
    why: Both edit src/model/search/catch and the search's server call; run after it to build on its signature, not beside it
---

# Box filter in search

## Goal

`box:<name>` in the catch search grammar narrows a query to one box without the switcher: `box:gym` keeps what is filed in the box named Gym, `box:default` keeps what is in Default, and `-box:gym` excludes it.

## Context

- Source: `docs/todo.md`, Player systems, Boxes (removed, see git history). The overlapping "tags" item was dropped with catch tags.
- A catch stores the box's id, or null for Default: `box` and `slot` on [CaughtPokemon](../../../../../src/model/caught-record.ts) (line 235); the names are in the player's own `boxes` rows ([box-record.ts](../../../../../src/model/box-record.ts), `DEFAULT_BOX_NAME`). A search knows what is not on the record through `CatchContext` ([shared.ts](../../../../../src/model/search/catch/shared.ts) line 15), which the picker loads with `readCatchContext` ([auth/caught.ts](../../../../../src/auth/caught.ts) line 203, server side [caught-reads.ts](../../../../../src/server/caught-reads.ts) line 238).
- Fields are rows in [fields.ts](../../../../../src/model/search/catch/fields.ts) with a hint in [vocabulary.ts](../../../../../src/model/search/catch/vocabulary.ts) (`HINTS`); the existing tests check every field has a hint.
- The planner (`planCatchSearch(query)`, [plan.ts](../../../../../src/model/search/catch/plan.ts) line 213) takes no context, so `box:` cannot be pushed to SQL by name. Let it stay unpushed: the whole predicate runs over what comes back, which is correct and only slower. Do not add a context argument to the planner.

## Steps

- [ ] `CatchContext.boxes?: ReadonlyMap<string, string>` (folded name to id), filled by `readCatchContext` from the owner's boxes.
- [ ] The `box` field in `fields.ts`: case-folded match on the name (loose, like the other name fields), `default` matching `caught.box == null`; a name no box has matches nothing. Add its hint and a value list from the boxes where the guide lists values.
- [ ] Tests in `test/model/search/catch.test.ts`: a named box, Default, an unknown name, negation, two boxes with similar names.

## Acceptance

- [ ] `pnpm exec vitest run test/model/search/catch.test.ts` covers the cases above.
- [ ] `pnpm test:db test/db/boxes.test.ts` still passes if the context read changed `caught-reads.ts` (run once, not beside e2e).
- [ ] Fast check passes: `pnpm typecheck && rtk proxy pnpm exec oxlint src test` (read the exit code).

## Sizing

S: one field, one context entry, tests; the planner is untouched.

## Notes for the worker

- Box names allow letters, digits, spaces and a few marks ([0007_boxes.sql](../../../../../db/migrations/0007_boxes.sql)); the grammar must accept a quoted name with a space if other fields do.
- Keep the field out of auction and gift search: boxes are the owner's own.
