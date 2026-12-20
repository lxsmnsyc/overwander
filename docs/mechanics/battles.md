# Battles

Battles in Overwander are fought in **real time** rather than in turns. Each
pokemon winds up a move, the move lands, and that move then has to cool down
before it can be used again. Two pokemon with quick moves trade several times
while a third is still charging a Solar Beam.

Players do not choose moves during a fight. Each pokemon picks for itself, and
will not choose a move that would do nothing.

Fights come from five places: **raids** at a lair, the **trainers** a walk runs
into, **Team Rocket** stops, a **gym seat** another player is holding, and a
**duel** two players opened between themselves.

This page covers how a fight itself runs. The rest is on its own page:

| Page                                   | What it covers                                      |
| -------------------------------------- | --------------------------------------------------- |
| [Raids](raids.md)                      | Lairs, lobbies, the boss, mythical and shadow raids |
| [Who you fight](battle-opponents.md)   | Trainers, the league, Team Rocket, gym seats, duels |
| [Costs and rewards](battle-rewards.md) | What a fight costs, what it pays, what it locks     |

## How a move resolves

| Stage           | What happens                   | How long                                       |
| --------------- | ------------------------------ | ---------------------------------------------- |
| **Wind-up**     | The pokemon gathers itself     | About 1.7 seconds                              |
| **Travel**      | The move is on its way         | A quarter second, or the flight time it names  |
| **Landing**     | It hits, and the effect lands  | Instant                                        |
| **Carrying on** | Multi-step moves continue      | Another wind-up per step                       |
| **Cooldown**    | That move cannot be used again | Set by the move's PP, less what Speed buys off |

**A move is in the air for a moment.** Most take a quarter of a second between
going off and landing, which is the time a swing takes. Anything thrown names
its own flight time, twice that, and is drawn crossing the field. It is a real
gap: a pokemon that faints or interrupts the attacker during it does so before
the hit arrives.

**Priority shortens the wind-up.** Each point of a move's priority takes time
off it, so Quick Attack visibly comes out faster than a slower move that started
earlier.

**PP is a rate, not a pool.** Nothing runs out during a fight. Instead a move
may be used its full PP's worth of times every three minutes: a 35 PP Tackle
returns about every five seconds, a 5 PP Hyper Beam about every thirty-six.
Strong moves are rationed by the clock.

**Speed shortens every cooldown.** There is no turn order to win in a real-time
fight, so what Speed buys is throwing the same move oftener: every 512 points of
Speed halves what is left of the wait, closing on 95% off without ever quite
getting there. A pokemon at 170 waits a fifth less than the move asks, one at
500 waits half as long, and one at 1,500 is down to a sixth. Nothing is ever
wasted on a stat that has run out of room. It is the stat as it stands at that
moment, so an Agility, a Choice Scarf, Swift Swim under rain and paralysis all
show up in how often a pokemon acts.

**A wind-up can be interrupted.** Flinching stops it, and so does the target
fainting. A move that has already landed cannot be taken back.

**Switching is a walk across the field**, not a disappearance. The pair change
places in front of everybody, the one crossing keeps winding up whatever it had
started, and anything aimed at it, a wind-up, a channel or a move already in the
air, follows the swap onto whoever took the spot. Switching out of a hit is
therefore switching somebody else into it. Only **Teleport** takes its user out
of the world: that one interrupts, stops both ends acting, and cannot be touched
while it goes.

**Some moves take several steps.** Dig spends time underground, Thrash swings
repeatedly, Teleport disappears before it leaves. Each further step takes about
as long as the original wind-up.

### Move selection

A pokemon will not spend a wind-up on a move that resolves to nothing: an immune
target, a status the target already has, Dream Eater against something awake,
Counter with no hit to return, and so on. A wind-up costs time, a cooldown and
an opening, and a failed move spends all three.

