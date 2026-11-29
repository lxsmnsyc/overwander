# Outcome: resume a dungeon fight after a reload

## Verdict

- Possible, and cheap. A dungeon fight is a pure function of its battle id (the seed), its stored team snapshots, its mode, limits, biome, weather and rules, and the number of 1/60-second ticks played.
- There are no player orders to log. Both sides are driven by trainers (`TOP_SKILL` for a player's team, `skillOf` for a computer's, `src/overworld/trainer-skill.ts`). A live dungeon fight has no speed control: `setSpeed` acts only on replays (`src/game/battle/watch.ts:476-481`). The only player action is leaving (`leaveNeedsAsking`, then `concede` at about line 360 or `abandon` at about line 404), which fails the run.
- Way: replay from the seed, not saved state. `watch.ts` already rebuilds a fight from its battle record (`build`, line 229), which is how a replay of a finished fight works. Resume is the same build for a fight still unfinished.
- Cost: the server change is one function (`isFledWithinTimeout`, `src/server/dungeon-fights.ts:162`, already written as the switch for this) plus an optional tick checkpoint column. Size estimate for the build: M.
- Undo by reload is impossible because the result is fixed when the fight is staged: replaying the same seed and snapshots gives the same fight and the same outcome, so a reload cannot reach a better branch.

## What the replay test pins

Scope: the test shows engine determinism under whole ticks, with harness-built units. It does not cover units built from stored snapshots (`fieldTeams`) or the realtime driver. The build node's acceptance test must.

`test/battle/replay/replay.test.ts` stages one fight (three against three, a basic trainer on the far side so the misplay roll draws on the seeded rng) and plays 7200 frames of 1000/60 ms.

- Same seed, same parts, same ticks: the full field matches at every one-second checkpoint (health, alive, stages, statuses, move cooldowns, cast progress, channel step, weather, terrain, rng draw count, settled). The fight settles at about 28 seconds with 539 draws.
- A rebuild that plays only N frames matches the first N frames of the whole run, so fast-forwarding to a stored tick count lands on the same state.
- Another seed gives another fight.
- The same frames handed over in bursts of 1, 3, 2 and 5 ticks match exactly. Slow frames do not matter.
- The same time cut into ticks of another size does not match. Probed with 7 ms + 26.33 ms, 8.33 ms, 33.33 ms, 50 ms and 8, 8.5, 0.1 ms: every one differs from the first checkpoint, and the rng draw count runs from 312 to 10828 against 539.

## Sources of divergence

Only the tick size diverges. Each source below is why, or why it is harmless.

1. Tick size, through AI timing (the real one).
   - `src/battle/ai/idle.ts:165-198`: the idle loop runs on every tick, so a cast starts on a tick boundary. A different tick size starts every cast at a different moment, and cast progress, cooldowns and the order of hits shift from the first cast on.
   - `src/battle/ai/trainer.ts:68`: `order()` draws `battle.random()` for the misplay roll each time it is asked, and `command()` asks every tick for every free unit that is held (`trainer.ts:106-109` think delay, the guard and the cooling-move wait). So the rng draw count depends on the number of ticks, not on the time. At 8.33 ms ticks the test counts 10828 draws against 539.
   - `src/battle/ai/idle.ts:46` (rest) and `src/battle/ai/skill.ts` (`think`, `reaction`, milliseconds) are compared to a clock summed from ticks, so they are exact only for the same steps. `src/battle/ai/context.ts:133` (`cast.time.progress >= this.reaction`) is the same.
