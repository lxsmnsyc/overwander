# Gyms and the league

Three kinds of landmark fight rather than help, and each is worth something
that is kept for good.

| Who                | What they field                                     | What beating them is worth                                            |
| ------------------ | --------------------------------------------------- | --------------------------------------------------------------------- |
| **Gym leader**     | Five of their gym's type and their signature, 45-65 | Their badge, a purse of 20,000 to 50,000, and a machine of their type |
| **League tower**   | Each Elite Four member's own six on their floor, then the Champion's named six | Each member's mark and 50,000 to 110,000, the Champion's title and 150,000 to 300,000 at the top, and 25,000 to 60,000 for each trainer on the way |
| **Battle Frontier** | Six Factory trainers on the way up, then the Brain's own three at level 100, or one at the Hall | A symbol or a print, silver or gold, a purse of 200,000 to 400,000 at the top, and 25,000 to 60,000 for each trainer on the way |

What a beaten expert leaves is a **stash**, rolled the way an item cache is: one
to three kinds, one to three of each, the best of them set by the band below and
the rest no better. A special is only ever one piece.

| Who               | Scarce | Rare  | Prized | Special   |
| ----------------- | ------ | ----- | ------ | --------- |
| **Executive**     | 70%    | 25%   | 5%     | -         |

The League tower leaves no stash.

A gym leader's sixth is always the one pokemon they are known for, whatever the
other five roll. The five are drawn from every region rather than from the one
their gym stands in. The Elite Four are built the same way, down to the
signature.

## The League tower

The Elite Four and the Champion are no longer single fights in town. Each
town's Elite Four lot is the **League gate**, the door of that region's League
tower, and the Champion's lot is gone from the towns. The tower belongs to one
league for good. It opens only to a player holding that league's whole badge
case, and shows locked to anybody else.

- **The climb.** The tower is one run of eight floors. Floors 1 to 3 are Victory
  Road, and above them is the landing. Floors 4 to 7 hold one Elite Four member
  each, in the league's order, with two of their trainers on the floor. Floor 8
  is the Champion alone.
- **Victory Road.** Each road floor has one puzzle theme: boulders on floor 1,
  ledges on floor 2 and rotating gates on floor 3. Two ace trainers stand in
  its rooms and one on its stairs. It holds no stash, and each side branch
  ends in one of those two trainers.
- **Where a climb starts.** A player's first climb of a region's tower starts
  at floor 1, whatever titles they hold. Climbing from floor 3 onto the
  landing records the road for that region, for good. After that the gate
  offers two starts: the landing, which it picks by default, or floor 1.
- **The run rules.** The party is locked at the gate, only the player's own
  medicine heals it, and a lost fight ends the run. The next climb starts at
  floor 1 again until the road is recorded, and at the landing after.
- **The pay.** Each member pays their mark and 50,000 to 110,000. Each trainer
  pays 25,000 to 60,000, Victory Road's aces included. The Champion pays
  150,000 to 300,000 and the league's title, at the top of the climb. Badges,
  marks and titles are kept for good. Each mark, the title and each trainer's
  purse are paid once per tower in each three-hour window, and the tower is
  cleared once per window. No item stash is paid.
- **The Hall of Fame.** The gate's entrance window lists who has cleared the
  tower this window, first clear first.

## The Summit

The legends no longer take the Champion's seat. They are fought at the
**Summit**, a dungeon of their own.

- **The gate.** A Summit is a gate out in the country, about as rare as a
  Battle Frontier facility: roughly one chunk in seventy holds one. None stands
  underground. The gate shows a peak with a flag in a slate-blue trim.
- **The lock.** A Summit opens only to a player who holds any region's
  Champion title. To anybody else it shows locked, and the entrance says "Only
  a Champion may climb."
- **The seated legend.** Each Summit seats one legend per three-hour window,
  rolled from the gate and the window. The entrance window names who waits at
  the top before the player picks a party. A run keeps the legend of the window
  it opened in.
- **The climb.** One run of five floors. Floors 1 to 4 are puzzle floors, each
  with a different theme, drawn from every theme the game has, so no theme
  comes twice in a run. While fewer than four themes exist, the floor left over
  has plain rooms. Two ace trainers stand in each floor's rooms and one on its
  stairs, raised at the legend's own level. The floors hold no stash, and each
  side branch ends in a trainer. Floor 5 is one room with the legend alone,
  fielding their own six.
- **The run rules.** The party is locked at the gate, only the player's own
  medicine heals it, and a lost fight ends the run. The next climb starts at
  floor 1. A Summit is cleared once per window.
- **The pay.** Each ace pays 25,000 to 60,000, once per Summit and window. The
  legend pays 250,000 to 500,000 once per window, and their mark. The mark is
  granted once per account. A later clear of the same legend counts a win on
  the shelf. Any legend's mark counts toward the Legend Breaker title.

