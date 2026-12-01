# Outcome: puzzle-barriers-wing

## Built

- **Barriers is a floor-level `wing` theme with the New Mauville rule.** `src/overworld/dungeon/puzzles/barriers.ts` lays sealed rooms joined by one-cell corridors through the rock. The corridors of the way, and some others, hold one barrier, red (A) or blue (B), in their first or last cell, so the walker cannot walk round it. Stepping onto a red button opens every red barrier and shuts every blue one; a blue button does the reverse. A button of the set already open does nothing, so stepping off and on never undoes a press (no toggle). The walker starts with A open. State is the cell plus the open set, searched with `searchGrid`.
- **Tiles.** `FloorTile.ButtonA = 19` (red) and `ButtonB = 20` (blue) are appended to the enum in `dungeon-floors.ts` (two lines, the only edit there). `Toggle` is no longer used by anything (its enum value stays).
- **The tree and zones.** The way runs entry room, rooms of the theme (1 at depth 0, then 2, 2, 3, 3, 4, 4, 5), stairs room; every corridor of it is a barrier. Rooms off the way hang off any placed room a corridor reaches, up to 4 doors a room. A corridor off the way has a barrier or, 55% of the time, none: rooms joined by open corridors form a zone the walker crosses freely.
- **Sets of the way** are drawn, not alternated: from depth 3 at least one repeat (two corridors in a row need the same set), so the way has fewer presses than barriers, and at least 2 presses that change the set.
- **Buttons.** A zone gets a red and a blue button, in different rooms of the zone when it has more than one, when it meets both sets (the entry room's start counts as A) or, 65% of the time, as a trap when it meets one. So the button the way needs is often in another room of the zone (in the sample below, the first blue button is in the stash dead end behind the entry room). The button the way needs stands off the way across its room (a detour); the other colour stands on it, so the walker steps round it. A press that shuts the way back and on costs the walk to the other colour's button in the zone.
- **No state is cut off from the stairs** by construction (every zone with a button has both colours, reachable freely inside the zone; a zone with none only ever holds the set its barriers need) and by the search in `build` and the wing contract.
- **Wrong presses.** `countWrongPresses(built)` walks the shortest way and counts the buttons one move off it whose press changes the set and leaves the way to the stairs longer. A layout from depth 3 is kept only when it has at least one.
- **Corridors** are routed by A* over (cell, heading) with a price on turns, every cell keeping 2 cells of rock round it (paired rock). Hops of the way are the shortest the floor allows (12, 18, 26 then 36 cells); other corridors are at most 22. A floor where a room cannot be joined within those lengths is drawn again.
- **Checks in `build`.** A layout is kept when it solves, no state is cut off from the stairs, the way presses the buttons the depth asks for, and from depth 3 a wrong press exists. After 60 tries the wing is left unsolvable and the floor is drawn again.
- **Band** `[spine rooms + 1, 120 * (spine rooms + 2)]`. Removed: the toggle switch, `BARRIERS_REGRET`, `findBarrierRegret`, `isSwitchFlipped`, `settleBarrierState`. `readBarrierState` and `isBarrierShut` (used by the board) stay; `readBarrierCells`, `countFlips` (presses that change the set) and `countWrongPresses` are new. `build` is an open room, there only because the spec requires it.
- **Painter and board.** `painters/barriers.ts` draws barriers red and blue (shut solid, open an outline) and buttons as round plates in the set's colour: raised and lit while the set is shut (live), sunk and dim while it is open (pressed). `board-floor.ts` picks the look from the walker's open set. The render tool draws a red button hollow (pressed at the start, A open) and a blue one solid (live).

## Moves per depth

Shortest way, mean over 15 seeds, with the buttons (the toggle layout before it: 79, 121, 155 and 157 moves at depths 0, 3, 6 and 7 over 30 seeds; the first layout's render samples were 63, 158, 262 and 292). Corridor moves are moves outside any room. The walks are longer than with the toggle because the needed button is often in another room of the zone.

| depth | moves | corridor moves | presses | wrong presses |
| --- | --- | --- | --- | --- |
| 0 | 99 | 53 | 1.5 | 1.5 |
| 3 | 153 | 80 | 2.6 | 2.9 |
| 5 | 195 | 107 | 3.1 | 3.7 |
| 7 | 186 | 91 | 2.9 | 4.2 |

About half the moves are still corridor walking. The entry and the stairs room sit in far leaves of the floor (`drawWing` picks the farthest), so the way must cover that distance, and rooms cannot stand closer than two blocks of rock apart.

## Tests

`barriers.test.ts` runs 50 seeds per depth 0 to 7 (was 200) in about 40 s on this machine (about 165 s with the toggle, about 16 min with 200 seeds): the room-level contract, `expectWingContract(spec, 50, [BarrierA, BarrierB])`, hand-room step and solve tests (a pressed button stays pressed, the other colour swaps the sets), an own test over the same seeds (presses, both sets from depth 3, barriers only in corridors, fewer presses than barriers on the way, a wrong press from depth 3, every room entered over some order of presses and every stash and foe cell reached), hideout floors and painter pixels.

## Shared files touched

- `test/overworld/dungeon/puzzles/contract.ts`: `expectWingContract` takes a third argument `shut`, tiles the "open walk" may not cross (barriers are non-wall tiles, so without it the walk passed them).
- `test/overworld/dungeon/puzzles/render.run.ts`: buttons are drawn in their colour, pressed hollow and live solid.
- `src/canvas/dungeon/board-floor.ts`: button marks for the two new tiles (the toggle mark is gone).
- `src/data/overworld/dungeon-floors.ts`: `ButtonA = 19`, `ButtonB = 20`.
- `test/overworld/dungeon/floor-digests.test.ts`: the digest of theme `'6'` changed, no other.
- `dungeon-floors.ts` untouched.

## For the orchestrator: contract change

Please add to `contracts/dungeon-puzzle.md`, "Contract tests", after "a walk over open cells alone never reaches the exit": a theme whose tiles shut ways, such as barriers, passes them as a third argument of `expectWingContract`, `shut`, and the walk may not cross those. (Reverted from this branch as asked.)

## Open

- Acceptance reads "removing any one barrier makes the shortest way shorter". It no longer holds by design: the maintainer asked for corridors in a row that need the same set, and side-corridor barriers never changed the way.
- "Every room has both sets" is read as: the wing holds both sets (from depth 3), not that each room touches both.
- Dead-end and side rooms are enterable only by pressing the right buttons first; the test walks every set and cell state to confirm each is entered.
- Untried in a browser; only the rules and the render are checked.