**Nothing stands still.** Every pokemon fights knowing two moves more than it
was brought in with: a plain **Attack** and **Switch**. Attack is ten power,
thrown as whatever the pokemon is: a Charmander's swing is Fire, a Geodude's is
Rock. Nothing teaches either and neither is in a learn set; they are simply
what a pokemon does with its hands and its feet. Attack is far too weak to be
worth choosing, which is the point: it fills the gaps while the real moves
cool, and it never displaces one of them.

**Attack and Switch have no cooldown.** They can be cast again the moment a
cast ends. The trainer gives one order every 250 ms and a cast takes its own
time, which already ration them, and the AI's scoring keeps them rare: Attack
scores below every real move, and Switch below Attack except in a bad spot. A
cooldown on either would only stop a pokemon from doing the one thing left to it.

**Switch walks the pokemon off the field for a teammate.** It takes no move
slot, it is the same swap the self-switch moves make (the strongest teammate on
the bench comes in, and it does nothing with nobody to bring in or while either
end is trapped), and its priority is +4: the wind-up is 40 frames instead of
104, so a pokemon can still get out before a hit it sees coming. Pursuit catches
it like any other swap. Players give no orders, so it is the trainer that casts
it, when its unit is in a bad spot (see the AI page). A raid boss has no bench
and never switches.

A pokemon shut out of its move set entirely, the swing included, **Struggles**
instead, and pays a quarter of its health for it. Waiting on a cooldown and
having nothing at all are different states, and they get different answers.

### Animation

A pokemon **winding up** gathers itself: one gesture, repeated, for however long
the wind-up lasts. What it is about to throw makes no difference to it, since
the throw is the next part.

A pokemon **throwing** plays the closest thing to that move its sheet actually
has, fitted to the moment the move is in the air so the gesture ends as the hit
lands. Sprite sheets differ, since a Machop has a punch and a Magikarp does not,
so a Fire Punch punches on one pokemon and swings on another.

The visible result is that speed can be seen: a slow move is a long gathering,
and Quick Attack is a short one.

**A move looks like what it is.** A contact move lands as a jab, a hit, a slam
or a fist, picked by its type and its power. A guard closes in, a boost runs
upward, a drain pulls health back, sound carries across the gap, powder drifts,
and a psychic move already has hold of its target on the way over. A stat change
is drawn as chevrons on whoever moved, rising for a raise and falling for a
drop, coloured by which stat it was. Reflect, Light Screen and Safeguard put up
a pane of coloured glass over the middle of the team.

**A blow is drawn in the type that dealt it.** The mark is lit for a weakness,
drained toward grey for a resistance, and the type's own colour in between. A
move that strikes five times lands five marks, and only a move that never landed
leaves a colourless one.

Weather arrives over the field rather than over whoever called for it. In a raid
it is drawn over the side that called it, since that is the side it is doing
anything for.

None of this affects the fight itself.

## Damage

```text
damage = base damage × critical × roll (0.85 up to 1.00) × type matchup × same-type bonus
```

| Part                | Effect                                                    |
| ------------------- | --------------------------------------------------------- |
| Critical hit chance | 1 in 16, raised by moves and items that sharpen it        |
| Critical hit damage | ×2, ignoring defence buffs that would have blunted it     |
| Same-type bonus     | ×1.5 when the move matches one of the user's types        |
| Type matchup        | The full type chart, applied once per type the target has |
| Random roll         | Between 0.85 and 1.00                                     |

A critical hit ignores the attacker's _lowered_ attack buffs and the defender's
_raised_ defence buffs, and nothing else, so a sweeper that has been snarled at
still lands its criticals properly.

Three things block a move outright before any of this: the type chart's own
immunities, **powder** moves against Grass types, and **Ground** moves against
anything airborne. A Flying or floating pokemon can be dragged back to earth, at
which point Ground moves reach it.

Physical moves use Attack against Defence and special moves use Special Attack
against Special Defence. A few fixed-damage moves ignore the formula entirely.

## Statuses and weather

There are fifty-five statuses. Six of them **follow a pokemon out of the
battle**: poison, bad poison, sleep, paralysis, burn and freeze. The rest,
including confusion, flinching, seeding, trapping, hiding and floating, end with
the fight. A pokemon can leave a raid both poisoned and asleep.

