---
id: treats
title: Pokéblocks and Poffins
status: todo
priority: could
type: feature
outline: false
milestone: later
size: L
spike: false
gate: false
verify: pnpm exec vitest run test/model/cooking test/items/cooking && pnpm test:db test/db/cooking.test.ts
exclusive: [db-container]
owns:
  - src/model/cooking*.ts
  - src/data/items/cooking.ts
  - src/data/items/records/cooking.yaml
  - src/server/cooking.ts
  - src/auth/cooking.ts
  - test/model/cooking*
  - test/db/cooking*
shared:
  - src/data/ids/items.ts
  - src/data/items/index.ts
  - src/data/items/load.ts
  - src/data/text/*/items/**
  - src/data/constants/friendship.ts
  - src/server/candy.ts
provides: []
depends_on:
  - on: garden
    kind: hard
    why: Berries must not be the bottleneck
---

# Pokéblocks and Poffins

## Goal

Cooking two to four berries into a treat whose flavours are the sum of the berries'. Fed to a pokemon, a treat raises friendship, more when its flavour matches the nature's liked flavour. Rules, items and server functions; [treats-ui](../treats-ui/brief.md) draws the cooking and feeding dialogs.

## Context

- Source: `docs/todo.md`, Player systems, Pokéblocks and Poffins (removed, see git history). Recommended purpose: friendship and training, more when the flavour matches.
- `src/data/items/treats.ts` is not this node: it is the regional sweets (Lava Cookie, Old Gateau and the rest) that a wandering chef sells and that cure status in a fight ([src/battle/items/treats.ts](../../../../../src/battle/items/treats.ts)). Its id `treats` and its text file `treats.yaml` are taken, so name the new family `cooking` (files, items text, ids) to avoid a clash.
- Not built: no flavour data exists. The 14 flavour berries are `BAIT_BERRIES` in [berries.ts](../../../../../src/data/items/berries.ts) (line 228), used only as safari bait; the berry pool grows them in the base band ([berry-pool.yaml](../../../../../src/data/overworld/berry-pool.yaml)). A nature's liked flavour is derivable from `NATURE_EFFECTS` ([natures.ts](../../../../../src/data/ids/natures.ts) line 39): Attack spicy, Defense sour, Speed sweet, Sp. Atk dry, Sp. Def bitter, the lowered stat is the disliked one, neutral natures like none.
- Items are stacks keyed by item id (`readStacksIn`, `writeStackIn` in [stacks.ts](../../../../../src/server/stacks.ts)), so a treat cannot carry a free-form flavour sum. Decision taken here: a fixed family, one treat per dominant flavour in a plain and a rich grade (10 items), plus a balanced Mild treat and a Foul treat for a clashing mix. No table, no migration; bag, vendor and auctions then work unchanged.
- Training effects follow [training.ts](../../../../../src/server/training.ts) and friendship [friendship.ts](../../../../../src/data/constants/friendship.ts) (`gainFriendship`, `GAINS` by cause).
- Skills: `data-yaml`, `registry-descriptions`, `server-function-validation`, `server-function-order`, `server-reads`, `family-ids` not needed (no family).

## Steps

- [ ] `src/model/cooking.ts`: the flavour of each flavour berry (the mainline's five-flavour values, written as a table), `cook(berries)` returning the treat item and grade, the liked flavour of a nature, and the friendship a treat is worth to a pokemon. Pure, with tests.
- [ ] The ten-plus-two items: ids appended to `src/data/ids/items.ts`, YAML records and en, ja and es names and descriptions (the description line derives from the rules table).
- [ ] `src/server/cooking.ts` and `src/auth/cooking.ts`: cook (spends the berries and grants the treat in one transaction) and feed (spends the treat, writes friendship, refuses eggs and guarded or locked catches the way other feeds do). A feed bumps no quest metric unless one exists.
- [ ] Add the treats to the medicine vendor? Not in this node: they are cooked, not bought.

## Acceptance

- [ ] `pnpm exec vitest run test/model/cooking test/items/cooking` covers the flavour table, the sum, every grade, the Foul case and the liked-flavour bonus.
- [ ] `pnpm test:db test/db/cooking.test.ts` covers cook (stacks move together, a missing berry refuses), feed (friendship written, a treat spent, refusals).
- [ ] Fast check passes: `pnpm typecheck && rtk proxy pnpm exec oxlint src test` (read the exit code).

## Sizing

L: uncertainty medium (the design is open), blast radius medium (item ids, registry, friendship causes), verifiability medium, size medium. The screens are split out as treats-ui.

## Notes for the worker

- Questions for the maintainer before building: is friendship the whole effect, or do rich treats also give a small effort boost (training)? Is the fixed ten-item family acceptable against a free flavour profile (which would need a table and a migration, reserve `0013`)? Defaults here: friendship only, fixed family.
- Item ids are append-only.
- Never touch port 54322.
