import type Lairs from '../../data/overworld/lair';
import type Phenomenon from '../../data/overworld/phenomenon';
import type Weather from '../../data/overworld/weather';
import {
  DARK_DAY_SHADOW_CHANCE,
  FATA_MORGANA_HIDDEN_CHANCE,
  FATA_MORGANA_SIGNATURE_CHANCE,
  FOGBOW_MOVE_CHANCE,
  FOGBOW_MOVE_SLOTS,
  FOGBOW_SECOND_MOVE_CHANCE,
  WEATHER_MIN_IV,
  grantsHiddenAbility,
  grantsSignature,
  isWeatherFavored,
  shadowsMeetings,
  shinyBoostOf,
  widensMoveSlots,
} from '../../data/overworld/weather';
import { MAX_IV, STAT_ORDER, Stats, packIVs } from '../../data/constants/stats';
import { TOTEM_PERFECT_STATS, getTotemAbility } from '../../data/overworld/totems';
import { pickAlphaPerfectStats } from '../../data/overworld/alphas';
import AleaRNG from '../../core/alea';
import type Biome from '../../data/ids/biome';
import type { Species } from '../../data/ids/species';
import {
  SPECIES_DAY_HIDDEN_ABILITY_BOOST,
  SPECIES_DAY_SHINY_BOOST,
  getSpeciesData,
  isFeaturedSpecies,
  isTrueShadow,
} from '../../data/species';
import type ChunkSnapshot from '../chunk-snapshot';
import type { Spawn } from '../chunk-snapshot';
import { EncounterType, isRaidEncounter, isShadowableEncounter } from './kinds';
import { getSpawnLevels } from './levels';
import { bonusMoveRoll, bonusMoveSlots, deriveBonusMoves, deriveMoves } from './moves';
import type { Encounter } from './shape';
import { IV_BITS, IV_MASK, TRAIT_MASK, TRAIT_RANGE } from './bits';
import {
  RAID_FAMILY_DAY_MIN_IV,
  RAID_MIN_IV,
  deriveAbility,
  deriveExtraHidden,
  deriveGender,
  deriveHeldItems,
  deriveNature,
  deriveSignature,
  isShadowedFor,
  isShinyFor,
} from './traits';

/** Building one meeting out of a spawn */
/**
 * What the meeting was, beyond the spawn tuple itself
 */
