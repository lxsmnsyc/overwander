# Outcome: sprite-audit

## Built

- **Audit.** `log.md` holds the audit table, the fork's commit themes, the predicted merge result and the inbox re-check. Upstream PMDCollab/master had only credit and link churn in `tracker.json` since the last merge (no `sprite/` or `portrait/` change, no conflicts, no `EDITS.md` collision), so it was not merged.
- **Import fix.** `scripts/sprites/import.ts` would have deleted 20 shipped Shadow sheets: the Shadow ids moved to the values of `true-shadows.yaml` (`ebeed4f17`), the key scan stopped seeing them, and the import clears a region's folder first. It now reads those values (`listShadowValues`), counts a slot as Shadow when any part of its form name is `Shadow` (`Shadow_Original`, `Primal_Shadow`, `Shadow_Mega`) and counts the Primal and Mega shapes as Shadow species. Magearna's Shadow sheets have no game id, so they are skipped, not filed as Mega. The helpers are in `scripts/sprites/shadow.ts`, tested by `test/scripts/sprite-shadow.test.ts`.
- **Sync.** `pnpm import-sprites` then `pnpm compact-sprites`. The dry run before it: 1300 of 1923 forms taken, 0 removals, 0 new folders, 14 changed. Only those 14 sheet folders changed, plus `coats.json`, `public/credits.json` and `sprite-pipeline.json` (the compact ledger).
- **Changed sheets.** Redrawn frames: Victini (494), Reshiram (643), Meowscarada (908), Naclstack (933), Mega Charizard X (1000601), Mega Zygarde (1071805), Pa'u Oricorio (1074102). New or changed shiny: Pidgey (16), Cubone (104), Barraskewda (847), Sensu Oricorio (1074103). Credits or polyfill list only: Ditto (132), Sneasel (215), Hisuian Sneasel (1021501).
- **Test updated.** Mega Zygarde's redraw no longer overdraws its Charge cell, so `1071805 Charge` left the `OVERDRAWN` and `RAISED` lists in `test/canvas/sprites/species-sprite-animation.test.ts`.

## Renders

`renders/`: the seven redrawn sheets (regular) and the four new shinies, in the dex demo (`/demo/pokedex?species=<id>`), looked at after import. All draw correctly, with no clipped or shifted frames in the idle pose.

## Not done, for the maintainer

- Sheets now in the fork but not registered, so not imported: Cufant, Copperajah, Bombirdier (their inbox lines are now buildable), plus Rolycoly and Grafaiai (first or last stage only). See `log.md` Part 3.
- `GAPS.md` in the fork says Brambleghast and Toedscruel have no sprite, while the game already has sheets 946 and 948. Check by hand.
- Renders approved by the maintainer: not yet.
- Only still frames of the idle pose were looked at, not every clip.

## Checks

`pnpm typecheck` exit 0, oxlint exit 0 on the touched files, oxfmt on each. Vitest, one file at a time: `test/scripts/sprite-shadow.test.ts`, `test/canvas/sprites/coats.test.ts`, `test/canvas/sprites/species-sprite-animation.test.ts`, `test/canvas/gender-sprites.test.ts`, `test/canvas/cast-clips.test.ts` and `test/data/sprites.test.ts` all pass. The dev server and the dev database were stopped.
