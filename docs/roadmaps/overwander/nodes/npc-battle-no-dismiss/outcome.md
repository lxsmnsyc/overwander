# Outcome: npc-battle-no-dismiss

## Built

- Root cause: `DungeonEngageForm` in `src/components/overworld/dungeon/forms.tsx` had a "Walk on" button (`props.cancel`) and was not `insistent`, so the close button, Escape and an outside press all answered it with null, and `engage` in `src/game/dungeon/store.ts` then let the player walk on (the foe is marked engaged once and does not call out again).
- `DungeonEngageForm` is now `insistent: true` and its dock holds only the Fight button. A comment says the missing way out is by design.
- The prompt line for a spotted foe no longer says "if you take it" (en, es, ja `dungeon.yaml`).

## Sweep

- Dungeon trainer, guard and horde challenge (`DungeonEngageForm`): fixed. Covers the Factory rental table too; Fight stays disabled until the picks are made.
- Dungeon stairs guard (`DungeonStairsForm`): single button, a notice rather than a choice. Left.
- Dungeon leave, entry, result forms: optional or informational. Left.
- Overworld stop (`StopDialog`, Team Rocket and duel challengers): opened only when the player interacts with the stop; its docs say declining is allowed. Optional, left.
- Gym leader, Elite Four, Champion, League seats (`GymSeatDialog`): opened by the player walking up and interacting. Optional, left.
- Safari and raid, legend meetings (`SafariDialog`): already `insistent` for a one-shot meeting (`meeting()?.once`). Left.
- Raid lobby (hosting) and duel lobby (seated) in `src/routes/index.tsx`: already insistent. Left.
- Teach move form: already insistent.

## Tests

- `test/components/dungeon/flows.test.ts`: the engage form is insistent and its frame on the stack reports it. Passes with `test/components/dungeon` and `test/components/forms.test.tsx`.
- oxfmt, oxlint (exit 0) and typecheck pass on touched files.

## Notes

- The foe's `insistent` form still resolves null only if something drops the frame, so `askEngage`'s `?? false` stays as a guard.