export interface EncounterOptions {
  /**
   * How the pokemon is being met; a snapshot spawn is a wild meeting
   */
  type?: EncounterType;
  /**
   * A fixed level, overriding the one the trait value would roll.
   * Raid rewards come this way, so the prize is the same for every
   * player who cleared the same kind of raid
   */
  level?: number;
  /**
   * A level band to roll within, overriding the species' own. A
   * trainer's party comes this way: every pokemon rolls its own level
   * off its trait value, so a party has a spread rather than a rank.
   * `level` wins where both are given
   */
  levels?: [minimum: number, maximum: number];
  /**
   * Whether it comes out of a shadow raid, and so keeps the Shadow
   * ability for good
   */
  shadow?: boolean;
  /**
   * What startled the meeting out, where something did. Only the
   * phenomena stage a meeting this way
   */
  phenomenon?: Phenomenon;
  /**
   * A floor of the caller's own under every value, added to the raid's
   * and the sky's: a phenomenon and a honey tree each pass one
   */
  minimumIV?: number;
  /**
   * The sky the meeting happened under. A pokemon met under weather
   * comes with a floor under every one of its values, which is the
   * whole of what weather is worth: nothing about a fight changes.
   * Left out for the meetings weather has no say in, which is
   * everything that is handed over rather than met
   */
  weather?: Weather;
  /**
   * The lair the raid it came out of stands in
   */
  lair?: Lairs | null;
  /**
   * Where the meeting happened, overriding the chunk's own biome. A
   * mythical comes from `Beyond`: the chunk the relic was spent in is
   * where the player was standing, not where the pokemon came from
   */
  biome?: Biome;
  /**
   * The cell the player stood on. A border runs through a chunk, so
   * the country of the meeting is the cell's own (`biomeAt`) and not
   * the chunk's middle. `biome` wins when both are named. Left out
   * only for a meeting that has no cell to stand on
   */
  cell?: number;
  /**
   * An extra multiplier on the shiny odds, from whatever the player
   * brought along — the Shiny Charm, for one. It stacks with the
   * species day's own boost
   */
  shinyBoost?: number;
  /**
   * A multiplier on the odds it is carrying something, from a buddy
   * that finds what a pokemon has in its mouth
   */
  heldBoost?: number;
  /**
   * How many ordinary abilities it walks in with. One for everything
   * met in the world; a pokemon taken off somebody who trained two
   * into it keeps both
   */
  abilities?: number;
  /**
   * How many held items it has room for. One for everything met in
   * the world, and the room is what is handed over rather than
   * anything in it
   */
  itemSlots?: number;
  /** How much wider its hidden ability band is, on top of the day's and the sky's */
  hiddenBoost?: number;
  /**
   * Whether three of its stats are perfect, which three drawn off its
   * own values as an Alpha's are. A lair's legendary comes this way
   */
  perfect?: boolean;
  /**
   * Whether the sky's gifts reach this meeting: the second hidden
   * ability and the family signature a fata morgana hands over. A
   * wild meeting, a raid prize and a revived fossil are all asked
   * anyway; a nest's egg passes it, since a nest is claimed under the
   * sky the way a wild pokemon is met under it
   */
  skyGifts?: boolean;
}

/**
 * One rolled value lifted onto a floor. The roll is spread across the
 * floor and the ceiling rather than clamped to the floor: a clamp only
 * lifts the low rolls, so a boosted spawn was no likelier to be
 * perfect than any other. Spread from the top, a bigger floor gives a
 * perfect value to more rolls (2 of 32 at 9, 8 of 32 at 27)
 */
export function raiseIV(raw: number, floor: number): number {
  if (floor <= 0) {
    return raw;
  }
  if (floor >= MAX_IV) {
    return MAX_IV;
  }
  return MAX_IV - Math.floor(((MAX_IV - raw) * (MAX_IV - floor)) / MAX_IV);
}

/** A plain source of numbers off a seed */
function seededRandom(seed: string): () => number {
  const rng = new AleaRNG(seed);

  return () => rng.random();
}

/**
 * Whether a spawn sparkles for one player, without rolling the rest of
 * the meeting. The board asks this of every spawn it draws, and the
 * meeting asks it too, so the two never disagree
 */
export function deriveShiny(
  species: Species,
  traitValue: number,
  timestamp: number,
  userId: string,
  options: Pick<EncounterOptions, 'type' | 'weather' | 'shinyBoost'> = {},
): boolean {
  const sky = options.weather;

  // The day's featured family sparkles eight times as often, the
  // rarest sky doubles whatever is standing under it, and whatever
  // the player carries multiplies that further. A Totem-sized pokemon
  // never sparkles
  return (
    options.type !== EncounterType.TotemRaid &&
    isShinyFor(
      userId,
      traitValue,
      (isFeaturedSpecies(species, timestamp) ? SPECIES_DAY_SHINY_BOOST : 1) *
        (sky == null ? 1 : shinyBoostOf(sky)) *
        (options.shinyBoost ?? 1),
    )
  );
}