Statuses that chip away do so on a clock, since there are no turns. Every **two
seconds**, which is roughly one move and what a turn used to be worth:

| What is chipping | How much of the maximum it takes            |
| ---------------- | ------------------------------------------- |
| **Poison**       | An eighth                                   |
| **Bad poison**   | A sixteenth, growing with each bite         |
| **Sand, hail**   | A sixteenth, to whoever is not built for it |

A status that runs out on its own runs out on that clock too:

| Status                      | How long it lasts                          |
| --------------------------- | ------------------------------------------ |
| Flinching                   | 2 seconds                                  |
| Recharging after a beam     | 2 seconds                                  |
| Sleep                       | 4 seconds                                  |
| Confusion                   | 4 to 10 seconds                            |
| Freeze                      | 10 seconds, or until a Fire move thaws it  |
| Being trapped               | 8 seconds, biting every 2                  |
| Reflect, Light Screen, Mist | 10 seconds                                 |
| Aurora Veil                 | 10 seconds                                 |
| Weather                     | 10 seconds                                 |
| A disabled move             | 8 seconds                                  |
| Perish Song                 | 8 seconds, and then whoever heard it falls |

Poison, bad poison, burn and paralysis have no clock at all: they last until
something cures them. A full-paralysis stumble costs the pokemon 2 seconds
before it may try again.

A held berry cures a status the moment it lands, before the first move is cast.

A fight met on the road is fought **under the sky that was over it**: a trainer
or a grunt standing in the rain fights in the rain, and the sky is kept with the
battle so a replay runs under the same one. Raids, duels and gym seats are
fought under a clear sky whatever the world is doing.

There are nine kinds of weather, from plain sun and rain up to the extreme
forms. A raid changes who a new sky covers: see [Raids](raids.md).

## Mega Evolution

A pokemon holding its own **Mega Stone** takes its Mega shape as it takes the
field. There are 97 Megas, from Mega Venusaur to Mega Baxcalibur, worn off 92
stones (one stone serves both Meowstic, both Magearna and every Tatsugiri).
Rayquaza needs no stone: it Mega Evolves if it knows Dragon Ascent. Zygarde's
stone works only on its Complete Forme, so a Zygarde holding one Mega Evolves
the moment Power Construct makes it Complete.

**One pokemon on a team Mega Evolves in a fight.** Where several hold a stone
that fits them, it goes to the highest level. A tie on level goes to the bigger
Mega by base stat total, and a full tie to whoever stands earlier in the party.
Each side of a fight has its own.

A Mega keeps its catch's ability and **wears the Mega's own on top**, the way an
Origin Forme does. Where the line can already have that ability, the Mega wears
another instead:

| Mega         | Wears           | In place of      |
| ------------ | --------------- | ---------------- |
| Scizor       | Tough Claws     | Technician       |
| Tyranitar    | Sand Force      | Sand Stream      |
| Blaziken     | Reckless        | Speed Boost      |
| Medicham     | Iron Fist       | Pure Power       |
| Latias       | Friend Guard    | Levitate         |
| Latios       | Tinted Lens     | Levitate         |
| Abomasnow    | Thick Fat       | Snow Warning     |
| Audino       | Triage          | Healer           |
| Diancie      | Queenly Majesty | Magic Bounce     |
| Dragonite    | Gale Wings      | Multiscale       |
| Chimecho     | Punk Rock       | Levitate         |
| Absol Z      | Sniper          | Sharpness        |
| Scrafty      | Stamina         | Intimidate       |
| Chandelure   | Cursed Body     | Infiltrator      |
| Chesnaught   | Iron Barbs      | Bulletproof      |
| Greninja     | Technician      | Protean          |
| Malamar      | Unaware         | Contrary         |
| Barbaracle   | Rock Head       | Tough Claws      |
| Crabominable | Guts            | Iron Fist        |
| Drampa       | Analytic        | Berserk          |
| Falinks      | Moxie           | Defiant          |
| Baxcalibur   | Ice Scales      | Thermal Exchange |

