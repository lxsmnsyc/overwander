const enum Abilities {
  // Bulbasaur
  Overgrow = 0,
  Chlorophyll = 1,
  ThickFat = 2,
  // Charmander
  Blaze = 3,
  SolarPower = 4,
  ToughClaws = 5,
  Drought = 6,
  // Squirtle
  Torrent = 7,
  RainDish = 8,
  // Caterpie
  ShieldDust = 9,
  RunAway = 10,
  // Metapod
  ShedSkin = 11,
  // Butterfree
  CompoundEyes = 12,
  TintedLens = 13,
  // Beedrill
  Swarm = 14,
  Sniper = 15,
  // Pidgey
  KeenEye = 16,
  TangledFeet = 17,
  BigPecks = 18,
  // Rattata
  Guts = 19,
  Hustle = 20,
  // Ekans
  Intimidate = 21,
  Unnerve = 22,
  // Pikachu
  Static = 23,
  LightningRod = 24,
  // Sandshrew
  SandVeil = 25,
  SandRush = 26,
  // Nidoran
  PoisonPoint = 27,
  Rivalry = 28,
  SheerForce = 29,
  // Clefairy
  CuteCharm = 30,
  MagicGuard = 31,
  FriendGuard = 32,
  Unaware = 33,
  // Vulpix
  FlashFire = 34,
  // Jigglypuff
  Competitive = 35,
  Frisk = 36,
  // Zubat
  InnerFocus = 37,
  Infiltrator = 38,
  // Oddish
  Stench = 39,
  EffectSpore = 40,
  // Paras
  DrySkin = 41,
  Damp = 42,
  // Venonat
  WonderSkin = 43,
  // Diglett
  ArenaTrap = 44,
  SandForce = 45,
  // Meowth
  Pickup = 46,
  Technician = 47,
  Limber = 48,
  // Psyduck
  CloudNine = 49,
  SwiftSwim = 50,
  // Mankey
  VitalSpirit = 51,
  AngerPoint = 52,
  Defiant = 53,
  // Growlithe
  Justified = 54,
  // Poliwag
  WaterAbsorb = 55,
  // Abra
  Synchronize = 56,
  // Machop
  NoGuard = 57,
  Steadfast = 58,
  // Bellsprout
  Gluttony = 59,
  // Tentacool
  ClearBody = 60,
  LiquidOoze = 61,
  // Geodude
  RockHead = 62,
  Sturdy = 63,
  // Ponyta
  FlameBody = 64,
  // Slowpoke
  Oblivious = 65,
  OwnTempo = 66,
  Regenerator = 67,
  // Magnemite
  MagnetPull = 68,
  Analytic = 69,
  // Doduo
  EarlyBird = 70,
  // Seel
  Hydration = 71,
  IceBody = 72,
  // Grimer
  StickyHold = 73,
  PoisonTouch = 74,
  // Shellder
  ShellArmor = 75,
  SkillLink = 76,
  Overcoat = 77,
  // Gastly
  Levitate = 78,
  // Onix
  WeakArmor = 79,
  // Drowzee
  Insomnia = 80,
  Forewarn = 81,
  // Krabby
  HyperCutter = 82,
  // Voltorb
  Soundproof = 83,
  Aftermath = 84,
  // Exeggcute
  Harvest = 85,
  // Cubone
  BattleArmor = 86,
  // Tyrogue (Hitmonlee/Hitmonchan)
  Reckless = 87,
  Unburden = 88,
  IronFist = 89,
  // Koffing
  NeutralizingGas = 90,
  // Chansey
  NaturalCure = 91,
  SereneGrace = 92,
  Healer = 93,
  // Tangela
  LeafGuard = 94,
  // Kangaskhan
  Scrappy = 95,
  // Goldeen
  WaterVeil = 96,
  // Staryu
  Illuminate = 97,
  // MrMime
  Filter = 98,
  // Pinsir
  Moxie = 99,
  MoldBreaker = 100,
  // Magikarp
  Rattled = 101,
  // Ditto
  Imposter = 102,
  // Eevee
  Adaptability = 103,
  Anticipation = 104,
  // Jolteon
  VoltAbsorb = 105,
  QuickFeet = 106,
  // Porygon
  Trace = 107,
  Download = 108,
  // Aerodactyl
  Pressure = 109,
  // Snorlax
  Immunity = 110,
  // Articuno
  SnowCloak = 111,
  // Dratini
  MarvelScale = 112,
  // Dragonite
  Multiscale = 113,
  // Pidgeot
  GaleWings = 114,
  // Sandslash
  RoughSkin = 115,
  // Golem
  SolidRock = 116,
  // Gengar
  CursedBody = 117,
  // Dewgong
  SlushRush = 118,
  // Hypno
  BadDreams = 119,
  // Kabutops
  Sharpness = 120,
  // Aerodactyl
  StrongJaw = 121,
  // Articuno
  SnowWarning = 122,
  // Zapdos
  Drizzle = 123,
  // Mew
  Protean = 124,
  // Cyndaquil
  Berserk = 125,
  // Natu
  MagicBounce = 126,
  // Mareep
  Plus = 127,
  MotorDrive = 128,
  // Sunkern
  FlowerGift = 129,
  // Slugma
  MagmaArmor = 130,
  // Remoraid
  SuctionCups = 131,
  Moody = 132,
  // Phanpy
  Stamina = 133,
  /**
   * From here on an id is allocated in the order the ability is added
   * rather than by the dex number of the line that introduces it. The
   * ones above were renumbered once while they were hours old; an id
   * reaches a player's caught rows, so that cannot happen again
   */
  // Togepi
  SuperLuck = 134,
  // Shuckle
  Contrary = 135,
  // Corsola
  StormDrain = 136,
  // Skarmory
  MirrorArmor = 137,
  // Smeargle
  Prankster = 138,
  // Larvitar
  SandStream = 139,
  // Heracross
  SapSipper = 140,
  // Teddiursa
  HoneyGather = 141,
  // Marill
  HugePower = 142,
  // Yanma
  SpeedBoost = 143,
  // Sneasel
  Pickpocket = 144,
  // Wobbuffet
  ShadowTag = 145,
  Telepathy = 146,
  // Scizor
  LightMetal = 147,
  // Unown
  QueenlyMajesty = 148,
  Comatose = 149,
  // Shiftry
  WindRider = 150,
  // Slakoth
  Truant = 151,
  // Shroomish
  PoisonHeal = 152,
  // Shedinja
  WonderGuard = 153,
  // Skitty
  Normalize = 154,
  // Meditite
  PurePower = 155,
  // Electrike
  Minus = 156,
  // Aron
  HeavyMetal = 157,
  // Sableye
  Stall = 158,
  // Zangoose
  ToxicBoost = 159,
  // Plusle
  Battery = 160,
  // Torkoal
  WhiteSmoke = 161,
  // Kecleon
  ColorChange = 162,
  // Castform
  Forecast = 163,
  // Metagross
  Steelworker = 164,
  // Numel
  Simple = 165,
  // Rayquaza
  AirLock = 166,
  // Drifloon
  FlareBoost = 167,
  // Buneary
  Klutz = 168,
  // Bronzor
  Heatproof = 169,
  // Regigigas
  SlowStart = 170,
  // Arceus
  Multitype = 171,
  // Diglett
  TanglingHair = 172,
  // Meowth
  SteelySpirit = 173,
  // Geodude
  Galvanize = 174,
  // Ponyta
  PastelVeil = 175,
  // Slowpoke
  QuickDraw = 176,
  CuriousMedicine = 177,
  // Grimer
  PowerOfAlchemy = 178,
  // Kangaskhan
  ParentalBond = 179,
  // Pinsir
  Aerilate = 180,
  // Eevee
  Pixilate = 181,
  // Chikorita
  MegaSol = 182,
  // Totodile
  Dragonize = 183,
  // Pichu
  SurgeSurfer = 184,
  // Girafarig
  CudChew = 185,
  ArmorTail = 186,
  // Teddiursa
  MindsEye = 187,
  // Corsola
  PerishBody = 188,
  // Kyogre
  PrimordialSea = 189,
  // Groudon
  DesolateLand = 190,
  // Rayquaza
  DeltaStream = 191,
  // MimeJr
  ScreenCleaner = 192,
  // Riolu
  AuraGuard = 193,
  // Victini
  VictoryStar = 194,
  // Drilbur
  PiercingDrill = 195,
  // Darumaka
  ZenMode = 196,
  GorillaTactics = 197,
  // Yamask
  Mummy = 198,
  WanderingSpirit = 199,
  // Archen
  Defeatist = 200,
  // Zorua
  Illusion = 201,
  // Ferroseed
  IronBarbs = 202,
  // Tynamo
  Eelevate = 203,
  // Stunfisk
  Mimicry = 204,
  // Pawniard
  SupremeOverlord = 205,
  // Reshiram
  Turboblaze = 206,
  // Zekrom
  Teravolt = 207,
  // Chespin
  Bulletproof = 208,
  // Fennekin
  Magician = 209,
  // Froakie
  BattleBond = 210,
  // Bunnelby
  CheekPouch = 211,
  // Litleo
  FireMane = 212,
  // Flabebe
  FlowerVeil = 213,
  Symbiosis = 214,
  // Skiddo
  GrassPelt = 215,
  // Furfrou
  FurCoat = 216,
  // Honedge
  StanceChange = 217,
  // Spritzee
  AromaVeil = 218,
  // Swirlix
  SweetVeil = 219,
  // Clauncher
  MegaLauncher = 220,
  // Amaura
  Refrigerate = 221,
  // Goomy
  Gooey = 222,
  // Xerneas
  FairyAura = 223,
  // Yveltal
  DarkAura = 224,
  // Zygarde
  AuraBreak = 225,
  PowerConstruct = 226,
  // Rowlet
  LongReach = 227,
  // Popplio
  LiquidVoice = 228,
  // Yungoos
  Stakeout = 229,
  // Oricorio
  Dancer = 230,
  // Wishiwashi
  Schooling = 231,
  // Mareanie
  Merciless = 232,
  // Dewpider
  WaterBubble = 233,
  // Salandit
  Corrosion = 234,
  // Stufful
  Fluffy = 235,
  // Comfey
  Triage = 236,
  // Passimian
  Receiver = 237,
  // Wimpod
  WimpOut = 238,
  EmergencyExit = 239,
  // Sandygast
  WaterCompaction = 240,
  // Pyukumuku
  InnardsOut = 241,
  // TypeNull
  RksSystem = 242,
  // Minior
  ShieldsDown = 243,
  // Mimikyu
  Disguise = 244,
  // Bruxish
  Dazzling = 245,
  // TapuKoko
  ElectricSurge = 246,
  // TapuLele
  PsychicSurge = 247,
  // TapuBulu
  GrassySurge = 248,
  // TapuFini
  MistySurge = 249,
  // Cosmog
  FullMetalBody = 250,
  ShadowShield = 251,
  // Nihilego
  BeastBoost = 252,
  // Necrozma
  PrismArmor = 253,
  Neuroforce = 254,
  // Magearna
  SoulHeart = 255,
  // Scorbunny
  Libero = 256,
  // Gossifleur
  CottonDown = 257,
  // Yamper
  BallFetch = 258,
  // Rolycoly
  SteamEngine = 259,
  // Applin
  Ripen = 260,
  SupersweetSyrup = 261,
  // Silicobra
  SandSpit = 262,
  // Cramorant
  GulpMissile = 263,
  // Arrokuda
  PropellerTail = 264,
  // Toxel
  PunkRock = 265,
  // Snom
  IceScales = 266,
  // Stonjourner
  PowerSpot = 267,
  // Eiscue
  IceFace = 268,
  // Morpeko
  HungerSwitch = 269,
  // Duraludon
  Stalwart = 270,
  // Zacian
  IntrepidSword = 271,
  // Zamazenta
  DauntlessShield = 272,
  // Kubfu
  UnseenFist = 273,
  // Regieleki
  Transistor = 274,
  // Regidrago
  DragonsMaw = 275,
  // Glastrier
  ChillingNeigh = 276,
  // Spectrier
  GrimNeigh = 277,
  // Calyrex
  AsOneGlastrier = 278,
  AsOneSpectrier = 279,
  // Lechonk
  LingeringAroma = 280,
  // Fidough
  WellBakedBody = 281,
  // Smoliv
  SeedSower = 282,
  // Nacli
  PurifyingSalt = 283,
  // Tadbulb
  Electromorphosis = 284,
  // Wattrel
  WindPower = 285,
  // Maschiff
  GuardDog = 286,
  // Toedscool
  MyceliumMight = 287,
  // Klawf
  AngerShell = 288,
  // Capsakid
  SpicySpray = 289,
  // Flittle
  Opportunist = 290,
  // Bombirdier
  RockyPayload = 291,
  // Finizen
  ZeroToHero = 292,
  // Orthworm
  EarthEater = 293,
  // Glimmet
  ToxicDebris = 294,
  // Flamigo
  Costar = 295,
  // Tatsugiri
  Commander = 296,
  // GreatTusk
  Protosynthesis = 297,
  // IronTreads
  QuarkDrive = 298,
  // Frigibax
  ThermalExchange = 299,
  // Gimmighoul
  GoodAsGold = 300,
  // WoChien
  TabletsOfRuin = 301,
  // ChienPao
  SwordOfRuin = 302,
  // TingLu
  VesselOfRuin = 303,
  // ChiYu
  BeadsOfRuin = 304,
  // Koraidon
  OrichalcumPulse = 305,
  // Miraidon
  HadronEngine = 306,
  // Poltchageist
  Hospitality = 307,
  // Okidogi
  ToxicChain = 308,
  // Ogerpon
  EmbodyAspect = 309,
  // Terapagos
  TeraShift = 310,
  TeraShell = 311,
  TeraformZero = 312,
  // Pecharunt
  PoisonPuppeteer = 313,
  // Special (non-standard abilities outside the regular pool)
  Boss = 100001,
  Shadow = 100002,
  /**
   * What a shadow becomes when a Purifying Gem is spent on it. It does
   * nothing at all — no listener reads it — and that is the point: it
   * is the mark left where the Shadow ability was, so a pokemon that
   * came out of a shadow raid still says so after it has been put
   * right
   */
  Purified = 100003,
  /**
   * What makes a raid boss a Totem: the aura it starts in, and the one
   * ally of its own line it calls at half HP
   */
  Totem = 100004,
  /**
   * The ally a Totem calls: a raid-sized pokemon of its line, though
   * a smaller one than the Totem itself
   */
  TotemAlly = 100005,
  /**
   * What makes a raid boss an Alpha: an oversized wild pokemon that
   * brings its side back to six of its own kind as it is worn down
   */
  Alpha = 100006,
  /**
   * What makes a raid boss a frenzied Noble: it is calmed rather than
   * felled, staggers as its Frenzy drains and bursts on the whole party
   * in between
   */
  Noble = 100007,
  /**
   * What stands at the end of an explorable lair: a boss tuned for one
   * player instead of a lobby, with a small multiple of the HP and a
   * cap on every hit
   */
  Guardian = 100008,
  /**
   * Signature (one per family, granted rather than rolled at birth).
   * They sit outside the pools walk, so a line's four ordinary
   * abilities stay four
   */
  VerdantField = 200001,
  EmberField = 200002,
  DelugeField = 200003,
  PowderBurst = 200004,
  TwinStinger = 200005,
  Slipstream = 200006,
  Nibble = 200007,
  Relentless = 200008,
  Squeeze = 200009,
  ChainLightning = 200010,
  CurlUp = 200011,
  QueensCourt = 200012,
  KingsCourt = 200013,
  WishingWell = 200014,
  NineTails = 200015,
  Lullaby = 200016,
  Bloodthirst = 200017,
  DeepRoots = 200018,
  FungalBloom = 200019,
  DustStorm = 200020,
  Undermine = 200021,
  Cutpurse = 200022,
  HeadacheBurst = 200023,
  BlindRage = 200024,
  ChaseDown = 200025,
  HypnoticSpiral = 200026,
  TeleportGuard = 200027,
  OverheadThrow = 200028,
  Digest = 200029,
  TentacleGrasp = 200030,
  SolidCore = 200031,
  Gallop = 200032,
  DelayedReaction = 200033,
  RepulsionField = 200034,
  LeekDuelist = 200035,
  SecondHead = 200036,
  SleekHide = 200037,
  CorrosiveOoze = 200038,
  SpikeShell = 200039,
  NightTerror = 200040,
  LivingTunnel = 200041,
  DreamFeast = 200042,
  HeavyPincer = 200043,
  Overload = 200044,
  Psyseed = 200045,
  MourningBone = 200046,
  SecondWind = 200047,
  TasteEverything = 200048,
  SmogScreen = 200049,
  Corkscrew = 200050,
  Cushioned = 200051,
  VineWeb = 200052,
  MothersShield = 200053,
  WhirlCurrent = 200054,
  Upstream = 200055,
  CoreReset = 200056,
  MimedBarrier = 200057,
  CleanCut = 200058,
  IcyCharm = 200059,
  StaticField = 200060,
  BlastFurnace = 200061,
  Snapjaw = 200062,
  Bullheaded = 200063,
  LateBloomer = 200064,
  SafePassage = 200065,
  Formless = 200066,
  LatentPotential = 200067,
  Rollback = 200068,
  HelixShell = 200069,
  DomeBlade = 200070,
  PredatorsDive = 200071,
  FullBelly = 200072,
  Frostwing = 200073,
  Stormwing = 200074,
  Emberwing = 200075,
  SereneStorm = 200076,
  GeneticApex = 200077,
  AncestralMemory = 200078,
  Sapmark = 200079,
  Embermark = 200080,
  Jawmark = 200081,
  Sentry = 200082,
  WatchfulRoost = 200083,
  Relay = 200084,
  SilkSnare = 200085,
  LanternLure = 200086,
  FairShare = 200087,
  Prophecy = 200088,
  LiveWire = 200089,
  Spillover = 200090,
  FalseWood = 200091,
  Updraft = 200092,
  Tailthrow = 200093,
  SunlitCharge = 200094,
  Resonance = 200095,
  ContagiousYawn = 200096,
  Magpie = 200097,
  SharedMisery = 200098,
  RuinousScript = 200099,
  Backlash = 200100,
  Ambidextrous = 200101,
  Shrapnel = 200102,
  HiddenDen = 200103,
  SandRider = 200104,
  Bully = 200105,
  LastBarb = 200106,
  Fermenter = 200107,
  Heave = 200108,
  SharpClaw = 200109,
  SweetPaw = 200110,
  MagmaTrail = 200111,
  Icebreaker = 200112,
  CoralBloom = 200113,
  Ricochet = 200114,
  Delivery = 200115,
  Escort = 200116,
  Steelmolt = 200117,
  PackHowl = 200118,
  Momentum = 200119,
  MindFog = 200120,
  Palette = 200121,
  Cowbell = 200122,
  RisenThunder = 200123,
  RisenFlame = 200124,
  RisenTide = 200125,
  Tyrant = 200126,
  SilverAegis = 200127,
  RainbowRekindling = 200128,
  TimelineSplit = 200129,
  SapSurge = 200130,
  EmberSurge = 200131,
  SiltSurge = 200132,
  PackHunt = 200133,
  CrookedRun = 200134,
  Cocoon = 200135,
  WaterBloom = 200136,
  SunRoot = 200137,
  MigrantsWind = 200138,
  GullsGreed = 200139,
  Empath = 200140,
  SurfaceWalk = 200141,
  Mycelium = 200142,
  WideSwing = 200143,
  VanishingAct = 200144,
  EchoChamber = 200145,
  Shove = 200146,
  Magnetize = 200147,
  KittenPace = 200148,
  ShadowTax = 200149,
  JawClaim = 200150,
  OreHunger = 200151,
  MindOverBody = 200152,
  JoltStart = 200153,
  CheerOn = 200154,
  JeerAt = 200155,
  TailLight = 200156,
  LureScent = 200157,
  Perennial = 200158,
  Bottomless = 200159,
  FeedingFrenzy = 200160,
  Spout = 200161,
  MagmaVent = 200162,
  BodyHeat = 200163,
  StoredBounce = 200164,
  UniqueSpots = 200165,
  AntlionPit = 200166,
  PatientStalk = 200167,
  CloudStep = 200168,
  FeudClaws = 200169,
  DeepeningVenom = 200170,
  MoonPull = 200171,
  SunGlare = 200172,
  SiltBed = 200173,
  DirtyFighter = 200174,
  SpinBalance = 200175,
  RootHold = 200176,
  ClawRush = 200177,
  ScarredBeauty = 200178,
  WeatherWorn = 200179,
  BlendIn = 200180,
  MalicePool = 200181,
  SoulHarvest = 200182,
  FruitCrop = 200183,
  RingingHead = 200184,
  DoomMark = 200185,
  ColdSnap = 200186,
  Applause = 200187,
  PearlGuard = 200188,
  Unchanged = 200189,
  SharedHeart = 200190,
  SkullCharge = 200191,
  HiveMind = 200192,
  StoneSeal = 200193,
  FrostSeal = 200194,
  IronSeal = 200195,
  EonShield = 200196,
  EonLance = 200197,
  PrimalSea = 200198,
  PrimalLand = 200199,
  PrimalSky = 200200,
  SevenWishes = 200201,
  FormDrift = 200202,
  BarkBrace = 200203,
  CinderBrace = 200204,
  CrestBrace = 200205,
  Murmuration = 200206,
  Lodgework = 200207,
  Chorus = 200208,
  GleamEyes = 200209,
  Ramrod = 200210,
  Bulwark = 200211,
  Patchwork = 200212,
  TwoSeas = 200213,
  PollenDole = 200214,
  FloatSac = 200215,
  SecondBloom = 200216,
  CarryOff = 200217,
  Springheel = 200218,
  VelvetClaws = 200219,
  RankAir = 200220,
  DeepToll = 200221,
  Skyhunt = 200222,
  AuraMatch = 200223,
  DustBath = 200224,
  Ambush = 200225,
  Finisher = 200226,
  FalseEyes = 200227,
  Evergreen = 200228,
  Mindgift = 200229,
  Heartgift = 200230,
  Willgift = 200231,
  TimeDrag = 200232,
  SpaceDrift = 200233,
  Lavadome = 200234,
  TitanSeal = 200235,
  VoidWeight = 200236,
  WaningLight = 200237,
  Heartcurrent = 200238,
  WaxingDark = 200239,
  Purebloom = 200240,
  Appliance = 200241,
  Sparkfur = 200242,
  Birdsong = 200243,
  Soulwell = 200244,
  Snapvine = 200245,
  Firstlight = 200246,
  LeafOpening = 200247,
  EmberOpening = 200248,
  ShellOpening = 200249,
  Spotter = 200250,
  LoyalGuard = 200251,
  CatBurglar = 200252,
  Doze = 200253,
  Homing = 200254,
  StormDash = 200255,
  Aftershock = 200256,
  HeartMark = 200257,
  Torque = 200258,
  Tailor = 200259,
  HurryVenom = 200260,
  SporeDrift = 200261,
  PollenWaltz = 200262,
  Ward = 200263,
  LoadBearing = 200264,
  RippleOut = 200265,
  RedBelt = 200266,
  BlueBelt = 200267,
  EmberTuft = 200268,
  GeyserTail = 200269,
  LeafCrown = 200270,
  DeathRoll = 200271,
  GlancingBlow = 200272,
  DrySpell = 200273,
  Slab = 200274,
  GangUp = 200275,
  WardCircle = 200276,
  DeathMask = 200277,
  Litterbug = 200278,
  Bluff = 200279,
  CleanSweep = 200280,
  Fixation = 200281,
  Division = 200282,
  StaticFeed = 200283,
  ThornCurtain = 200284,
  Meshing = 200285,
  SwanDance = 200286,
  FlashFreeze = 200287,
  TidePool = 200288,
  BloodWater = 200289,
  Hexlight = 200290,
  SwapField = 200291,
  BrokenSeal = 200292,
  Scoring = 200293,
  ThreeHeads = 200294,
  Sunwarmed = 200295,
  Honed = 200296,
  Warcry = 200297,
  Bonewear = 200298,
  Anteater = 200299,
  AntGuard = 200300,
  EmberHalo = 200301,
  FrostFangs = 200302,
  CrystalChain = 200303,
  LatchOn = 200304,
  SleeveGuard = 200305,
  IronVigil = 200306,
  StoneVigil = 200307,
  LeafVigil = 200308,
  TideVigil = 200309,
  TruthCreed = 200310,
  IdealCreed = 200311,
  HollowCreed = 200312,
  Windfall = 200313,
  Stormfall = 200314,
  Landfall = 200315,
  WinnersShare = 200316,
  Countertune = 200317,
  Overclock = 200318,
  Turning = 200319,
  Glidewake = 200320,
  DeepHold = 200321,
  Featherstone = 200322,
  ShellThief = 200323,
  Barehide = 200324,
  Sporeburst = 200325,
  StillWater = 200326,
  Shockmud = 200327,
  HerdBond = 200328,
  // Chespin
  SpineBond = 200329,
  // Fennekin
  EmberBond = 200330,
  // Froakie
  ShadeBond = 200331,
  // Bunnelby
  LoosenedEarth = 200332,
  // Fletchling
  Stoop = 200333,
  // Scatterbug
  Wingscale = 200334,
  // Flabebe
  Hothouse = 200335,
  // Skiddo
  SaddleBurden = 200336,
  // Furfrou
  PedigreeCoat = 200337,
  // Espurr
  Restraint = 200338,
  // Honedge
  TurnTheBlade = 200339,
  // Klefki
  Keyring = 200340,
  // Binacle
  ManyHands = 200341,
  // Skrelp
  DeepKelp = 200342,
  // Clauncher
  RangingShot = 200343,
  // Tyrunt
  JawSnap = 200344,
  // Amaura
  Frostbound = 200345,
  // Inkay
  Overturn = 200346,
  // Helioptile
  Backfeed = 200347,
  // Hawlucha
  TopRope = 200348,
  // Phantump
  Undergrowth = 200349,
  // Pumpkaboo
  Hollowing = 200350,
  // Bergmite
  Deadweight = 200351,
  // Goomy
  Seepage = 200352,
  // Noibat
  Echolocation = 200353,
  // Pancham
  Begrudge = 200354,
  // Swirlix
  SugarRush = 200355,
  // Spritzee, Swirlix's counterpart
  CalmingScent = 200356,
  // Dedenne
  QuickWhiskers = 200357,
  // Carbink
  CrystalGrowth = 200358,
  // The Kalos trio: one axis, three ways
  Quickening = 200359,
  Withering = 200360,
  EvenKeel = 200361,
  // Diancie
  Regalia = 200362,
  // Hoopa
  Ringback = 200363,
  // Volcanion
  Boiler = 200364,
  // Litleo
  PrideCall = 200365,
  // Rowlet
  QuillAudience = 200366,
  // Litten
  HeelAudience = 200367,
  // Popplio
  AriaAudience = 200368,
  // Pikipek
  Drumroll = 200369,
  // Yungoos
  ScoreToSettle = 200370,
  // Grubbin
  TrickleCharge = 200371,
  // Crabrawler
  ReboundPunch = 200372,
  // Oricorio
  DizzyTwirl = 200373,
  // Cutiefly
  HoneyShare = 200374,
  // Rockruff
  Provoke = 200375,
  // Wishiwashi
  Regroup = 200376,
  // Mudbray
  HeavyHooves = 200377,
  // Dewpider
  BubbleWard = 200378,
  // Fomantis
  OrchidGuise = 200379,
  // Bounsweet
  TropStride = 200380,
  // Morelull
  DrowsyGlow = 200381,
  // Comfey
  LeiGift = 200382,
  // Oranguru
  SagesCall = 200383,
  // Passimian
  RushPass = 200384,
  // Mareanie
  ToxicDome = 200385,
  // Salandit
  FumeFlare = 200386,
  // Stufful
  FondCrush = 200387,
  // Wimpod
  OpeningSlash = 200388,
  // Sandygast
  CastleDrain = 200389,
  // Pyukumuku
  TossedBack = 200390,
  // Minior
  Starfall = 200391,
  // Togedemaru
  ChargedSpines = 200392,
  // Alolan Rattata
  RichDiet = 200393,
  // Alolan Sandshrew
  Frostforged = 200394,
  // Alolan Vulpix
  AuroraCrown = 200395,
  // Alolan Diglett
  WireSnare = 200396,
  // Alolan Meowth
  TauntingGaze = 200397,
  // Alolan Geodude
  MagnetFloat = 200398,
  // Alolan Grimer
  CrystalToxin = 200399,
  // Komala
  NapTime = 200400,
  // Turtonator
  BlastShell = 200401,
  // Mimikyu
  GrudgeShroud = 200402,
  // Drampa
  EldersIre = 200403,
  // Type: Null
  MemoryEcho = 200404,
  // Bruxish
  PsychicGnash = 200405,
  // Dhelmise
  GhostShip = 200406,
  // Jangmo-o
  WarClangor = 200407,
  // The Tapus: each island's guardian blesses its own under its terrain
  StormBlessing = 200408,
  MindBlessing = 200409,
  WildBlessing = 200410,
  MistBlessing = 200411,
  // The light trio: one reads its health from the top, one from the bottom
  Zenith = 200412,
  Nadir = 200413,
  // The Ultra Beasts: each shrugs off one weakness this world has for it
  Earthless = 200414,
  Windbreak = 200415,
  GaleWard = 200416,
  Unearthed = 200417,
  HeatShield = 200418,
  Fireproof = 200419,
  Unenchanted = 200420,
  ClosedMind = 200421,
  DeepFooting = 200422,
  DryFuse = 200423,
  // Alola's mythicals, one each
  SoulRelay = 200424,
  UmbralStrike = 200425,
  IonField = 200426,
  MetalEater = 200427,
  // Galar's routes: the starters, then each family where it is met
  DrumCue = 200428,
  KickCue = 200429,
  ScopeCue = 200430,
  PantryRaid = 200431,
  SteelEscort = 200432,
  EarlyWarning = 200433,
  Fence = 200434,
  CottonCradle = 200435,
  Shorn = 200436,
  ShellSnap = 200437,
  Zoomies = 200438,
  SharedHarvest = 200439,
  CoilBurrow = 200440,
  ThroatPouch = 200441,
  Spearhead = 200442,
  VenomCharge = 200443,
  CinderCoils = 200444,
  ArmLock = 200445,
  LiveSpines = 200446,
  LastPour = 200447,
  SilentWrath = 200448,
  DespairFeast = 200449,
  Sugarcoat = 200450,
  MirrorScales = 200451,
  ChippedIce = 200452,
  RankAndFile = 200453,
  Attendant = 200454,
  HangrySpark = 200455,
  Overhang = 200456,
  DreepyLaunch = 200457,
  Solstice = 200458,
  Boltdrake = 200459,
  Boltfrost = 200460,
  Gilldrake = 200461,
  Gillfrost = 200462,
  // Galar's regional lines, then its legends
  WarSpoils = 200463,
  MendingHorn = 200464,
  SlowVenom = 200465,
  LeekShield = 200466,
  CoralHusk = 200467,
  Blockade = 200468,
  ColdSink = 200469,
  CarvedGrudge = 200470,
  Glarewing = 200471,
  Strikewing = 200472,
  Wrathwing = 200473,
  SwornBlade = 200474,
  SwornShield = 200475,
  DarkestDay = 200476,
  Kata = 200477,
  VoltSeal = 200478,
  WyrmSeal = 200479,
  Frostreign = 200480,
  Shadereign = 200481,
  Crownreign = 200482,
  // Hisui's regional lines, then Enamorus
  Watchfire = 200483,
  HuskBurst = 200484,
  VenomFeast = 200485,
  NerveVenom = 200486,
  Afterhaunt = 200487,
  SoulCloak = 200488,
  Bloomfall = 200489,
  // Paldea: the starters, then each family where it is met
  PetalScatter = 200490,
  SpreadingFlame = 200491,
  Wake = 200492,
  PigOut = 200493,
  Tripwire = 200494,
  Knockback = 200495,
  StaticPalms = 200496,
  ScatterBrood = 200497,
  FreshBatch = 200498,
  Anoint = 200499,
  BrineRebound = 200500,
  Kindling = 200501,
  BubbleShock = 200502,
  LightningDive = 200503,
  Windswept = 200504,
  MyceliumMat = 200505,
  HeatTolerance = 200506,
  BallToss = 200507,
  StareDown = 200508,
  Tinker = 200509,
  SandDuck = 200510,
  Lifeguard = 200511,
  Redline = 200512,
  ShedDecoy = 200513,
  SlagTrail = 200514,
  Glimmering = 200515,
  GraveDigger = 200516,
  SnowHoard = 200517,
  FilletThrift = 200518,
  Mouthful = 200519,
  BackSeatOrders = 200520,
  GlaiveGuard = 200521,
  // Paldea's regional lines, and the tea pair's support half
  BogDown = 200522,
  Raging = 200523,
  TeaService = 200524,
  // Paldea's legends: Gimmighoul, the Treasures of Ruin, the box legends and the Paradox pokemon
  CoinScatter = 200525,
  WitheredTablets = 200526,
  ShatteredSword = 200527,
  CrackedVessel = 200528,
  ScatteredBeads = 200529,
  SunSprint = 200530,
  DriveMode = 200531,
  HeadlongGuard = 200532,
  ShriekSpeed = 200533,
  EerieFlutter = 200534,
  AncientCocoon = 200535,
  EarthCurrent = 200536,
  MoonHowl = 200537,
  SteamSurge = 200538,
  MoltenBulwark = 200539,
  StormCloud = 200540,
  TrackLaying = 200541,
  IcePack = 200542,
  IronGrip = 200543,
  ToxicExhaust = 200544,
  SandGenerator = 200545,
  Afterimage = 200546,
  TerrainEdge = 200547,
  // Kitakami's legends, Terapagos and Pecharunt
  HoundsOath = 200548,
  MonkeysOath = 200549,
  PheasantsOath = 200550,
  MaskAura = 200551,
  Prismatic = 200552,
  PuppetStrings = 200553,
}

export default Abilities;
