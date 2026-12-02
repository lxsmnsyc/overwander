# sprite-audit log

Audit only. Nothing merged, rebuilt, imported or committed; the game's `public/sprites/pokemon/` was not written. Scratch work (dry-run list, comparison script, rows) is in `/private/tmp/claude-501/-Users-alexis-Documents-GitHub-poketerra/c753262e-b4be-4329-9169-dab4508aaa11/scratchpad/sprite-audit/`.

## Part 1: what the game has not synced from the fork

Method: `node scripts/sprites/import.ts --dry-run` (writes nothing) lists the 1281 of 1923 fork forms the import would take. Each was hashed file by file against `public/sprites/pokemon/` (1300 folders). The game's last sheet commit is 2026-10-14 (223188629); the fork has 577 commits since ebdca6d79 (162 touch `sprite/` or `compact/`).

Summary: the game is nearly in step. 1 new sheet, 14 changed sheets, 20 removals the import would make (a script bug, see below), 0 new species sheets taken. Another 31 fork sheets have a reserved id that no species data names, so the import skips them, and 606 have no id at all.

| Class | Count |
| --- | --- |
| New sheet the import would add | 1 (a mapping error, see below) |
| Changed, credit or polyfill list only | 8 |
| Changed, shiny coat only (shiny.png) | 4 (Pidgey, Cubone, Barraskewda, Oricorio Sensu) |
| Changed, frames.bin rebuilt (redrawn frames) | 7 (Victini, Reshiram, Meowscarada, Naclstack, Charizard Mega X, Zygarde Mega, Oricorio Pa'u) |
| Removed by the import | 20, all Shadow forms |
| Fork sheets not imported, id reserved but species not written | 31 |
| Fork sheets with no game id (Altcolor 210, Shadow 149, Cutscene 102, Alternate 52, other 88, Mega 3, Gigantamax 2) | 606 |

### Red flags

1. **The import would delete 20 shipped Shadow sheets.** Cause: `ebeed4f17` (2026-10-22, "write the species pairings as YAML") moved the Shadow ids to values in `src/data/species/true-shadows.yaml` (`Articuno: ArticunoShadow`). `writtenSpecies()` in `scripts/sprites/import.ts` only reads YAML keys (`^ {0,2}([A-Z]\w*):`), so it no longer sees `ArticunoShadow` as written, skips the slot, and `rmSync` clears the whole region folder first. Gone: Kanto 1014404 1014504 1014604 1015003; Johto 1024302 1024403 1024503 1024901 1025002; Hoenn 1037702 1037802 1037902 1038003 1038103 1038203 1038204 1038304 1038305 1038404 1038405. Their fork sheets are byte-identical to the game's today. Fix: make the script read the values of `shadows:` too, before any import. Not done here.
2. **Mis-mapped sheet.** Fork `alola/0801/0003` is Magearna `Shadow_Original` (ours, EDITS.md lines 320-321). `isShadowSlot` only matches formName `Shadow`, and the game's id 1080103 is `MagearnaOriginalMega`, so the import would file Shadow art under the Mega Original id. Also fork `alola/0801/0002` (Magearna Shadow) lands on `MagearnaMega` 1080102 and is rightly skipped by the same check. Fix the shadow test to `startsWith('Shadow')` and keep the id check.
3. Fork Shadow sheets for other Gen 7 to 9 legendaries (Calyrex Shadow 898/1, Koraidon 1007/1, Terapagos 1024/2, and the rest of the 149) sit on slot numbers where the game reserves a different form (CalyrexIce 1089801, KoraidonLimited, TerapagosStellar). They are skipped, which is correct, and the game has no Shadow ids for them yet.

### Audit table: changed sheets (game has them, fork differs)

| SpriteCollab folder | Game id / species | What changed | Registered | In EDITS.md | Notes |
| --- | --- | --- | --- | --- | --- |
| `kanto/0016/0000` | 16 Pidgey | shiny.png redrawn; shiny credit adds Some_Shinx; polyfill list | y | n | Upstream shiny revision |
| `kanto/0104/0000` | 104 Cubone | shiny.png redrawn; credits add Some_Shinx; polyfill list | y | n | |
| `kanto/0132/0000` | 132 Ditto | credits add Caitemis; polyfill list | y | n | Credit only, no pixels |
| `johto/0215/0000` | 215 Sneasel | credit dates and polyfill list | y | n | No pixels |
| `hisui/0215/0001` | 1021501 Hisuian Sneasel | polyfill list only | y | n | No pixels |
| `unova/0494/0000` | 494 Victini | all 11 old clips redrawn, 2 new clips (20, 22); credit now baronessfaron | y | y (Shadow Victini built on it) | Shadow Victini was redone on this sheet ("redo Shadow Victini and Reshiram on upstream's new sheets"), check the game's Shadow Victini id after import |
| `unova/0643/0000` | 643 Reshiram | frames.bin and layout rebuilt, credit dates | y | y (Shadow Reshiram derives from it) | Same note |
| `galar/0847/0000` | 847 Barraskewda | new shiny coat (Emmuffin), derived | y | y (shiny made by tool) | New shiny |
| `paldea/0908/0000` | 908 Meowscarada | frames.bin rebuilt, clip 3 re-laid-out | y | n | |
| `paldea/0933/0000` | 933 Naclstack | all 11 clips redrawn, shadowSize changed, shiny now baronessfaron's | y | n | Upstream "Revised sprite #933" x2 and new shiny |
| `kanto/0006/0001` | 1000601 Charizard Mega X | 10 clips redrawn; shiny credit adds Some_Shinx | y | n | |
| `kalos/0718/0005` | 1071805 Zygarde Mega | frames.bin rebuilt, clips 2, 4, 5 changed | y | n | "rebuild larvitar alternate and zygarde mega from upstream" |
| `alola/0741/0002` | 1074102 Oricorio Pa'u | clips 4, 10, 15 changed, derived coats | y | n | |
| `alola/0741/0003` | 1074103 Oricorio Sensu | shiny added (derived), credits | y | n | "add: shiny sensu oricorio" |
| `alola/0801/0003` | 1080103 | new, but wrong id (red flag 2) | y (as MagearnaOriginalMega) | y | Do not import as is |

### Fork sheets the game does not take, whose art now exists

Lines in the game's id enum but not written in species data, so the import skips them. The sheets are ready the day the species is written.

| SpriteCollab folder | Game id | What | In EDITS.md | Notes |
| --- | --- | --- | --- | --- |
| `galar/0837/0000` | Rolycoly 837 | new sheet, shiny made by tool | y (shiny) | First stage; Carkol and Coalossal still undrawn |
| `galar/0878/0000` | Cufant 878 | new sheet, regular and shiny (Emmuffin) | n | Added 2026-11-01 |
| `galar/0879/0000` | Copperajah 879 | sheet, polyfilled | n | Already in fork before; GAPS lists it as polyfilled |
| `paldea/0945/0000` | Grafaiai 945 | sheet, polyfilled | n | Shroodle still undrawn |
| `paldea/0962/0000` | Bombirdier 962 | new sheet (JFain), shiny made by tool | y (shiny) | Added 2026-11-01 |
| `galar/0898/0001` | CalyrexIce 1089801 | slot is Calyrex Shadow, not Ice Rider | n | Not Ice Rider art; still blocked |
| `paldea/1024/0002` | TerapagosStellar | slot is a Shadow | n | Not Stellar art |
| `kalos/0710/0001`, `0002` | PumpkabooSmall, Large | sheets exist (Small, Large) | n | Ids reserved, species not written |
| `paldea/1007/0001` | KoraidonLimited | slot is a Shadow | n | Not Limited art |
| `galar/0892/0002`, `0003` | Urshifu Gigantamax pair | sheets exist | n | No ids; Gigantamax is not registered |

## Part 2: why the fork diff is so large

577 commits since ebdca6d79 (2026-09-01 to 2026-12-01), 355 titled "Update credits." and the rest by theme:

| Theme | Commits | What |
| --- | --- | --- |
| Credits churn from upstream | about 355 | tracker, credit files only |
| Upstream merges | 7 merge commits ("Merge upstream", "Merge remote-tracking branch") | bring `sprite/` and `portrait/` back |
| Restructure to `compact/` | 2026-09-01 and 09-02 | per region "Add the compacted X sprites" then "Remove the X sprite folders", Unova, Sinnoh, Kalos, Alola, Galar, Paldea. This is the 180k deletions: source folders in `sprite/` removed once built |
| Re-prune after each upstream sync | 2026-10-23, 11-01, 11-18, 12-01 | "Remove the sprite folders upstream's sync brought back", "feat: rebuild the sheets upstream changed" |
| Hand edits, EDITS.md | 2026-09-18 to 10-23 | about 60 Shadow-form commits (every legendary, mythical, Ultra Beast, Paradox, Gen 7 to 9), shiny-sprites tool shinies (Greedent, Milcery, Barraskewda, Naclstack, Koraidon, Meowth Galar, Darumaka, Glastrier, Oinkologne, Rolycoly, Cufant, Bombirdier) |
| Rendered stand-ins | 2026-09-26 | Simipour, Simisear, Blitzle, Zebstrika, Throh, Tirtouga, Carracosta, Amoonguss, Bouffalant, Stunfisk, Frillish, Jellicent from 3D models |
| Build rules | 2026-09-01, 10-05 | bare minimum, polyfill (Swing, Rotate), build showable forms, count base forms only |
| Upstream art arriving | Oct to Dec | new sprites: Rolycoly, Cufant, Bombirdier, Naclstack shiny, Gligar Alternate, plus portraits (not used by the game) |

## Part 3: inbox "Blocked on art" re-checked against the fork

Unblocked by sheets now in the fork (species data still has to be written; ids already reserved):
- **Cufant, Copperajah**: both sheets present (Copperajah polyfilled). The line is complete.
- **Bombirdier**: sheet present, regular and shiny.

Partly: **Rolycoly, Carkol, Coalossal** (first stage only; Carkol and Coalossal still undrawn), **Shroodle, Grafaiai** (Grafaiai only; Shroodle undrawn).

Still blocked: Zarude, Galarian Stunfisk (Mr. Rime, Squawkabilly, Maschiff and Mabosstiff, Klawf, Flamigo, Brute Bonnet, Iron Jugulis, Iron Boulder, Iron Crown, Wo-Chien, Chien-Pao, Okidogi are all in GAPS "no sprite at all"). Final stages Brambleghast, Toedscruel, Rabsca, Espathra: GAPS says undrawn, though sheets for 946 and 948 are in the game already, so the inbox note and GAPS disagree; check by hand. Forms: Calyrex Ice Rider, Terapagos Stellar, Zarude Dada, Gimmighoul Chest, Squawkabilly colours, Gigantamax still not drawn.

## Part 4: upstream (SpriteCollab PMDCollab/master) since the last merge

Upstream has nothing to import. 4 commits since the merge base (167d284a0b, 2026-12-01), all titled "Update credits.", all touching only `tracker.json` (+7 -5, 5 hunks). 0 files under `sprite/` or `portrait/` changed: no new form, clip, coat, redrawn frame or credit. 0 sheets to rebuild. 0 EDITS.md collisions. 0 predicted merge conflicts. 0 inbox lines unblocked.

Checked 2026-12-03. Fork on `compact-sprites`, tree clean, `git fetch upstream` only. Upstream head: b395c6e2c0 (master). The brief names 2002d82f2e as the last merge: that is the fork's own merge commit, whose upstream parent is 167d284a0b. The game does not use portraits (no portrait path in `scripts/sprites/import.ts`), so portrait rows are out of scope.

### Audit table

| SpriteCollab folder | Game species/form | What changed | Registered in game | In EDITS.md | Notes |
| --- | --- | --- | --- | --- | --- |
| `0647/0001` (Keldeo Resolute) | `KeldeoResolute` 1064701 | `tracker.json` sprite_link now points at a submitted `sprite-0647-0001.zip`; sprite_files empty, sprite_modified empty, credit empty | y | n (EDITS has only `0647/0002` Shadow) | Submission posted, not merged into the repo: `sprite/0647/0001` does not exist upstream. Still listed in GAPS.md line 97. Watch for the sprite landing in a later update |
| `0678` (Meowstic) | Meowstic | sprite_link URL refreshed (new Discord CDN token); sprite_modified unchanged (2025-04-07) | y | n | Link churn only, no art change |
| `0693` (Clawitzer) | Clawitzer | portrait_link URL refreshed | y | n | Portrait only, out of scope |
| `0006/0001` (Charizard) | Charizard form 1 | portrait_link refreshed plus a pending portrait entry | y | n | Portrait only, out of scope |

### EDITS.md collisions

None. No sheet changed upstream.

### Predicted conflicts

`git merge-tree --write-tree compact-sprites upstream/master` exits 0, clean. It reports one changed path, `tracker.json`, which the fork has not edited. Result tree fe8208f82a (written to the object store only; nothing merged).

### Inbox lines unblocked

None. No new sheet landed, so no "Blocked on art" line moves. The only near miss is Keldeo Resolute (registered, GAPS.md) which is not in the inbox lines and whose sheet is still absent.

