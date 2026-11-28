import AleaRNG from '../../core/alea';
import type { FoeSpec } from '../../overworld/dungeon/floor';
import Biome, { isOpenSea } from '../ids/biome';
import { Items } from '../ids/items';
import { Species } from '../ids/species';
import TrainerClass from '../ids/trainers';
import Landmark from './landmark';
import { TRAINER_CHARSETS } from './trainers/classes';

/**
 * The Companion Trail: the easy kind, after the DPPt partners. A
 * partner meets the player at the gate and walks the trail with them.
 * Every fight is a double battle with the partner's pokemon on the
 * player's side. The partner heals the party after every other won
 * fight, and gives their gift at the exit on the first clear. Pure, so
 * the kind file, the server, the board and the tests read one plan.
 */

/** Who walks a trail. Append-only: the number is stored on the run */
export const enum TrailPartner {
  Cheryl = 1,
  Mira = 2,
  Riley = 3,
  Buck = 4,
  Marley = 5,
}

/** Every partner, in number order */
export const TRAIL_PARTNERS: readonly TrailPartner[] = [
  TrailPartner.Cheryl,
  TrailPartner.Mira,
  TrailPartner.Riley,
  TrailPartner.Buck,
  TrailPartner.Marley,
];

/** What the partner gives at the exit on the first clear: an item, or an egg of a species */
export type TrailGift = { item: Items } | { egg: Species };

/** One partner: who they bring, what they give, the sheet they walk in and who stands on their trail */
export interface TrailPartnerData {
  /** Their gate's draws and their words, by name */
  label: string;
  species: Species;
  gift: TrailGift;
  sheet: string;
  /** The trainer classes their trail's fights are drawn from, after their DPPt route */
  trainers: readonly TrainerClass[];
  /** The share of the chunks they may stand in that hold their gate */
  chance: number;
}

/**
 * The five partners. Buck's Flame Orb and Marley's Quick Claw are this
 * game's own picks; the mainline gives none.
 *
 * The chances aim at about 2% of the surface's chunks holding a trail
 * gate, all five partners together, close to the Summit's 1 in 40.
 * Each is set against how common its country is and how often a gate
 * finds room there: forests are few, so Cheryl's is 1 in 10; cave
 * mouths stand in about two chunks in five and islands are small, so
 * Mira's and Riley's are rarer; volcanoes and badlands are scarce, so
 * Buck's and Marley's stand in half of them. Over 4096 chunks of one
 * seed that gives 73 gates (1.8%)
 */
export const PARTNERS: Record<TrailPartner, TrailPartnerData> = {
  [TrailPartner.Cheryl]: {
    label: 'cheryl',
    species: Species.Chansey,
    gift: { item: Items.LuckyEgg },
    sheet: 'characters/dppt/cheryl',
    trainers: [
      TrainerClass.SinnohBugCatcher,
      TrainerClass.SinnohLass,
      TrainerClass.SinnohAromaLady,
      TrainerClass.SinnohCamper,
    ],
    chance: 1 / 10,
  },
  [TrailPartner.Mira]: {
    label: 'mira',
    species: Species.Kadabra,
    gift: { item: Items.TwistedSpoon },
    sheet: 'characters/dppt/mira',
    trainers: [TrainerClass.SinnohHiker, TrainerClass.SinnohRuinManiac, TrainerClass.SinnohPsychic],
    chance: 1 / 28,
  },
  [TrailPartner.Riley]: {
    label: 'riley',
    species: Species.Lucario,
    gift: { egg: Species.Riolu },
    sheet: 'characters/dppt/riley',
    trainers: [
      TrainerClass.Worker,
      TrainerClass.SinnohHiker,
      TrainerClass.SinnohSailor,
      TrainerClass.SinnohRuinManiac,
    ],
    chance: 1 / 18,
  },
  [TrailPartner.Buck]: {
    label: 'buck',
    species: Species.Claydol,
    gift: { item: Items.FlameOrb },
    sheet: 'characters/dppt/buck',
    trainers: [
      TrainerClass.SinnohHiker,
      TrainerClass.SinnohBlackBelt,
      TrainerClass.SinnohDragonTamer,
      TrainerClass.SinnohRuinManiac,
    ],
    chance: 1 / 2,
  },
  [TrailPartner.Marley]: {
    label: 'marley',
    species: Species.Arcanine,
    gift: { item: Items.QuickClaw },
    sheet: 'characters/dppt/marley',
    trainers: [
      TrainerClass.Cyclist,
      TrainerClass.SinnohBlackBelt,
      TrainerClass.SinnohDragonTamer,
      TrainerClass.SinnohSkier,
    ],
    chance: 1 / 2,
  },
};