The stone glows over the pokemon's head for the rest of the fight, with a Key
Stone over Mega Rayquaza. That is how a watcher can tell, since not every Mega
has been drawn yet: one that has not is drawn as its ordinary self.

### Primal Reversion

A Kyogre holding a **Blue Orb** or a Groudon holding a **Red Orb** takes its
Primal shape as it takes the field. It is not a Mega Evolution: it works the way
an Origin Forme does, so every holder changes and none of them takes the team's
one Mega. Primal Kyogre wears Primordial Sea and raises heavy rain, and Primal
Groudon wears Desolate Land and raises harsh sunlight. Either sky holds while
its Primal stands and shuts every ordinary weather out, and the orb floats over
it the way a stone does over a Mega.

## Terastallization

A pokemon holding a **Tera Orb** takes its **Tera type** as it takes the field,
and keeps it for the rest of the fight, through switching out. It is **one a
side a fight**: the first holder to take the field takes it.

- A Terastallized pokemon is hit as its Tera type alone. Nothing changes that
  type for the rest of the fight: Soak, Roost and a form change all leave it.
- Its moves of the Tera type get the same-type bonus, **×2** when the Tera type
  is one of its own types too (×2.25 with Adaptability). Its own types keep
  their ×1.5.
- A Tera-type move weaker than **60 power** is raised to 60, unless it strikes
  several times or has priority.
- **Tera Blast** takes the Tera type, and lands as a physical move when the
  user's Attack is higher than its Special Attack.

