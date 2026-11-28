---
id: dungeon-fight-resume
title: Resume a dungeon fight after a reload
status: todo
priority: could
type: feature
outline: true
milestone: later
size: L
spike: true
gate: false
added: 2026-11-28
provides: []
depends_on:
  - on: dungeon-fights
    kind: hard
    why: Replaces its rule that a fight left mid-way counts as a flee
---

# Resume a dungeon fight after a reload

## Goal

A reload or a dropped connection during a dungeon fight resumes the fight where it stood, instead of counting as a flee that fails the run (dungeon-fights' rule, kept in one named place so it can be flipped). The maintainer asked for this on 2026-11-28, if it is possible.

Today a battle record keeps the team snapshots and the outcome, not the orders given, and the engine runs in real time in the browser, so nothing is left to resume from. A spike should first answer whether the engine replays the same fight from its snapshots, its seed and a log of orders with their ticks (then each order is sent to the server as it is given, and a reload replays the log to the moment it stopped), or whether the state must be saved outright. Neither may let a player undo a turn by reloading.