2. Float drift. `FPS_DURATION = 1000 / 60` (`src/battle/mechanics/battle.ts:6`) is not exact, and progress is summed from it (`idle.ts:165`, the cooldown and cast progress in the move mechanics). The sums are identical for the same sequence of the same value, which the test shows, so this only bites if a rebuild used a different step such as an exact 16 or 17 ms.
3. Wall clock. `Date.now()` and `requestAnimationFrame` appear only in the browser driver (`src/battle/mechanics/battle.ts:55, 71, 74, 77, 82`). It turns wall time into whole `FPS_DURATION` ticks and carries the remainder (lines 84-95), so the ticks the engine sees are always the same size. The time a frame carries is capped (`MAX_FRAME`, line 18) and a hidden or blurred tab holds the clock (`watched`, line 27 and `hold`/`check`). So a wall-clock gap is not fight time, and the number of ticks is the only clock. The countdown in `watch.ts:204` is a `setTimeout` before `battle.start()` and does not tick the fight.
4. `Math.random`: none in `src/battle` or `src/core` (grep). The `Math.floor(battle.random() * n)` picks at `src/battle/ai/choose-move.ts:268, 548` and `src/battle/ai/rating.ts:119` use the seeded rng, so they follow the draw count in item 1.
5. Unordered collections: none found that change a result. The AI sets and maps (`idle.ts` `idle`, `resting`, `pendingTrigger`, `free`) are JS `Set` and `Map` and iterate in insertion order, which is a function of the event order, itself fixed by the ticks. The one `sort`, which fields units by speed (`src/overworld/raid/battle.ts:148`), is stable and runs over a copy in the stored team order (`battle_teams.position`), so ties resolve the same way.
6. Stored inputs, not sources: seed is the battle id (`new AleaRNG(seed)`, `src/battle/battle.ts:100`); the battle row keeps biome, weather, limits and rules (`src/server/dungeon-fights.ts:505-509`) and `battle_teams` keeps the snapshot ids and positions. A change to engine or data code between the first play and the resume would change the fight (a deploy mid-fight). A fight lasts under a minute and the lock times out in ten (`BATTLE_TIMEOUT`, `src/model/battle-lock.ts:12`), so this is accepted and not worked around.

## What the server stores per order

Nothing per order, because there are no orders. The record already carries everything that is needed. The one optional addition is a tick checkpoint (see below) so a reload can land where it stood and not at the start.

## How a reload rejoins

- Without a checkpoint (first cut): `startDungeonFight` already answers an unfinished fight for the same foe with the same battle id (`dungeon-fights.ts:260-264`, `going = { battle }`), unless `isFledWithinTimeout()` is true. Make it false and a reload gets the same battle back. The watch view rebuilds it from the record (`watch.ts:229-259`), counts down and plays from tick 0. Nothing is lost, the player watches again.
- With a checkpoint (resume where it stood): the client writes `ticks` on the battle row every few seconds (a new nullable column on `battles`, written through a `check`ed server function that only the fighter may call and that only moves forward). On a reload the view builds the fight, runs `ticks` frames of `battle.tick(FPS_DURATION)` in one synchronous loop before `battle.start()` hands the frame timer over, then counts down 3-2-1 and goes on. In a mid-cast or mid-cooldown rejoin that is exact, because casts and cooldowns are engine state rebuilt by the same ticks. Measured cost: 7200 frames run in well under a second in the test.
- A frame the fight played after the last checkpoint is replayed live, so the player may see up to one checkpoint interval again. That is the price of the interval and is safe: the fight is deterministic.

## How an undo by reload is prevented

- Nothing to undo. The outcome is fixed by seed and snapshots, so a rebuilt fight plays to the same end. A reload after a lost fight reads as the same lost fight.
- The result is still a client report (`finishBattle`, `src/server/raids/battle.ts:220`, first stamp wins, stamped `Lost` by `settleDungeonFight` before it reads the real outcome, line 553). That trust is unchanged by this node. The server does not re-run the engine (it is client-only, `src/battle/setup.ts` header), so a build cannot make the report stronger, and does not make it weaker either.
- What must still hold: the fight for a foe stays one battle id per run and foe (already so, `answerUnsettledFights` refuses another foe's fight while one is unfinished), the party stays locked until it settles, and `BATTLE_TIMEOUT` still fails a fight left too long. Resuming never starts a second fight for the same foe.
- The checkpoint is a hint for the view and nothing else: a smaller value only makes the player watch more, a larger value than the fight's real length is clamped by the engine settling. It decides nothing and pays nothing.

## What it would not cover

- A fight with a player order in it. None exists today in dungeon fights. If one is added (a switch, an item), the order needs the tick it was given at and a log on the server, and this verdict changes.
- A fight rebuilt with ticks of another size, such as a different frame rate. The driver does not do that today, and `MAX_FRAME`, `speed` and holding never change the size.

## Next

The build is written up in `../dungeon-fight-resume-build/brief.md` (status todo). It is not a gate for the first cut: flipping `isFledWithinTimeout` is a one-line change, with tests for the answer it gives.
