/**
 * Interactive overworld points a chunk can host.
 *
 * How often each is rolled, what it is drawn as and what it is called is
 * data, in `src/data/overworld/landmarks.yaml`
 */
const enum Landmark {
  /**
   * A hidden item stash rolled from the item pool
   */
  ItemCache = 0,
  // 1 was the phenomenon, which is no longer a landmark: something
  // happening is rolled over the chunk's free ground by the hour
  // rather than pinned to a cell forever. The number is left unused
  // so the rest keep theirs
  /**
   * A legendary's lair: the place it lives rather than the pokemon
   * itself. Which lairs a chunk can hold comes from its biome, and
   * the lair decides which legendary is at home there
   */
  LegendaryLair = 2,
  /**
   * A lair with something wrong in it. It stages one of the biome's
   * own lairs where there is one, and otherwise a rare local species
   * standing in a lair of no particular name — always a shadow boss
   */
  ShadowLair = 3,
  /**
   * A patch of berries, ripe once per landmark window
   */
  BerryPatch = 4,
  /**
   * A nest: somewhere a species of the biome leaves an egg. It holds
   * one for half a day rather than a quarter hour, so finding one is
   * worth walking to
   */
  Nest = 5,
  /**
   * A spot people pass through: which of them is standing there
   * changes every 3 hours, and each has their own business with a
   * player who stops — including the Team Rocket grunt, who bars the
   * cell and fights whoever accepts
   */
  WanderingNpc = 6,
  /**
   * A way through to somewhere else. It does nothing on its own — a
   * Portal Key is what opens one — and where it goes is another portal
   * of the biome the traveller names, which is what makes the network
   * a network rather than a teleport
   */
  Portal = 7,
  /**
   * A Team Rocket stop: a grunt bars the cell for the window and
   * fights whoever accepts, with shadows of the biome's own. Once in
   * a long while it is Giovanni himself, and his six are another
   * matter entirely
   */
  TeamRocket = 8,
  /**
   * A trainer after a fair duel: the biome's own against whatever the
   * player brings, purse on a win, nothing dropped and nothing
   * shadowed. The challenge is the player's to accept
   */
  Trainer = 9,
  /**
   * A gym: one of the region's 8 leaders, fixed to the spot, with a
   * full 6 of their own type at level 50. Beating them earns their
   * signature badge, once, on top of the purse
   */
  GymLeader = 10,
  /**
   * One of the region's Elite Four, 6 of their type at level 75. They
   * take a challenger who holds all 8 of the region's badges
   */
  EliteFour = 11,
  /**
   * The region's Champion, 6 at level 100. They take a challenger who
   * has beaten all 4 of the Elite Four, and a win takes the title
   */
  Champion = 12,
  /**
   * A market stall: a vendor behind one of the trade's counters,
   * fixed to the spot. Which counter he set up turns over with the
   * window; that he is there at all does not, so a player short of
   * balls knows where to walk
   */
  Market = 13,
  /**
   * A seat a player leaves a team standing on for others to fight.
   * It belongs to whoever last took it rather than to the window, and
   * the fight is against their frozen party rather than against them
   */
  GymSeat = 14,
  /**
   * The board the region's lots are posted on: the only way to the
   * auctions. What is on it is global rather than local — every board
   * shows the same lots — so the walk is what it costs to trade, not
   * which board is walked to
   */
  AuctionBoard = 15,
  /**
   * A tree bearing one of Kurt's seven apricorns. A berry patch that
   * bears balls rather than fruit: what is picked off it does nothing
   * on its own, and Kurt is what turns it into something.
   *
   * **Not in `LANDMARKS` yet**, so nothing generates one. The trees
   * are drawn per colour the way berry plants are, under
   * `landmarks-apricorn/{colour}`, and that art has not been made: a
   * landmark in the roll with nothing to draw is a cell a player
   * walks up to and finds empty
   */
  ApricornTree = 16,
  /**
   * A Battle Frontier facility, with its house champion standing in
   * it. The rank above the Champion, and the first fight in the game
   * whose **rules** differ rather than its roster: three a side, and
   * whatever the house asks on top. It takes a challenger who holds
   * the crown of the region the house stands in
   */
  FrontierBrain = 17,
  /**
   * A Pokémon Center: Nurse Joy behind her own counter, fixed to the
   * spot. She used to be one of the faces a wandering cell drew, which
   * meant the one service a player cannot do without was a 3-hour roll
   * somewhere out in the country. Every town has exactly one of these
   * and the country has none, so being patched up is a reason to walk
   * back into town
   */
  PokemonCenter = 18,
  /**
   * A way into the caves, and back out of them. Not rolled like the
   * rest: a mouth is cut where the ground already has a hillside to
   * cut it into, so it stands at the same pair of cells for both
   * layers and a player who goes down can always come back up
   */
  CaveMouth = 19,
  /**
   * A tree in the forest that honey can be lathered on, once per
   * player per landmark window. Whatever the honey draws out is met on
   * the spot, and nothing in its pool spawns anywhere else
   */
  HoneyTree = 20,
  /**
   * A Max Raid: a hole in open country with a pillar of light over it,
   * holding a Dynamaxed final stage of a line the tile's biome spawns.
   * Not rolled on its own: it takes a share of the item cache rolls,
   * so the rest of a chunk's landmarks stand where they did
   */
  MaxRaid = 21,
  /**
   * An Alolan trial site holding a Totem every raid window. It takes a
   * share of the trainer rolls the way a Max Raid takes the caches'
   */
  Totem = 22,
  /**
   * An Alpha's ground: a trampled clearing in open country holding an
   * oversized wild pokemon of the tile's biome, any stage, that calls
   * its own kind to its side. It takes a share of the item cache rolls
   * beside the Max Raid's
   */
  AlphaRaid = 23,
  /**
   * A Noble's arena: a raised stone ring in open country where a
   * frenzied lord of the land is calmed rather than beaten. It takes a
   * share of the trainer rolls beside the Totem's
   */
  NobleArena = 24,
  /**
   * A Tera crystal: a great jewel grown out of the ground holding a
   * Terastallized pokemon of the tile's biome. It takes a share of the
   * item cache rolls after the Alpha's, underground as well as above
   */
  TeraRaid = 25,
  /**
   * A dungeon's gate, for a kind with no landmark of its own to stand
   * on. Never rolled: `src/overworld/dungeon/entrances.ts` places one
   * after the rolled landmarks and the scenery, and only for a kind
   * that has registered where its gates go. It is drawn as the shared
   * gate model, so it has no picture on the sheet
   */
  DungeonGate = 26,
}

export { Landmark };
export default Landmark;
