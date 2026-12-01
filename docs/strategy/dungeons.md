# Dungeon strategy

How landmarks with floors come to the game: syndicate hideouts, explorable legendary lairs, the League tower (Victory Road and the Elite Four in one building), the Battle Frontier, the Endless Stair and the Companion Trail. It is written fresh on today's `main`. PR #141 (`git fetch origin pull/141/head:dungeons`, last commit `cca72e31c`) is a reference for ideas and nothing is merged from it.

## Where things stand

- **The landmarks a dungeon would take over exist as single fights:** `TeamRocket` (and the other syndicates' stops), `LegendaryLair`, `EliteFour`, `Champion` and `FrontierBrain` (the first two of those, the League's lots, change what they do but stay) in `src/data/ids/landmarks.ts`.
- **Caves already show how a walkable layer works** (`src/overworld/cave.ts`, `world-caves.md`): the player leaves the board for terrain of its own, walked on the same grid.
- **What moved since #141 that a fresh build has to follow:**
  - The world's first generation is frozen. Anything placed on the ground goes to the live generation through named `world.draws(key)` rolls, and the fingerprint test must not move (`world-generation`).
  - The server reads and writes Postgres through `src/server/`, with no row policies: each server function decides who may act (`server-reads`, `server-function-validation`).
  - NPCs are `createNpc` folders that talk through forms (`action-forms`).
  - The board draws terrain from the new sheet, with terraces and cliffs (`terraces`, `board-modes`).

## Decided

The spec the earlier design settled stays, unless a batch's questions change it:

- **Names stay off the mainline facilities**, so those can be added later as themselves: the endless climb is the Endless Stair, not a Battle Tower, which is Anabel's in the Frontier.
- **A run.** The entrance is a landmark outside towns, cleared once per window like a raid. Failing lets the player start again from floor 1 in the same window. The party is locked at the entrance, HP, status and fainting carry from fight to fight, and only the player's own medicine heals. Losing any fight ends the run.
- **The League plays by the same run rules** (see "The League" below): locked party, only your own medicine, once per window, a failed tower climb starting again from the tower's first floor.
- **The Endless Stair** is a landmark of its own, locked until the player has beaten a legend (holds any legend's mark). It locks the party too, and only the player's own medicine heals it, except for a full heal after every 8th floor. A climb can start at any time, and the best floor reached is the score.
- **The Summit is where the legends are fought** (decided 2026-11-27). The legends leave the Champion's seat. The Summit is a landmark of its own, locked until the player holds any region's Champion title, and each one seats one legend per window. Floors 1 to 4 are puzzle floors, each a different theme drawn from all the other dungeons' themes, with ace trainers in the rooms and on the stairs. Floor 5 is the legend alone, with their own six.
- **The Companion Trail is the easy one**, after the DPPt partners. A partner NPC meets the player at the entrance and walks the trail with them. Every fight is a double battle with the partner's pokemon on the player's side, driven by the AI, as raids already put several teams on one side. The partner heals the player's party after every other fight. At the exit the partner gives something of their own. Its run rewards are weaker than the other kinds', and its floors carry no puzzles.

  | Partner | Their DPPt route | Partner's pokemon | Trail stands in | Gift                                    |
  | ------- | ---------------- | ----------------- | --------------- | --------------------------------------- |
  | Cheryl  | Eterna Forest    | Chansey           | Forest          | Lucky Egg (Chansey's own held item)     |
  | Mira    | Wayward Cave     | Kadabra           | Cave            | Twisted Spoon (Kadabra's own held item) |
  | Riley   | Iron Island      | Lucario           | Island          | A Riolu egg, as in DPPt                 |
  | Buck    | Stark Mountain   | Claydol           | Volcano         | Flame Orb                               |
  | Marley  | Route 228        | Arcanine          | Rough route     | Quick Claw                              |

  The gift comes on the first clear only, and later clears pay a little gold. Buck's and Marley's gifts are this game's own picks, since the mainline gives none.

- **Floors are walked on the board**, the way the mainline games' hideouts and caves are, never drawn as a map inside a dialog. How a floor is generated is under "Floor generation" below.
- **Trainers engage by line of sight.** A wild guardian horde is a cell walked into.
- **The seven kinds:**

  | Kind            | Replaces                                                                                                  | Floors                                                                                                             | Who fights                                                                                                                    | At the end                                                         |
  | --------------- | --------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
  | Hideout         | The syndicate boss's rare roll on its stop, which keeps only its grunts                                   | Several, each with a puzzle theme                                                                                  | Grunts in the rooms, an executive at the stairs                                                                               | The syndicate boss                                                 |
  | Legendary lair  | Nothing: it stands beside today's single-fight lair, which stays                                          | Several, each with a puzzle theme                                                                                  | Wild guardian hordes of up to 6 of the biome's species, not catchable, stronger each floor                                    | A legendary of the lair beside it, its own roll, which cannot flee |
  | League          | The single fights against each Elite Four member and the Champion, at the `EliteFour` and `Champion` lots | 8 in one tower: Victory Road (floors 1 to 3, each with a puzzle theme), a landing, then the ladder (floors 4 to 8) | Victory Road: ace trainers in the rooms and on each staircase. Tower: each member's own team with their trainers on the floor | The Champion at the top of the tower                               |
  | Summit          | The legend who could take the Champion's seat                                                             | 5: four puzzle floors, each a different theme, then the legend's floor                                             | Ace trainers in the rooms and on each staircase                                                                               | That window's legend, with their own six                           |
  | Battle Frontier | The `FrontierBrain` landmark                                                                              | Seven, in a straight ladder                                                                                        | Trainers with three from the Factory's rental crate, under the Brain's house rule                                             | The Brain                                                          |
  | Endless Stair   | Nothing: it is new, apart from the Frontier                                                               | Endless, in a straight ladder                                                                                      | Trainers, against the player's own team                                                                                       | No end: the floor reached goes on a leaderboard                    |
  | Companion Trail | Nothing: it is new                                                                                        | Several                                                                                                            | Trainers only, fought as double battles beside a partner NPC                                                                  | The partner's gift                                                 |

- **Art:** a hideout is `dark-cobbles` and the `ring-cliff` recoloured slate; a lair floor is the cave exactly as the cave layer draws it. Spinner arrows, barriers, barrier switches and cracked floor are drawn in code, the one agreed exception to "no drawn stand-ins".
- **Entrances share one gate model.** A landmark occupies one tile and the board's camera turns, so a flat building sprite cannot work (cuts from `art/root/image.png` were 1.5 to 2 tiles wide and turned with the camera like a facade, tested in `/demo/board`). Every dungeon entrance is one model on one tile, real geometry in the board's WebGL scene (`src/canvas/three/board-scene.ts`, where cliffs are already geometry that turns with the camera), and the canvas fallback in `src/canvas/overworld/chunk-view/` draws the same shape at its fixed angles. World generation does not change.
  - The model: a two-step stone dais with block lines and a trim band; a stairwell in the middle going down (a dark hole with four steps); four corner pillars about a tile and a half tall joined by a lintel frame; an emblem hanging inside the frame that always faces the camera like a sprite; a beam of light in the trim colour from the emblem down into the stairwell. It is flat-shaded like the cliffs and textured with stone from the root sheet.
  - Each dungeon sets a trim colour, a cap on each pillar (the League gate's gold points, the legendary lair's violet crystals, the others chosen in their own nodes) and an emblem as an outline icon, drawn as the interface's icons are (the League gate a crown, the legendary lair a ball).
  - A cleared gate (this window) greys its emblem and caps and puts the beam out. A locked gate (a region whose badge case is not complete) shows a padlock emblem and no beam.
  - The approved mockup is [mockup.png](../roadmaps/overwander/nodes/dungeon-gate-model/mockup.png), with its source `mockup.html` beside it: an SVG projection, a reference for proportions only.

## The League

Each region's League tower replaces the single overworld fights against the Elite Four members and the Champion. The `EliteFour` lot (chartered in `src/overworld/town.ts`) becomes the League gate, the tower's one door. The `Champion` lot leaves the towns: the charter drops it, its freed lot goes to the trades, and the generation fingerprint test takes the new layout as an intended change (decided 2026-11-28). The `Landmark.Champion` id stays, so stored rows stay readable.

- **The `EliteFour` lot is the League gate**, the door of the League tower. Entering needs the region's full badge case.
- **The League tower is one building and one run of eight floors.** Floors 1 to 3 are Victory Road, with puzzle themes boulders (floor 1), ledges (floor 2) and rotating gates (floor 3), ace trainers in the rooms and an ace on each staircase. Above them is a landing, then floors 4 to 7, one Elite Four member each with their trainers on the floor, and floor 8, the Champion. The party is locked, only the player's own medicine heals, and the tower is cleared once per window.
- **Victory Road is cleared once per region, for good.** Reaching the landing records it. A player's first climb starts at floor 1. Every climb after that starts at the landing, and a loss above the landing restarts there, not at floor 1. There are no exceptions: players who already hold Champion titles start at floor 1 too, because the Champion purse is among the most valuable money in the game.
- **Pay.** Victory Road's room fights pay ace-trainer gold once per window (225k to 540k a run: nine aces, two in the rooms and one on the stairs of each floor), also for a player who chooses to start at floor 1 again. Each member pays 50k to 110k plus their mark. The Champion pays 150k to 300k, only at the top of a climb that reaches floor 8.
- **The Hall of Fame is a list in the League gate's entrance window.** It shows who cleared that region's tower this window. It has no lot, gate or emblem of its own.
- Badges, marks, Champion titles, standings and the `Foe.EliteFour` and `Foe.Champion` quest counters move from the old single fights to the tower.

## Floor generation

PR #141 laid every floor out as a grid of equal 5×5 rooms joined by a random depth-first tree, with one gimmick over the whole floor. This design keeps its solver check and replaces the rest.

1. **Seed.** A floor is seeded by the dungeon's cell, the window and the floor's number, so every player meets the same floor in a window, as with raids. The server derives the same floor to check a run. Nothing on a floor is placed on the world, so the frozen generation and `world.draws` are not involved.
2. **A path plan first.** The floor starts as a graph, not a map:
   - a main path from the entry to the stairs, 4 to 6 rooms on the first floors and 8 to 10 deeper down;
   - puzzle rooms on the main path as gates, the way on opening only once the puzzle is solved;
   - the stairs' guard in the main path's last room;
   - side branches off the path, each ending in a stash, a trainer or a key;
   - 1 or 2 loops, so going back is not always through a dead end.
3. **Rooms.** The floor's rectangle is split by a binary partition, and each part takes a room of its own size, from 5×5 to 11×9 cells. Puzzle rooms take the bigger sizes.
4. **Pathways.** Corridors 1 or 2 cells wide join doorways with L or Z bends. A lair's corridors wander like a cave's, and a hideout's run straight.
5. **Who stands where.** Trainers face down corridors so their line of sight covers the way through. Hordes stand in rooms, and stashes sit at dead ends.
6. **Walls come in pairs.** The rock tiles are drawn as pairs, so every rock cell sits in some 2x2 block of rock: room walls, chasm walls and rocks inside a room are at least two cells thick, and two corridors or rooms never sit one cell apart. A floor or room that breaks this is drawn again (maintainer's rule, 2026-11-27).
7. **Check, then cells.** A search walks the floor from the entry to the stairs, puzzles included. A floor that fails is drawn again, and after a set number of tries the floor settles for a plain maze. Only a floor that passes is laid out in cells on the board.

```
 ┌───────┐        ┌─────────────┐
 │ ENTRY ├────────┤  ICE ROOM   │
 └───┬───┘        │  (gate 1)   │      ┌─────┐
     │            └──────┬──────┘      │stash│
 ┌───┴──┐                │             └──┬──┘
 │trainr│         ┌──────┴──────┐  ┌──────┴──┐
 └──────┘         │  BOULDERS   ├──┤   key   │
                  │  (gate 2)   │  └─────────┘
                  └──────┬──────┘
                    ┌────┴────┐
                    │ guard + │
                    │ STAIRS  │
                    └─────────┘
```

## Puzzles

A floor has one puzzle theme, as a gym has one gimmick: the first puzzle room teaches it, the second is harder, and a third, where there is one, guards a stash instead of the way on.

The table below is the first set as built. The maintainer's review of rendered rooms (2026-11-29) sends most themes back for a rework: tree-built layouts, room sizes per theme and puzzles that span rooms. [dungeon-puzzles.md](dungeon-puzzles.md) holds that direction and the mainline puzzles it draws on.

| Puzzle                 | After                                                | How a room is generated                                                                                                                                   |
| ---------------------- | ---------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Ice sliding            | Pryce's and Candice's gyms, Ice Path                 | Rocks scattered, then a search of where each slide stops from the doorway. A layout is kept when the shortest solution is long enough                     |
| Boulders               | Strength caves, boulders onto switches or into holes | Worked backwards: from the solved room, boulders are pulled away from their goals, so the room is always solvable                                         |
| Ledges                 | Victory Road's ledge floors                          | One-way drops between cells. A layout is kept when the exit is reachable and every cell the player can reach still leads to the exit or back to the entry |
| Rotating gates         | Fortree Gym                                          | Turnstiles placed, then a search over every gate's turn for the fewest pushes                                                                             |
| Warp pads              | Silph Co., Mossdeep Gym                              | Islands joined only by pads, a few of which lead back. The pad network is the puzzle                                                                      |
| Conveyors and spinners | Rocket Hideout                                       | Arrow lanes, some with no way off, searched as one-way links between cells                                                                                |
| Barrier switches       | Sunyshore Gym                                        | Two sets of barriers, one open at a time, searched over the switch's state                                                                                |
| Cracked floor          | Sky Pillar                                           | A tile holds once. Falling drops the player to the floor above, never out of the run                                                                      |
| Dark floor             | Flash caves                                          | Pitch black past 2 cells. Illuminate, Flash or the Explorer Kit sees 5                                                                                    |

- **Solvable by an exact search, room by room.** A puzzle is one room with one door in and one door out, and its state never leaves the room. Each theme's search is a breadth-first walk over every state the room can be in (the player's cell plus boulders, gate turns or the open barrier set), with a hard cap: a room over the cap is redrawn. Boulders and cracked floor are built from their solution, so the search only measures them. The floor's own check is reachability over the room graph, a puzzle room counting as a link once its search passed, so it never tracks puzzle state. PR #141 failed here: it placed one gimmick across the whole floor at random and searched the whole floor's state at once, which grew too large and fell back to plain mazes.
- **The solver walks with the player's own `step`**, so the two cannot drift. A test replays the solver's moves through `step` for 200 seeds a depth and checks the exit opens.
- **Difficulty comes from the search**, which knows a room's shortest solution. Each floor depth has a band to land in, and deeper floors take bigger rooms with longer solutions.
- **Nothing locks a player in.** Leaving a puzzle room and coming back resets it, the way a mainline cave resets its boulders. The main path never asks for a field move: Cut, Rock Smash and Surf blocks close side branches only, and keys and locked doors sit on the same floor.
- **Themes by kind:**
  - Hideout: conveyors, spinners, warp pads, barrier switches and locked doors.
  - Legendary lair: ice, cracked floor and dark floors.
  - Victory Road: boulders (floor 1), ledges (floor 2) and rotating gates (floor 3).
  - Companion Trail: none.
  - Summit: floors 1 to 4 take one theme each from every registered theme, none twice in a run.
  - League tower, Battle Frontier and Endless Stair: none. Each floor is one room in a straight ladder.
- **Who checks what.** The browser plays the puzzles. The server checks what moves a run: fights won, stairs taken in order, and each stash claimed once per window, deriving the floor from its seed to confirm the stash is there. A player who cheats a puzzle skips only the walk, never a fight or a prize.

## Prizes

For now, until play shows they need moving. Everything here is paid in what the game already pays with: gold, items, a caught pokemon at a level with a shiny boost, and awards. Each kind pays once per window, as raids do.

| Kind            | Prize                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Hideout         | Gold for each grunt and executive. The boss pays what a syndicate stop pays today, plus the boss's mark on the first clear                                                                                                                                                                                                                                                                                                               |
| Legendary lair  | A legendary of that lair, which cannot flee, with a 16× shiny boost instead of a raid's 8× and 3 perfect IVs. It is the dungeon's own roll in the UTC window, a separate roll from the raid beside the gate (which may stage another), and its catch is its own prize: a player may take both in one window. Each floor's hordes leave items                                                                                             |
| League          | Victory Road: only what its trainers pay, ace-trainer gold for each room fight once per window. Its floors hold no stashes, and its side branches end in trainers. The road's reward is reaching the Elite Four: on the first clear every later climb starts at the landing. Tower: today's badges, marks and Champion titles, moved from the single fights, plus each member's gold and the Champion's purse at the top of a full climb |
| Summit          | Ace-trainer gold for each room fight and staircase once per window; at the top, the legend's mark (once per account) and the legend purse                                                                                                                                                                                                                                                                                                |
| Battle Frontier | Today's silver and gold symbols, plus gold for each floor                                                                                                                                                                                                                                                                                                                                                                                |
| Endless Stair   | A place on the leaderboard, plus a prize the first time each 8th floor is reached: a Bottle Cap through floor 40, a Golden Bottle Cap from floor 48 on                                                                                                                                                                                                                                                                                   |
| Companion Trail | The partner's gift on the first clear, a little gold after                                                                                                                                                                                                                                                                                                                                                                               |

### Gold

Settled in [docs/debates/dungeon-gold/debate.md](../debates/dungeon-gold/debate.md).

- **A fight pays what the same foe pays as a stop** (`src/overworld/stop/gold.ts`), and the run's end pays its boss's purse. A run that fails is still paid for the fights it won.
- **Once per window.** Each fight's purse is keyed by the dungeon, the window, the floor, the room and the player, the way a stop's is, so a run restarted after a loss refights for nothing it was already paid. A run keeps the window it opened in until it ends (decided 2026-11-28), so its purses, stashes and clear count for that window, never the one the clock has turned to.
- **At most 2 paying fights in a floor's rooms**, plus the stairs' guard.
- **Luck Incense** doubles each purse, as it does every purse today.

| Kind                           | Rooms, each fight                    | Stairs guard                        | End                                                     | A run's mean                                           |
| ------------------------------ | ------------------------------------ | ----------------------------------- | ------------------------------------------------------- | ------------------------------------------------------ |
| Hideout, 3 to 5 floors         | Grunt, 5k to 15k                     | Executive, 40k to 90k               | Boss, 120k to 250k                                      | 440k to 610k                                           |
| Legendary lair, 3 to 7 floors  | Horde, 10k to 25k                    | Horde, 25k to 60k                   | Legendary, 80k                                          | 310k to 620k                                           |
| League: Victory Road, 3 floors | Ace trainer, 25k to 60k              | Ace trainer, 25k to 60k             | Nothing: the landing                                    | 225k to 540k                                           |
| League: tower, 5 floors        | Ace trainer on the floor, 25k to 60k | Member, 50k to 110k plus their mark | Champion, 150k to 300k, only at the top of a full climb | about 885k                                             |
| Summit, 5 floors               | Ace trainer, 25k to 60k              | Ace trainer, 25k to 60k             | Legend, 250k to 500k                                    | about 820k                                             |
| Battle Frontier, 7 floors      | None                                 | Factory trainer, 25k to 60k         | Brain, 200k to 400k                                     | about 600k                                             |
| Endless Stair                  | None                                 | None                                | None                                                    | 2,500 × the floor, once per account, on each 8th floor |
| Companion Trail, 3 to 5 floors | Trainer, 2,500 to 7,500              | Trainer, 2,500 to 7,500             | The partner's gift                                      | 45k to 75k                                             |

The Endless Stair pays no gold per floor, because it has no window and its easy floors would be farmed. Each purse goes through `grantGold` with a reason of its own (`dungeon-reward`, `stair-milestone`), so the ledger shows after release what dungeons pay beside stops and raids.

## The order

| #       | Batch                 | Content                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ------- | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0       | Questions             | Everything under "Still to decide", answered before anything is built                                                                                                                                                                                                                                                                                                                                                                 |
| 1       | Runs                  | The `dungeon_runs` table and migration, the server functions that open, advance, fail and clear a run, the party lock (candy, Nurse Joy and items refuse a locked catch), and the window sweep                                                                                                                                                                                                                                        |
| 2       | Floors                | The floor generator under "Floor generation": path plan, partitioned rooms, corridors, contents and the solver check, in `src/overworld/`, pure and tested                                                                                                                                                                                                                                                                            |
| 3       | Walking               | The floor layer on the board: entering, stairs, line-of-sight trainers, hordes, and leaving                                                                                                                                                                                                                                                                                                                                           |
| 4 and 9 | League                | One tower, one run, shipped whole on one branch: the ladder floors 4 to 8 replacing the single fights, the `EliteFour` lot as the League gate on the shared gate model, the `Champion` lot dropped from the towns and the Hall of Fame as a list in the gate's entrance window (batch 4), and Victory Road's three puzzle floors with the landing (batch 9, after the Victory Road rooms). Players never see a tower without its road |
| 5       | Battle Frontier       | Seven floors under each Brain's house rule, replacing the `FrontierBrain` landmark                                                                                                                                                                                                                                                                                                                                                    |
| 6       | Endless Stair         | The endless ladder and its leaderboard                                                                                                                                                                                                                                                                                                                                                                                                |
| 7       | Companion Trail       | The partner NPCs, the AI partner on the player's side, the heal every other fight, and the gift at the exit                                                                                                                                                                                                                                                                                                                           |
| 8       | Puzzles               | Each puzzle under "Puzzles", with its room generator, its search and a test, plus field-move blocks, keys and ledges on side branches. The work is grouped by the dungeon that uses it: Victory Road rooms (boulders, ledges, rotating gates), lair rooms (ice, cracked floor, dark floor) and hideout rooms (warp pads, conveyors, barrier switches, then keys, locked doors and field-move blocks)                                  |
| 10      | Hideouts              | The syndicate hideouts, which stand on the existing Team Rocket cells and open per window by a draw of their own (1 in 64, zone-free), so the live generation is untouched                                                                                                                                                                                                                                                            |
| 11      | Legendary lairs       | The explorable lairs                                                                                                                                                                                                                                                                                                                                                                                                                  |
| 12      | Standings and rewards | Cleared runs in landmark standings, rewards per kind, release page                                                                                                                                                                                                                                                                                                                                                                    |

## What every batch does

1. **Branch** `dungeon-<slug>`, stacked on the previous batch, linked with `gh stack link`.
2. **Server first:** a run's rules are decided by server functions, and the browser only shows them.
3. **Generation:** nothing placed on the ground moves on the frozen generation.
4. **Look at it** in `/demo/board` with `pnpm dev` and `pnpm db`.
5. **Changeset**, `minor` where something new exists.
6. **Checks:** `pnpm test`, `pnpm typecheck`, `rtk proxy pnpm exec oxlint src test`, and `pnpm test:db` for the run tables.

## Still to decide

Nothing. Hordes leave Heart Scales, then PP Max from floor 3 and Max Revives from floor 5 (left to the planner on 2026-11-29). Victory Road gives no item (settled by the maintainer on 2026-11-27). Past level 100 the Endless Stair's aces grow by gear and training instead of levels, which also sharpens their trainer's skill (settled by the maintainer on 2026-11-29).

## Pace

- **One batch per PR, stacked.** Batch 0's questions come 4 at a time.