## The Endless Stair

A climb with no top, for players who have beaten a legend.

- **The gate.** An Endless Stair is a gate out in the country, standing alone,
  about as rare as a Battle Frontier facility: roughly one chunk in sixty-five
  (1.6%) holds one. None stands underground. The gate shows stairs climbing with an
  arrow, in a teal trim (proposed, awaiting the maintainer's approval).
- **The lock.** It opens only to a player who holds any legend's mark, the
  same test as the Legend Breaker title. To anybody else it shows locked, and
  the entrance says "Only a trainer who has beaten a legend may climb."
- **No window.** A climb can start at any time and is never cleared. A lost
  fight ends the run, and the next climb starts at floor 1. A run walked away
  from ends after an hour idle, as every run does.
- **The floors.** Each floor is one room with one ace trainer before the
  stairs. Each floor of a gate keeps its ace, in their own class's coat, and
  the party they field is drawn afresh for every climb. They field as many
  pokemon as the player brought, and one more every 16 floors, up to six.
- **The levels.** The ace's party follows the run party's strongest member.
  Floor 1 stands 5 levels under it and each floor adds 1, so floor 6 meets it
  and floor 48 stands 42 above it, never past level 100. It reads the
  strongest rather than the mean, so a party of low fillers carried by one
  strong pokemon cannot keep the floors easy. The rule is `getStairLevels` in
  `src/data/overworld/dungeon-stair.ts`.
- **The run rules.** The party is locked at the gate and only the player's own
  medicine heals it, except for a full heal (health and status, fainted ones
  included) once the ace of every 8th floor is beaten.
- **The score.** The best floor reached is the player's score, kept per
  account whichever gate they climbed. The entrance shows the player's best and
  rank, then a leaderboard, highest floor first. Of two equal floors the one
  reached first ranks higher. A climb that never left floor 1 has no score.
- **The pay.** No fight pays gold. The first time an account reaches each 8th
  floor it is paid a **Bottle Cap** (floors 8 to 40) or a **Golden Bottle Cap**
  (floor 48 on), and 2,500 gold times the floor: 20,000 on floor 8, 120,000 on
  floor 48. A Luck Incense or an Amulet Coin on the buddy raises it, as it
  raises every purse (see [Gold and auctions](economy.md)).

## The Battle Frontier

Past the league stands the **Battle Frontier**, one to a region. A facility is
kept by its Brain. What makes one different from a champion is not the party but
the **rule**: a Frontier fight is **three a side** everywhere but the Hall, and
the house adds its own terms on top.

A house is a dungeon run of **seven floors**, entered at the house itself, with
no separate gate. Floors 1 to 6 are one room each with a **Factory trainer** on
the stairs, three out of the rental crate. Floor 7 is the Brain alone. The run
rules are every dungeon's: the party is locked at the door (three at most, one
at the Hall), only your own medicine heals it, losing any fight ends the run,
and a house is cleared once per window. **Every fight of the run is fought under
the house's rule**, the Factory trainers' as well as the Brain's. A rule drawn
for a fight (the Pike's curtain, the Arcade's wheel, the Factory's table, the
Dome's answer) is drawn once for that fight and stays the same if the page is
reloaded.

Each Factory trainer pays 25,000 to 60,000 and the Brain 200,000 to 400,000,
once per window. The rooms hold nobody and pay nothing. A Luck Incense or an
Amulet Coin raises every purse.

Hoenn's houses:

- **Brandon** keeps the Battle Pyramid, which is walked with nothing in hand. No
  held item on either side counts for the length of the fight, and what a
  pokemon is holding is not spent, only left at the door.
- **Greta** keeps the Battle Arena, which is judged rather than waited out.
  After 10 turns the fight stops and whichever side has kept the greater
  **share** of what it brought takes it. Bringing something enormous is worth
  nothing on its own, and an even fight is a draw.
- **Lucy** keeps the Battle Pike, which is walked through a curtain. What is
  behind it is drawn when the challenge is accepted, and your three arrive
  poisoned, burned, paralysed, asleep, or mended. One room in five is the kind
  one, and it heals whatever walked in. Hers arrive as they are, since the house
  does not walk through its own rooms. What the curtain leaves comes out with
  the party the way any status does, so a poisoned three walk out poisoned.
- **Noland** keeps the Battle Factory, where nothing on the field belongs to
  anybody. For each fight of the run the house lays 6 rented pokemon on the
  table, you pick 3, and the trainer draws their own 3 out of the same crate.
  Your box stays where it is: nothing of yours is fought with, so nothing of
  yours is hurt, spent or fed candy for it. The crate is every species an expert
  could field, from every region, so the Factory gets harder with each
  generation the game registers rather than easier.
- **Spenser** keeps the Battle Palace, where nobody fights on orders. Every
  pokemon on the field, his and yours, picks its moves by its own **nature**.
  One whose nature raises Attack, Special Attack or Speed leans towards
  attacking. One whose nature raises a defence leans towards status and setting
  up. The five neutral natures have no leaning and fight as they always do.
- **Anabel** keeps the Battle Tower and asks nothing at all: three of hers
  against three of yours, under the ordinary rules. She is the house the other
  four are read against, and she brings the hardest hand in the game to make up
  for having no rule to hide behind.
- **Tucker** keeps the Battle Dome, and the Dome names nobody in advance. Every
  foe's three, his and his trainers', are drawn the moment your party is frozen
  for that fight, one apiece against what you brought, so whatever you field, he
  arrives carrying the answer to it. There is no lineup to read before you
  commit and no cover team that works, which makes his the one house where
  bringing your best three is a worse plan than bringing three that are hard to
  answer. His pokemon come out of the same crate the Factory rents from, so the
  Dome gets harder with each generation the game registers.

In the Palace a nature decides who is aimed at as well. Everywhere else a
pokemon concentrates fire on the biggest threat on the field, but an attacking
nature goes the other way and picks off whatever is nearest to going down, while
a defensive one leans harder into the threat. A leaning is a preference and not
a rule, so nobody walks past a finishing blow and nobody casts something that
would do nothing. It makes the Palace the one house where which three you bring
is a question of who they are rather than of what they cover.

Sinnoh keeps a Frontier of its own, five houses across six people:

- **Palmer** keeps its Battle Tower and asks nothing, the way Anabel does.
- **Thorton** keeps its Battle Factory and rents both sides out of the same
  crate.
- **Dahlia** keeps the Battle Arcade, where a wheel is spun as you walk in. What
  it lands on lands on **both sides**, which is what tells it from the Pike: the
  sun, the rain, the sand or the hail for the whole fight, every held item on
  the field left at the door, everybody poisoned, or everybody mended. It is
  drawn when the challenge is accepted, so the fight replays as the fight that
  happened.
- **Darach** and **Caitlin** keep the Battle Castle between them, and whichever
  of them a chunk seats, the Castle Print is what it pays. The house keeps the
  medicine: nothing puts health back on your side for the whole fight, not a
  potion, not a berry, not a drain, not a held item. Theirs heal as usual, which
  is the point of it.
- **Argenta** keeps the Battle Hall, which is fought **one against one**. You
  bring a single pokemon, and hers is drawn against it the moment yours is
  frozen, out of the same crate the Factory rents from. Nothing covers for
  anything else.

## What the league fields

From the **Elite Four upwards**, a trainer's pokemon are **built rather than
caught**. They carry the four moves their species is best with, worked out from
everything it can ever learn and weighed against its own types, which of its two
attacking stats is the real one, and the ability it is fighting with.

Their gear is priced the same way, on one scale, so a 1.5x on half of what a
pokemon throws can be weighed against a 1.2x on all of it. A hard hitter is
handed a Life Orb, a pokemon built around one blow is handed a Choice item, a
wall is handed Leftovers, and an orb only goes to something whose ability turns
the status into a gain. A relic like the Light Ball or the Thick Club still
beats everything for the one species it belongs to, and nobody carries two of a
kind.

Below the league the gear is chosen the way it always was, off the species' own
table, so a gym leader's party still reads as that leader's rather than as the
best answer to a question. Building reaches the Elite Four and the Champions in
the League tower, Giovanni and his executives, and every Frontier house in both regions,
the Factory's rented crate included. A gym leader and everybody below still
field what they levelled into, which is most of what separates a badge from a
crown.

## Who may challenge

A Frontier house takes nobody who does not hold the crown of the region it
stands in: its gate shows a padlock until then. Clearing the house hangs that
facility's **silver symbol** on the shelf, and holding that symbol is what
brings the Brain's **second three** out at the top of the next run. Clearing
that one is the **gold** symbol, and every clear after counts a win on the
shelf. The two symbols are two different fights rather than one fight scored
twice. Brandon is the only Brain who fields the same three either time. Noland
and Tucker name nobody either time, since both of their houses draw a party
rather than keeping one.

The **League gate** opens only to a player carrying the whole badge case of the
league its tower belongs to. Inside, the members are fought in order on the way
up, so the Champion is reached only after all four. Bruno keeps a seat in each
of two leagues and each is its own fight, so a challenger who has only walked
one region meets only that region's Bruno.

An award is earned once. Every later win over the same leader counts on the
shelf and pays its purse again, and a gym leader's machine is rolled per winner,
so a second visit is worth going to. See [Awards and titles](awards.md).

## See also

- [People you meet](npcs.md)
- [Trainers on the road](npc-trainers.md)
- [Battles](battles.md)
- [Awards and titles](awards.md)
