# Dungeon puzzles

What the dungeon puzzle rooms should be, after the maintainer reviewed rendered samples of the first set (2026-11-29), and the mainline puzzles of Generations 3 to 5 they draw on. [dungeons.md](dungeons.md) holds the rest of the dungeon design.

## What was wrong with the first set

The first themes (`src/overworld/dungeon/puzzles/`) drop a mechanic into an open room, so the player walks around it. The mainline layouts force every choice.

- **Gates:** one or two rock walls with a turnstile in each gap, every arm one cell long, straight or T-shaped. Fortree Gym stands its gates in open ground with arms of different lengths, L-shapes among them, and walls placed so that they block one arm's sweep, which decides the way each gate can turn.
- **Pads:** several pads lead straight to the exit. In the mainline one chain of pads reaches the exit and the rest are dead ends or lead back.
- **Cracked floor:** the Sky Pillar puzzle only works with the Mach Bike's speed, which the game does not have. Replace it with the Sootopolis Gym rule: step on every tile between the entrance and the exit, and the exit opens only once the whole floor is cleared.
- **Conveyors:** short lanes the walker steps around. The mainline has two kinds: the Seafloor Cavern current, a long forced path with stops in between where the right stops lead to the exit, and the conveyor and stop puzzle, where one arrow throws the walker until a wall, a stop or another arrow, which throws them again.
- **Barriers:** the walker walks around them. New Mauville's barriers seal corridors, so the order of switches is the way through.
- **Ice:** too direct. Mainline ice rooms are wide and open, with a few blockers placed so the stops the walker needs are the puzzle.

## Direction (agreed 2026-11-29)

- **Generate from a tree.** A random tree is rooted at the entrance; each node is a place the walker can stand (a stop, a pad, an island) and each edge is one move of the theme (a slide, a ride, a warp, a push, a barrier opened). One deep leaf is the exit. Everything off the tree is filled with blockers, so the path from the root to the exit leaf is the solution and every other branch is a dead end or leads back. The search over states then confirms the layout instead of drawing it at random.
- **Thin ice is a list.** A path through the room's cells, from the entrance (head) to the exit (tail), visiting each once; every cell off it is rock. The path is drawn dense, turning often and packing its cells side by side, so the open cells touch along many edges and the walker meets wrong turns that strand tiles. A path drawn as a thin corridor has no choice in it and is drawn again.
- **Ice is a list of slides, a tree only to escape a softlock.** The solution is drawn first as a list of directions. Each slide gets a length, and a rock (or the rim) is put just past where it stops; the rock may not lie on an earlier slide's cells. A slide is not undone by sliding back (the walker runs on past where they started), so a stop off the list can be one from which no doorway is reached again. The search looks for such stops. Only when the list's rocks leave one does a rock go in to give it a way out, which grows the list into a tree; a room that cannot be mended so is drawn again. The search also confirms the shortest way is the list itself.
- **Room size per theme.** Each theme declares its own size range in place of the shared `PUZZLE_ROOM` (8 to 11 by 7 to 9 cells), and the floor layout reserves that space before the other rooms. Ice, conveyors and barriers take rooms of about 15 to 20 cells a side.
- **Puzzles that span rooms.** A theme built of rooms (warp pads first, then others that join rooms) is laid out at the floor's level: sealed rooms joined only by the theme's moves, as Silph Co. joins rooms by pads. The floor's treasure, horde and trainer rooms become nodes of the puzzle, so dead ends hold a stash or a fight rather than nothing.
- **Search caps by state.** Themes whose state is only the walker's cell (ice, pads, conveyors, barriers' two sets) are cheap at any size. Themes whose pieces move (gates, boulders) keep a state search and grow with their own cap and fewer pieces.
- **Gates are dropped (2026-12-19).** Fortree is a maze of narrow corridors where a turned gate opens one way and shuts another, so the walker untangles them in an order. Neither open floor nor a row of gates across the room gave that, and no generator was proven that does, so the theme and its code were removed. Victory Road's third floor draws Ice. `PuzzleTheme` 3 and `FloorTile` 12 stay unused. A later try would start from a generator that searches corridor mazes and keeps only rooms that force an order of turns, judged by renders first.
- **Every rework is checked by sight.** Each reworked theme ships with top-down renders of sample rooms for the maintainer before a worker lands it.

## Mainline puzzles, Generations 3 to 5

Entries marked † are from memory and were not confirmed by the sources searched; check them before a node builds on them.

### Generation 3 (Ruby, Sapphire, Emerald, FireRed, LeafGreen)

- **Fortree Gym, Trick House room 6:** rotating gates; room 6 lays them in a more tangled pattern.
- **Mauville Gym, New Mauville†:** floor switches swap two sets of barriers that seal corridors.
- **Trick House:** room 1 hides switches under rocks broken with Rock Smash; room 3 is red and blue doors that swap; room 7 is trainers on spin tiles that switches rotate; room 8 splits into upper and lower levels.
- **Mossdeep Gym:** in Ruby and Sapphire, spin tiles carry the player and switches change where they point; in Emerald, rooms are joined by warp tiles and switches spin parts of the floor.
- **Sootopolis Gym†:** thin ice cracks after one step; every tile must be stepped on to reach the stairs, and a fall repeats the floor.
- **Seafloor Cavern:** Strength boulders in each room, where pushing the wrong one blocks the way, and rocks to break with Rock Smash. A forced current at its entrance† is from memory.
- **Lost Cave (Sevii Islands):** the number of rocks in a room gives the right exit as a clock face (3 east, 6 south, 9 west, 12 north). A wrong exit returns the player to the start; the opposite exit leads to an item.
- **Dotted Hole (Sevii Islands):** the floors hold holes, and the right one to drop through goes in the order up, left, right, down down to the Sapphire. That braille on its walls gives the order† is from memory; the braille in Mt. Ember's Ruby Path is the alphabet alone, with no clue.
- **Silph Co., Saffron Gym†:** warp pad networks. **Rocket Hideout†:** spin tiles. **Icefall Cave†, Seafoam Islands†:** ice and Strength boulders.
- **Lavaridge Gym†:** geysers and hidden holes. **Dewford Gym†:** a dark room that lights up as trainers are beaten.

