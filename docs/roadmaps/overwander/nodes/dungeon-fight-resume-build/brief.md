---
id: dungeon-fight-resume-build
title: Resume a dungeon fight after a reload
status: todo
priority: could
type: feature
outline: false
milestone: later
size: M
spike: false
gate: false
added: 2026-11-29
risk: medium
verify: pnpm exec vitest run test/battle/replay test/game/battle && pnpm test:db test/db/dungeon-fights
exclusive: [db-container]
owns:
  - src/server/dungeon-fights.ts
  - src/game/battle/resume.ts
  - db/migrations/0015_battle_ticks.sql
  - test/game/battle/resume.test.ts
  - test/db/dungeon-fights.test.ts
shared:
  - src/game/battle/watch.ts
  - src/server/raids/battle.ts
  - src/auth/battles.ts
  - src/auth/battles.ts
  - src/data/text/*/dungeon.yaml
provides: []
depends_on:
  - on: dungeon-fight-resume
    kind: hard
    why: Its verdict (outcome.md) says the fight replays exactly from the seed, snapshots and tick count, and the maintainer reads it first
---

# Resume a dungeon fight after a reload

## Goal

A dungeon fight left by a reload or a dropped connection comes back where it stood, instead of counting as a flee that fails the run. Read `../dungeon-fight-resume/outcome.md` first: the fight has no player orders, so the seed, the stored snapshots and a count of 1/60-second ticks are all a replay needs.

## Context

- `isFledWithinTimeout()` in `src/server/dungeon-fights.ts:162` is the switch. While it returns true, `answerUnsettledFights` (line 260) stamps an unfinished fight lost and fails the run. When false, it hands the same foe's battle back (`going = { battle }`) and still refuses another foe's start.
- `src/game/battle/watch.ts` (`build`, line 229) already rebuilds a fight from its record. It plays from tick 0 after a 3-second count.
- The fight is the same under any bursts of whole 1/60-second frames and differs under any other tick size (`test/battle/replay/replay.test.ts`). Hold, `MAX_FRAME` and playback speed never change the tick size, so a tick count is the whole state.

## Steps

- [ ] Stage one: return false from `isFledWithinTimeout` and rewrite the test at `test/db/dungeon-fights.test.ts:207` ("counts a fight still going as fled"), then add tests for the answer. The first cut replays from tick 0: a reload (a second start for the same foe) gets the same battle id; a start for another foe is still refused; a fight past `BATTLE_TIMEOUT` still fails the run; a finished fight is not handed back. Update the comment that says the run fails on a reload, and the dungeon text that says so.
- [ ] Stage two: a nullable `ticks` column on `battles` (`db/migrations/0015_battle_ticks.sql`, no backfill). A server function behind the wrapper shape in CLAUDE.md (`check`, `requireUid`) sets it for a fight the caller fought, only upward, only while the outcome is unfinished. The battle record shape and its normaliser in `src/model` and the read path carry the column. The client sends it every few seconds from the frame count it has played. Writes are throttled or kept off the live table-change feed, so they do not re-fire `watchBattle`.
- [ ] Stage three: on build, a battle record with `ticks` runs that many `battle.tick(1000 / 60)` calls in one loop before `battle.start()`, skips the countdown to a short one, and carries on from the frame timer. Only a fight that is not a replay (`active.replay` false) fast-forwards. The frame count lives in a plain store under `src/game/battle/` (no Solid there).
- [ ] Settle stays as it is: first outcome stamped wins, a fight walked out of stays a loss.

## Acceptance

- [ ] A fight reloaded mid-cast and mid-cooldown rejoins with the same cast progress, cooldowns, health and rng count as the uninterrupted fight at that tick (a test over the replay harness in `test/battle/replay`, fast-forward then compare).
- [ ] A reload cannot change the outcome: the test plays the same fight whole and in two halves, and they settle the same.
- [ ] Opening a second tab or reloading never starts a second battle for the same foe, and the party stays locked until the fight settles or times out.
- [ ] Aftermath and candy are recorded once across a resume.
- [ ] The two-tab case is unchanged: a concede in one tab stamps Lost first, and the other tab's fight is then over.
- [ ] A backward or absurd `ticks` is refused or clamped, and a non-fighter cannot write it.
- [ ] Typecheck and oxlint on the touched files pass (read the exit codes); the db test runs on the throwaway database only.

## Sizing

M: one server function and switch, one column, one fast-forward on the watch build, tests.

## Risks

- A deploy of engine or data code between the first play and the resume changes the fight. A fight is under a minute and the lock times out in ten, so it is accepted.
- If a player order is ever added to dungeon fights, this node's premise fails: the order log and its ticks become part of the record.