export default function deriveEncounter(
  snapshot: ChunkSnapshot,
  spawn: Spawn,
  userId?: string,
  options: EncounterOptions = {},
): Encounter {
  const [species, individualValue, traitValue] = spawn;
  const type = options.type ?? EncounterType.Wild;
  const featured = isFeaturedSpecies(species, snapshot.timestamp);
  // A raid prize is worth keeping, and one on the family's own day more
  // so: no stat comes out of it hopeless
  // The weather's floor reaches only what the sky is about, so rain is
  // worth walking into for a Water type and worth nothing for a rat.
  // The two stack rather than the kinder one winning, and the total is
  // capped at a perfect value: a floor above the ceiling would hand
  // over something the game cannot roll
  const sky = options.weather;
  const minimumIV = Math.min(
    MAX_IV,
    (isRaidEncounter(type) ? RAID_MIN_IV : 0) +
      (isRaidEncounter(type) && featured ? RAID_FAMILY_DAY_MIN_IV : 0) +
      (sky != null && isWeatherFavored(sky, getSpeciesData(species).types) ? WEATHER_MIN_IV : 0) +
      (options.minimumIV ?? 0),
  );

  // Slices in trait order: level, gender, ability, nature — all but
  // the level are read by the derive helpers above
  const levelSlice = traitValue & TRAIT_MASK;

  const [lowest, highest] = options.levels ?? getSpawnLevels(species);
  const level =
    options.level ?? lowest + Math.floor((levelSlice / TRAIT_RANGE) * (highest - lowest + 1));

  // A Totem-sized pokemon is perfect in three stats at the least,
  // which three read off the trait value so two prizes differ
  const totem = type === EncounterType.TotemRaid;
  const perfectFrom = (traitValue >>> 0) % STAT_ORDER.length;
  // An Alpha's three are any three, drawn off the prize's own values,
  // which the raid's seed and the player decide
  const alpha =
    type === EncounterType.AlphaRaid || options.perfect === true
      ? pickAlphaPerfectStats(seededRandom(`${individualValue}:${traitValue}:alpha`))
      : null;
  const isPerfect = (index: number): boolean =>
    (totem &&
      (index - perfectFrom + STAT_ORDER.length) % STAT_ORDER.length < TOTEM_PERFECT_STATS) ||
    (alpha?.has(STAT_ORDER[index]) ?? false);
  const sliceIV = (index: number): number =>
    isPerfect(index)
      ? MAX_IV
      : raiseIV((individualValue >>> (IV_BITS * index)) & IV_MASK, minimumIV);

  const ivs = packIVs({
    [Stats.HP]: sliceIV(0),
    [Stats.Attack]: sliceIV(1),
    [Stats.Defense]: sliceIV(2),
    [Stats.SpecialAttack]: sliceIV(3),
    [Stats.SpecialDefense]: sliceIV(4),
    [Stats.Speed]: sliceIV(5),
  });

  // The ability slice serves twice: its band picks the pool, and its
  // position within the band picks the pool index. On the family's own
  // day the hidden band is the wider one
  const ability = totem
    ? getTotemAbility(species)
    : deriveAbility(
        species,
        traitValue,
        (featured ? SPECIES_DAY_HIDDEN_ABILITY_BOOST : 1) * (options.hiddenBoost ?? 1),
      );

  // Modern mechanics: gender is a pure ratio roll independent of any
  // stat, from its own dedicated slice
  const gender = deriveGender(species, traitValue);

  // Whether the sky has any say in what this one arrives with. A wild
  // meeting, a raid prize won under the sky over its lair and a fossil
  // opened on a bench under one are all asked; an egg passes the
  // answer itself, since it is claimed rather than met
  const underTheSky =
    options.skyGifts ??
    (type === EncounterType.Wild || type === EncounterType.Revived || isRaidEncounter(type));

  // The last four level-up moves learnable at this level, and the room
  // a fogbow hands over on top of them: a move the line would
  // otherwise have had to be bred or taught for. Seeded by the trait
  // value alone, since what a pokemon knows is the pokemon's rather
  // than the trainer's
  const roll = bonusMoveRoll(traitValue);
  const moves =
    underTheSky && sky != null && widensMoveSlots(sky)
      ? deriveBonusMoves(
          species,
          level,
          roll,
          bonusMoveSlots(roll(), FOGBOW_MOVE_CHANCE, FOGBOW_SECOND_MOVE_CHANCE, FOGBOW_MOVE_SLOTS),
        )
      : deriveMoves(species, level);
  const nature = deriveNature(traitValue);
  // A mirage shows what is not there to be seen: a meeting under one
  // can keep a second ability out of its line's hidden pool, and more
  // rarely its family's signature, which is the ability nothing rolls
  const hiddenExtra =
    underTheSky && sky != null && grantsHiddenAbility(sky)
      ? deriveExtraHidden(species, traitValue, FATA_MORGANA_HIDDEN_CHANCE, ability)
      : null;
  const signature =
    underTheSky && sky != null && grantsSignature(sky)
      ? deriveSignature(species, traitValue, FATA_MORGANA_SIGNATURE_CHANCE)
      : null;
  // The one it rolled first, so the list reads as what it is: what it
  // would have had under any sky, and what this one added
  const abilities = [
    ...new Set([
      ability,
      ...(hiddenExtra == null ? [] : [hiddenExtra]),
      ...(signature == null ? [] : [signature]),
    ]),
  ];

  return {
    type,
    species,
    level,
    individualValue,
    traitValue,
    ivs,
    lair: options.lair ?? null,
    nature,
    ability,
    ...(abilities.length > 1 ? { abilities } : {}),
    gender,
    shiny:
      userId != null &&
      deriveShiny(species, traitValue, snapshot.timestamp, userId, {
        type,
        weather: sky,
        shinyBoost: options.shinyBoost,
      }),
    // A dark day closes a share of the hearts that arrive under it,
    // rolled per pokemon and per player the way the sparkle is. A
    // caller that already knows keeps saying: a shadow raid's prize
    // and a syndicate's pokemon are shadowed whatever the sky is doing.
    // A true shadow is one whatever it was met in: the shadow is what
    // it is rather than something done to it
    shadow:
      isTrueShadow(species) ||
      (options.shadow ??
        (userId != null &&
          sky != null &&
          shadowsMeetings(sky) &&
          isShadowableEncounter(type) &&
          isShadowedFor(userId, traitValue, DARK_DAY_SHADOW_CHANCE))),
    moves,
    // Wild meetings only: a raid prize and a hatchling arrive with
    // empty hands, and a Rocket's pokemon is carrying whatever its
    // trainer gave it rather than what its species picks up
    items:
      type === EncounterType.Wild ? deriveHeldItems(species, traitValue, options.heldBoost) : [],
    timestamp: snapshot.timestamp,
    x: snapshot.chunk.x,
    y: snapshot.chunk.y,
    biome:
      options.biome ??
      (options.cell == null ? snapshot.chunk.biome : snapshot.biomeAt(options.cell)),
    ...(options.phenomenon == null ? {} : { phenomenon: options.phenomenon }),
  };
}

export {
  ENCOUNTER_TYPE_NAMES,
  EncounterType,
  isFatefulEncounter,
  isRaidEncounter,
  isShadowableEncounter,
} from './kinds';
export type { Encounter } from './shape';
export {
  SINGLE_SPAWN_LEVELS,
  SPECIAL_SPAWN_LEVELS,
  PRIZED_SPAWN_LEVELS,
  getSpawnLevels,
  levelInBand,
} from './levels';
export {
  MAX_SIZE_SCALE,
  MIN_SIZE_SCALE,
  MOVE_LIMIT,
  RAID_FAMILY_DAY_MIN_IV,
  RAID_MIN_IV,
  deriveAbility,
  deriveGender,
  deriveHeldItems,
  deriveNature,
  deriveCatchSize,
  deriveSize,
  deriveExtraHidden,
  deriveSignature,
  deriveSizeScale,
  deriveTrainedAbilities,
  isShadowedFor,
  isShinyFor,
} from './traits';
export type { Size } from './traits';
export {
  bonusMoveRoll,
  bonusMoveSlots,
  deriveBonusMoves,
  deriveMoves,
  fillBonusMoves,
} from './moves';