### Generation 4 (Diamond, Pearl, Platinum, HeartGold, SoulSilver)

- **Veilstone Gym:** in Diamond and Pearl, sliding walls; in Platinum, punching bags pushed along their poles slide the whole length and smash the tire piles in their way, which come back each time the player enters.
- **Snowpoint Gym:** ice sliding, with snowballs that block lanes until broken.
- **Sunyshore Gym†:** gear walkways that rotate at a button. **Canalave Gym†:** lifts. **Pastoria Gym†:** switches raise and lower the water. **Hearthome Gym, Platinum†:** a dark room.
- **Mahogany Gym†, Ice Path†:** ice sliding. **Blackthorn Gym†:** boulders pushed into holes fall to fill the floor below. **Ecruteak Gym†:** an invisible path over pits. **Azalea Gym, HeartGold and SoulSilver†:** spider carts on switched tracks.
- **Team Rocket HQ, HeartGold and SoulSilver†:** Persian statue alarms and arrow tiles.

### Generation 5 (Black, White, Black 2, White 2)

- **Chargestone Cave:** blocks and boulders pushed toward the large charged crystals, some into pits. That pushed stones slide until they hit something† is the maintainer's memory, not yet confirmed.
- **Nimbasa Gym†:** a rollercoaster whose track switches change the route. **Twist Mountain†, Icirrus Gym†:** ice; the gym slides platforms.
- **Mistralton Gym†:** cannons that launch the player between platforms. **Driftveil Gym†:** lifts. **Castelia Gym†:** honey walls broken through. **Opelucid Gym†:** bridges raised and lowered.
- **Relic Castle†:** quicksand that drops the player to the floor below. **Strange House, Black 2 and White 2†:** furniture that moves between visits.

### How they map to the dungeon

- **Sliding pushes** (Chargestone's stones, Platinum's punching bags) are ice sliding and Strength together: one new theme, or a variant of the boulder rooms.
- **Clue rooms** (Lost Cave, Dotted Hole) are a chain of rooms, not one room: a floor-level structure whose tree is a single path, every wrong exit or hole leading back to the start.
- **Whole-room switches** (Sunyshore's gears, Pastoria's water, Mossdeep's floor spins) change the room at once, so they need a state search rather than a fixed tree.

## Sources

- [Lost Cave, Bulbapedia](https://bulbapedia.bulbagarden.net/wiki/Lost_Cave), [FireRed and LeafGreen walkthrough part 19](https://bulbapedia.bulbagarden.net/wiki/Walkthrough:Pok%C3%A9mon_FireRed_and_LeafGreen/Part_19), [Game8](https://game8.co/games/Pokemon-FireRed-LeafGreen/archives/585177)
- [Dotted Hole, Bulbapedia](https://bulbapedia.bulbagarden.net/wiki/Dotted_Hole), [Mt. Ember, Bulbapedia](https://bulbapedia.bulbagarden.net/wiki/Mt._Ember), [FireRed and LeafGreen walkthrough section 18](https://bulbapedia.bulbagarden.net/wiki/Appendix:FireRed_and_LeafGreen_walkthrough/Section_18), [Back to Mt. Ember, StrategyWiki](https://strategywiki.org/wiki/Pok%C3%A9mon_FireRed_and_LeafGreen/Back_to_Mt._Ember)
- [Veilstone Gym, Bulbapedia](https://bulbapedia.bulbagarden.net/wiki/Veilstone_Gym), [Guidestrats](https://guidestrats.com/pokemon-platinum-maylene/)
- [New Mauville, Bulbapedia](https://bulbapedia.bulbagarden.net/wiki/New_Mauville)
- [Trick House, Bulbapedia](https://bulbapedia.bulbagarden.net/wiki/Trick_House), [StrategyWiki](https://strategywiki.org/wiki/Pok%C3%A9mon_Ruby_and_Sapphire/Trick_House)
- [Spin tile, Bulbapedia](https://bulbapedia.bulbagarden.net/wiki/Spin_tile), [Mossdeep Gym, Thonky](https://thonky.com/pokemon-ruby-sapphire-emerald/mossdeep-gym)
- [Seafloor Cavern, StrategyWiki](https://strategywiki.org/wiki/Pok%C3%A9mon_Ruby_and_Sapphire/Seafloor_Cavern), [Thonky](https://thonky.com/pokemon-ruby-sapphire-emerald/seafloor-cavern)
- [Chargestone Cave, Bulbapedia](https://bulbapedia.bulbagarden.net/wiki/Chargestone_Cave), [Gamer Guides](https://gamerguides.com/pokemon-black-white/guide/story-walkthrough/gym-6/chargestone-cave), [Supercheats](https://www.supercheats.com/pokemon-white-2/walkthrough/chargestone-cave)
- [Gym puzzles, Gfinity](https://www.gfinityesports.com/article/pokemon-gym-puzzles-that-will-challenge-you-to-the-core), [PokéBase](https://pokemondb.net/pokebase/404954/what-are-all-of-the-various-gym-puzzle-types-to-solve-the-games)