/** The countries Cheryl's Eterna Forest stands for */
const FOREST_BIOMES = new Set<Biome>([
  Biome.TemperateForest,
  Biome.TemperateRainforest,
  Biome.Woodland,
]);

/** The fewest and most floors a trail has, drawn per run */
export const TRAIL_FLOORS_MIN = 3;
export const TRAIL_FLOORS_MAX = 5;

/** How many trainers stand in the rooms of each floor, besides the one on the stairs or at the end */
export const TRAIL_ROOM_TRAINERS = 2;

/** The label of every trainer on a trail, which picks the roster */
export const TRAIL_TRAINER_LABEL = 'trainer';

/** How many trainers each trail fight is: a pair, met side by side, as the DPPt partners' tag battles */
export const TRAIL_PAIR = 2;

/** How many pokemon each trail trainer fields: few, since the trail is the easy kind */
export const TRAIL_PARTY_SIZE = 3;

/** How many won fights the partner waits between heals */
export const TRAIL_HEAL_EVERY = 2;

/**
 * Who stands at a trail gate in a chunk, from what the chunk laid before
 * any gate: Mira beside a cave mouth, Riley out at sea on an island,
 * Buck on a volcano, Marley in the badlands and Cheryl in a forest.
 * Null where no partner walks. A chunk holds one trail gate at most, so
 * this one answer names the partner of any trail gate in it
 */
export function findChunkPartner(
  biome: Biome,
  landmarks: ReadonlyMap<number, Landmark>,
): TrailPartner | null {
  // A mouth wins over the country it is cut into, as Wayward Cave opens off a route
  for (const landmark of landmarks.values()) {
    if (landmark === Landmark.CaveMouth) {
      return TrailPartner.Mira;
    }
  }
  if (isOpenSea(biome)) {
    return TrailPartner.Riley;
  }
  if (biome === Biome.Volcano) {
    return TrailPartner.Buck;
  }
  if (biome === Biome.Badlands) {
    return TrailPartner.Marley;
  }
  return FOREST_BIOMES.has(biome) ? TrailPartner.Cheryl : null;
}

/** The cave mouth a chunk holds, which Mira's gate stands beside, or null */
export function findChunkMouth(landmarks: ReadonlyMap<number, Landmark>): number | null {
  for (const [cell, landmark] of landmarks) {
    if (landmark === Landmark.CaveMouth) {
      return cell;
    }
  }
  return null;
}

/** How many floors one run's trail has, from its seed key, so a window keeps one length */
export function countTrailFloors(seedKey: string): number {
  const rng = new AleaRNG(`${seedKey}:trail-floors`);
  const spread = TRAIL_FLOORS_MAX - TRAIL_FLOORS_MIN + 1;

  return TRAIL_FLOORS_MIN + Math.floor(rng.random() * spread);
}

/**
 * Who stands on one floor: two trainers in the rooms, and one on the
 * stairs, or at the end of the trail on the last floor
 */
export function listTrailFoes(floor: number, floors: number): FoeSpec[] {
  const foes: FoeSpec[] = [
    { tier: floor >= floors - 1 ? 'boss' : 'guard', label: TRAIL_TRAINER_LABEL },
  ];

  for (let at = 0; at < TRAIL_ROOM_TRAINERS; at += 1) {
    foes.push({ tier: 'room', label: TRAIL_TRAINER_LABEL });
  }
  return foes;
}

/** The seed of one trainer of a trail foe's pair: the floor's seed key, the foe and their place in it */
export function getTrailTrainerSeed(seedKey: string, foeId: string, at: number): string {
  return `${seedKey}:${foeId}:${at}`;
}

/** The trainer class one trail foe stands for, drawn from the foe's seed out of the partner's list */
export function drawTrailTrainer(partner: TrailPartner, seed: string): TrainerClass {
  const classes = PARTNERS[partner].trainers;
  const rng = new AleaRNG(`${seed}:trail-trainer`);

  return classes[Math.floor(rng.random() * classes.length)];
}

/** The sheet a trail trainer stands in: one of their class's own, drawn from the same seed */
export function getTrailTrainerSheet(trainer: TrainerClass, seed: string): string {
  const sheets = TRAINER_CHARSETS[trainer];
  const rng = new AleaRNG(`${seed}:trail-sheet`);

  return sheets[Math.floor(rng.random() * sheets.length)] ?? '';
}

/**
 * Whether the partner heals the party after this won fight, given how
 * many fights the run has won with it: after every second one, counted
 * over all its floors
 */
export function isTrailHealDue(won: number): boolean {
  return won > 0 && won % TRAIL_HEAL_EVERY === 0;
}

/** The marker the gift is paid once under, per account and partner */
export function getTrailGiftKey(partner: TrailPartner): string {
  return `trail:gift:${partner}`;
}