Every catch has a Tera type of its own, rolled when it is caught: usually one
of its own types, and one time in twenty any of the eighteen. **50 Tera Shards**
of a type change it to that type for good. A prize from a
[Tera raid](raids.md#tera-raids) keeps its boss's Tera type instead. Ogerpon's
mask decides its Tera type, whatever the catch's own.

A pokemon holding a Dynamax Band, a Mega Stone, a Zenith Shard or a Z-Crystal
never Terastallizes, and a Terastallized pokemon never Mega Evolves.

## Dynamax

A pokemon holding a **Dynamax Band** grows the first time its HP falls from half
or more to under half. It is **one a side a fight**, with nothing to press.

- A Dynamaxed pokemon has **twice its HP**, and keeps the size for its next
  **three moves**. Then it shrinks back with the share of HP it had.
- Every move it throws goes off as the **Max Move** of its type, and a status
  move as **Max Guard**. A Max Move hits at 90 to 150 power by what the move it
  replaces hits with (70 to 100 for Fighting and Poison), and each type's leaves
  something behind: a weather, a terrain, a stage raised on its own side or a
  stage dropped on the other.
- A pokemon with the **Gigantamax Factor** throws its **G-Max Move** in place
  of the Max Move of its type. Feeding **Max Mushrooms** to one of the 40
  species with a Gigantamax form gives it the factor for good, and a Gigantamax
  boss caught from a [Max Raid](raids.md#totems-and-max-raids) already has it.
- Nothing flinches it or holds it to part of its move set, and nothing but its
  own move sends it off the field. One-hit KO moves, the moves read off weight,
  Disable, Encore, Torment, Instruct and anything that forces a switch do
  nothing to it. Behemoth Blade, Behemoth Bash and Dynamax Cannon hit it twice
  as hard.

A pokemon that is Terastallized, or that holds a Mega Stone, a Zenith Shard or a
Z-Crystal, never Dynamaxes.

## Zenith forms

A **Zenith** is this game's own answer to a Mega, for a final stage that has
none. A pokemon holding its own **Zenith Shard** takes its Zenith shape as it
takes the field. There are 478: Kanto's 49, Johto's 40, Hoenn's 50,
Sinnoh's 54, Unova's 69, Kalos's 26, Alola's 60, Galar's 54, Hisui's 16 and
Paldea's 60, from Zenith Butterfree to Zenith Paldean Tauros.

- A Zenith's base stats total **100 more** than its pokemon's, none of it in
  HP, and some take a new type: Zenith Arcanine is Fire and Dragon, Zenith
  Ninetales Fire and Ghost.
- It keeps its catch's ability and **wears the Zenith's own on top**, one its
  line can never be born with, such as Drought on Zenith Rapidash or Comatose on
  Zenith Snorlax.
- **One pokemon on a team reaches its Zenith in a fight**, picked the way the
  Mega is. It is apart from the Mega, so a team can field one of each.
- No two Zeniths of one region wear the same ability.
- A pokemon that changes shape keeps its Zenith in every shape. Castform's
  weather shapes, Deoxys's four kept shapes, Rotom's appliances, Wormadam's
  cloaks, Black and White Kyurem, Sawsbuck's seasons and Aegislash's two
  stances each have a Zenith shape of their own, and one shard serves them all.
- A regional final has a Zenith and a shard of its own: an Alolan Ninetales
  holding the Kanto shard stays as it is.
- A pokemon that has a Mega has no Zenith, and neither do Ditto and Unown.
  Zygarde counts as having one: Power Construct can take any Zygarde to the
  Complete Forme, which has a Mega.
- Holding a shard rules out a Z-Move, Terastallizing and Dynamaxing.

Each shard is buried only where its own line lives, in the **prized** band; see
[Items](items.md#the-item-pool).

## Z-Moves

A pokemon holding a **Z-Crystal** turns a matching move into its Z-Move as the
move goes off. There is nothing to press, so the AI and a player get it the same
way.

- A type crystal, such as Firium Z, turns any damaging move of its type into
  that type's Z-Move. The Z-Move is physical or special when the move it
  replaces is, and its power comes from that move: 100 for 55 power or less,
  rising to 200 for 140 or more.
- One of the 17 signature crystals, such as Decidium Z, turns one move of one
  line into that line's own Z-Move, which has its own power and effect.
- **One Z-Move a side a fight.** The first one a side throws spends it for every
  pokemon on that side.
- A status move of a type crystal's type still goes off as itself, with its
  Z-effect paid first. Depending on the move, that raises the user's stages,
  brings it back to full HP, clears its lowered stages, raises its critical hit
  ratio 2 stages, or draws the other side's moves to it, as the mainline
  assigns them. Z-Curse heals a Ghost to full and raises anything else's
  Attack a stage. Memento, Parting Shot, Healing Wish and Lunar Dance get
  nothing, since their Z-effect heals a replacement that never comes in here.
- A Mega, a Zenith, a pokemon holding the stone or shard that would make it
  one, and a Terastallized pokemon never throw a Z-Move.
- A Z-Move is always aimed at one enemy, except Clangorous Soulblaze. Metronome,
  Mimic, Sketch, Mirror Move, Assist, Encore and Instruct never reach one.

## How a fight ends

A fight ends as soon as it can go nowhere: nothing is mid-move, and no surviving
pokemon can act against an enemy. That covers the awkward cases, such as a side
that is alive but permanently unable to do anything.

| Situation                           | Result                                                                 |
| ----------------------------------- | ---------------------------------------------------------------------- |
| One side still standing             | That side wins                                                         |
| Nobody standing, in a raid          | The party wins. A boss taken down with the last of the party is beaten |
| Nobody standing, anywhere else      | A draw                                                                 |
| Both sides standing, nobody can act | A draw                                                                 |

The result appears in a dialog the moment the fight settles, naming the outcome
and what it was worth. Closing it leaves the player standing on the finished
field. Nothing depends on pressing the button: rewards are already granted, and
the result remains on the page.

## See also

- [Raids](raids.md): lairs, lobbies and the raid boss
- [Who you fight](battle-opponents.md): trainers, Team Rocket, gym seats, duels
- [Costs and rewards](battle-rewards.md): purses, prizes and what a fight costs
- [Raising a pokemon](raising.md)
- [Items and gold](items.md)
- [Battle lobbies](duels.md)
- [The battle engine](../engine.md): how the engine works internally
