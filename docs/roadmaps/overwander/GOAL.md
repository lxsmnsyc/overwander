---
milestones: [now, next, later]
merge:
  mode: maintainer
branches:
---

# Overwander roadmap

## Outcome

Every eligible pokemon has its Zenith, and the whole UI is redesigned on one design system (`now`). The game then plays in Japanese and Spanish beside English, boots lighter, wild pokemon come, go and roam around the player, the remaining items are in, and a shiny dex tracks shiny coats (`next`). Pixel effects, dungeons, the signature rebalance, game data in Postgres and the player systems follow (`later`).

## Acceptance

- `now`: `test/data/zeniths.test.ts` lists no region as owing a Zenith, and `docs/strategy/zeniths.md` is deleted.
- `next`: every `next` node is done, and a player can switch the whole game to ja or es.
- `later`: each strategy plan under `docs/strategy/` is deleted once its last node merges.

## Priorities

- must: the `now` milestone: the Zenith rollout (done), then the whole-game UI redesign, set first by the maintainer on 2026-11-03.
- should: the `next` milestone: translations, the first boot work, and the remaining items.
- must (set 2026-12-20): trainer pacing first, the AI giving one order at a time (ai-order-pace) and switching through a Switch move every pokemon knows (ai-switch).
- should (set 2026-12-20): the battle engine rework after it, longer fights through a new health formula and timed buffs in place of permanent stages (battle-pace, battle-hp-formula, buff-model, buffs-engine, buffs-statuses, buffs-hazards). The signature rebalance waits for it.
- could: the `later` milestone, worth doing when the `next` work is in.
- later: parked; listed so it is not lost.

## Constraints

- One node at a time on this device. The machine cannot take parallel agents running the suite, so run with `--max-parallel 1`.
- The `db` service on port 54322 is production and the root `.env` is production's configuration: never touch either. Tests use `pnpm db` (port 54324) through `TEST_DATABASE_URL`.
- The live world's generation is frozen and pinned by a fingerprint test. Anything placed on the ground goes through named `world.draws(key)` rolls.
- `pnpm` only. Lint is oxlint, format is oxfmt; never biome.
- The repo is public, so pushing runs CI. Check `gh repo view --json visibility` before every push.

## Non-goals

- New regions or species beyond what the SpriteCollab checkout has drawn.
- Rewriting the strategy plans under `docs/strategy/`: nodes link to them for detail.

## Verification

- Fast check (safe per node): `pnpm typecheck && pnpm exec oxlint src test`, then the node's own test files with `pnpm exec vitest run <files>`. Read oxlint's exit code, not its output.
- Full check (at checkpoints, one at a time): `pnpm test` (several minutes; tera-sites and raid-sites can time out under full load and pass alone). `pnpm test:db` and `pnpm test:e2e` share the dev database and never run together.

## Numbered resources

- Migrations: `db/migrations/NNNN_*.sql`, `0011` is reserved by garden-core, so the next free is `0012`. Reserve with `reserves: [migration 0012]`.
- Ids in `src/data/ids/` are append-only const enums. Zenith ids follow fixed formulas (species slot 99 and down, shard `2000000 + dex*100 + (100 - slot)`), so the Zenith nodes cannot collide; they still run stacked, one after another.
- Family ids in `src/data/ids/families.ts` take the next number at the end.
- Generated files (`names.ts`, `names.json`, sprite sheets, `stamps.json`) are regenerated after merging, never merged by hand.

## Sources

- [pixel-effects.md](../../strategy/pixel-effects.md), [dungeons.md](../../strategy/dungeons.md), [rebalance.md](../../strategy/rebalance.md), [app-logic.md](../../strategy/app-logic.md).
- `docs/todo.md` and `docs/strategy/README.md`, merged into this roadmap and removed (see git history).
- `docs/strategy/translations.md`, finished with batch 9 and removed (see git history); its term list stays in `docs/strategy/translations-terms.md`.

## Coverage

