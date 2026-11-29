# Log: dungeon-companion-trail

- Read the brief, the roadmap rules, the Companion Trail, Prizes and Gold parts of dungeons.md, the dungeon-run contract v10, and the outcomes of dungeon-fights, dungeon-elite-four and dungeon-summit.
- The ally was already supported: `startDungeonFight` stores the kind's `allies` as a team of nobody's on `PLAYER_ALLIANCE`, and `createTrainerBattle` fields it. Every team has an AI trainer, so no change in `src/battle` was needed.
- The partner a run is opened with is only checked for being present on a trail. The server reads the partner off the gate's key (`findKeyPartner`), so a forged partner changes nothing the server pays or stages.
- A chunk holds one trail gate at most, so the partner is a function of the chunk: a cave mouth gives Mira, the open sea Riley, a volcano Buck, the badlands Marley, a forest Cheryl.
- Probe over the origin's rings: the nearest gate of each partner lies within 35 rings, all five found in about 7 s.
- Over 4096 surface chunks of the fingerprint seed: 189 trail gates, 70 Summit gates, 5 chunks with both.
- The sim first lost: two trainers' Infernape and Empoleon beat a lone level 30 Pikachu and Lucario. Raised the player's side; the test is about the ally driving a fight to the end and replaying the same, not balance.
- `realtime: true` battles ask for `requestAnimationFrame`; the sim stubs it as the raid tests do.
- The oxfmt pass turned `import { TrailPartner }` into a type import in `partners/index.ts` once while the enum was used only as keys of a type. Fixed by using it as a value.
- Placed-gate digests moved: first generation `3eb5c587` to `2e4f39a7`, second `a38cd7c0` to `76f90b1f`. The rolled-world digests did not move.

## Review round 1

- Tag battles: `roster` may answer one party per trainer; `startDungeonFight` stages each on `STOP_ALLIANCE`, first foe at position 0 and the player at 1 so the single-party kinds stage exactly as before. Change request v10 to v11 written.
- Foe levels: `[top - 5, top]` of the run party, picked over a mean of the top levels as the simpler.
- Partner: `findKeyPartner` only, which now checks the cell's gate is the trail's under the same key; `openDungeonRun` refuses any other partner.
- Clear prize: `onCleared` resolves `{ gold, gift? }`, answered on the clear as `prize`. The buddy is read before the hook's transaction and handed in as `context.boostGold`.
- Heal counted from `run.beaten.length`, so per floor. The browser toasts it by the same rule; a notice given while the battle screen is up is kept for the next board.
- Gate density: the old chances gave 189 gates in 4096 chunks. Eligible chunks of the fingerprint seed: Cheryl 160, Mira 1664 (cave mouths are common), Riley 1347, Buck 0, Marley 6. Retuned to 1/10, 1/28, 1/18, 1/2, 1/2: 73 gates (Cheryl 13, Mira 29, Riley 28, Marley 3), 1.8%.
- One oxfmt pass over `src` reformatted six untouched files; restored with `git checkout --` on those six.

## Review round 2

- The heal goes back to counting the run's own won battles over all its floors (the battles join), as the brief says. Counting `run.beaten` reset on each climb, so a third win on one floor and the first on the next went unhealed.
- `onFoeWon` may resolve `{ healed }`, answered on the settle as `healed`, so the browser toasts the server's heal rather than guessing it.

## Last nits

- A lost first-clear answer: the gift's per-run marker `${payKey}:gift` lets the retry name the gift again.
- A reload's win settled by the next start: its heal rides the start's answer and the store toasts it.
- Kept notices carry their run id and are dropped on a close or a different run.