- Strategy index (`docs/strategy/README.md`) -> this file, milestones and Sources.
- App logic plan, batches 0 to 6 -> built: PR #228. Batches 7 and 8 -> dropped in the plan itself.
- Zeniths (plan deleted once finished, see git history) batches 0 to 7 -> zenith-johto-galar. Batch 8 -> zenith-hisui. Batch 9 -> zenith-paldea. Mr. Rime's Zenith -> inbox: waits for its art.
- Translations batches 0 to 9 -> i18n-plumbing, i18n-registry-loader, i18n-official-names, i18n-templates, i18n-server-text, i18n-ui-overworld, i18n-ui-battle, i18n-ui-shell, i18n-ui-catches, i18n-ui-social (batch 7 split in three; the admin panel, /demo and the sprite processor stay English as staff and developer tools), i18n-descriptions, i18n-people-places. Its Database section -> search-local-names (the names table it asked for dropped on 2026-11-23, see below).
- Pixel effects batches 0 to 8 -> pixel-grid, pixel-lit-scene, pixel-canvas-moves, pixel-battle-cues, pixel-battle-weather, pixel-auras, pixel-sky, pixel-board-lights, pixel-raid-sites.
- Dungeons batches 0 to 12 -> dungeon-questions, dungeon-runs, dungeon-fights, dungeon-floors, dungeon-walking, dungeon-board, dungeon-entrances, dungeon-gate-model, dungeon-gate-fallback, dungeon-gate-emblems, dungeon-elite-four (the League tower and its lots), dungeon-victory-road, dungeon-frontier, dungeon-endless-stair, dungeon-companion-trail, the puzzle rooms by dungeon (dungeon-gimmicks for Victory Road, dungeon-gimmicks-floor for lairs, dungeon-gimmicks-links and dungeon-gimmicks-blocks for hideouts), dungeon-hideouts, dungeon-lairs, dungeon-standings.
- Rebalance batches 0 to 5+ -> rebalance-experts, rebalance-simulator, rebalance-first-run, rebalance-move-audit, rebalance-bounds, rebalance-reworks.
- Added 2026-12-20, battles end too fast for an auto-battle (first faint at 2.1 s, 3v3 over in 16 s): longer fights through the health stat, capped at 5 minutes -> battle-pace, battle-hp-formula. A buff system for stages, statuses and hazards -> buff-model, buffs-engine, buffs-statuses, buffs-hazards. Switch as a move every pokemon knows, ordered by the trainer AI, tried with ai-order-pace before the rework -> ai-switch. An auto-chess board -> dropped: positioning, range and mana do not fit singles, doubles, raids or dungeons.
- todo: Internationalization -> the i18n nodes.
- todo: Boot, measure first -> boot-measure. Stop deriving whole encounters -> boot-derive-shiny. Split the species record -> built (YAML folders per field). Other registries to YAML -> built, except true shadows -> boot-true-shadows-yaml. Load on demand -> boot-lazy-registries. Learn set loader -> boot-learnsets-loader. Abilities on demand -> boot-lazy-abilities. Load by id -> boot-load-by-id.
- todo: Game data schema, sync, no foreign keys; box and auction search; localized names; data endpoint -> dropped on 2026-11-23 (gamedata-schema, gamedata-search-sql, gamedata-names, gamedata-endpoint). Box search already narrows in SQL on the server through `planCatchSearch` with no game-data tables, auction volume does not need it, localized search is a TypeScript change (search-local-names), and loading by id can use static files. The maintainer's line: a copy of the game data in Postgres is only worth it if the game stops being server-dependent. Revisit then.
- Added 2026-11-23, search by name in the player's language -> search-local-names.
- Added 2026-11-27, trainer AI waits about 0.25 s between orders instead of ordering every unit at once -> ai-order-pace.
- Decided 2026-11-27, the legends leave the Champion's seat for a dungeon of their own, the Summit, which needs a Champion title -> dungeon-summit (in the league story). The Endless Stair is its own landmark, locked until the player holds a legend's mark.
- Decided 2026-11-23, dungeons and pixel effects: the League tower replaces the separate Elite Four tower and Victory Road kinds: one building and one run of eight floors, Victory Road as floors 1 to 3 under a landing, shipped as the league story (dungeon-gimmicks, dungeon-elite-four, dungeon-victory-road; no player skips Victory Road); entrances use one shared gate model (dungeon-gate-model, dungeon-gate-fallback, dungeon-gate-emblems), and the Max Raid and Totem sites are built the same way (pixel-raid-sites); puzzle nodes regrouped by the dungeon that uses them (dungeon-gimmicks-gates removed, its rotating gates folded into Victory Road's rooms and its barrier switches into the hideout rooms); pixel effects step on the sprite clock with a 16.7ms p95 frame budget. Dropped: pixel-canvas-moves and pixel-battle-cues (they only touch the no-WebGL fallback), boot-load-by-id (it targeted registries that already load on demand).
- todo: Next up, Zeniths -> the zenith nodes. Jeweler, Archaeologist, adjacent chunk preload, Mini Boss ability and catch tags -> dropped: phased out.
- todo: Boxes, `box:` search -> boxes-search. Tags against boxes -> dropped with catch tags.
- todo: Incubators -> incubators. Garden -> garden. Pokéblocks and Poffins -> treats.
- todo: Remaining items, PP restoratives -> items-pp-restoratives. Charms -> items-charms. Room Service -> items-room-service. Balls, flutes and key items -> inbox: no order or design yet.
- todo: Engine gaps in Johto moves -> johto-move-gaps.
- todo: True species -> inbox: one line, no design.
- todo: Alola trainers, Mega sprites, Waiting for SpriteCollab -> inbox: blocked on art.
- todo: Forms waiting for art -> built for Galarian Zen Darmanitan (b3e73a4f7), Cramorant Gulping and Gorging, Morpeko Hangry, Calyrex Ice and Shadow Rider, Oinkologne's female and Three-Segment Dudunsparce (registered, waiting only for sheets). The rest -> inbox.
- todo: Ideas (open world gimmicks, seeing other players) -> inbox: not committed to.
- Added 2026-10-26, spawn radius, caps and roaming (after Minecraft and wAthena) -> spawn-life-design, spawn-lifetimes, spawn-radius, spawn-roaming.
- Added 2026-10-27, updating the dependencies -> deps-update. Migrating to Solid 2.0 -> solid-2 (outline, Solid 2.0 stable since 2026-11-17; @solidjs/vite-plugin replaces @solidjs/start and vite-plugin-solid).
- Added 2026-10-27, the e2e specs gone stale while they could not load (found by deps-update) -> e2e-specs.
- Added 2026-10-31, bringing the code written before ts-style was followed in line with it -> ts-style-sweep.
- Added 2026-11-04, property, oracle and model-based tests from a review of the fix history -> fuzz-battle, fuzz-world, fuzz-server-model (outline).
- Decided 2026-12-19, rotating gates -> dropped (puzzle-gates). Neither layout tried forced Fortree's order of turns and no generator was proven, so the theme, its painter and its tests were removed. Victory Road's third floor keeps Ice, and the Summit draws from one theme fewer.

## Open questions

- Whether translations should wait for the last Zenith at all: only i18n-descriptions needs the Zeniths finished, so i18n-plumbing could start now.

## Gates

- spawn-life-design is gated: the user sets the radius, caps, lifetimes and roaming numbers.
- Every Zenith node is gated: the user approves each pokemon's proposal before data is written.
- dungeon-questions and rebalance-bounds are the user's decisions.
- Contracts stop for user review once frozen.
