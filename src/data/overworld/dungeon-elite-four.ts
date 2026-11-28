import AleaRNG from '../../core/alea';
import type Awards from '../ids/awards';
import { LEAGUE_HONORS } from '../ids/awards';
import type Biome from '../ids/biome';
import type { Species } from '../ids/species';
import {
  BIOME_ELITE_MEMBERS,
  CHAMPIONS,
  CHAMPION_LEAGUES,
  CHAMPION_PARTIES,
  type Champion,
  ELITE_MEMBERS,
  ELITE_MEMBER_HONORS,
  ELITE_MEMBER_LEAGUES,
  ELITE_MEMBER_SIGNATURES,
  EXPERT_PARTY_SIZE,
  type EliteMember,
  getEliteBadges,
  getEliteMemberRoster,
} from './experts';

/**
 * The League tower: one run of eight floors behind a town's `EliteFour`
 * lot. Floors 1 to 3 (indices 0 to 2) are Victory Road, the landing sits
 * above them, floors 4 to 7 (indices 3 to 6) hold one Elite Four member
 * each with two of their trainers, and floor 8 (index 7) is the
 * Champion alone. Pure, so the browser, the server and the tests read
 * the same plan.
 */

/** Every floor of the tower, Victory Road included */
export const TOWER_FLOORS = 8;

/**
 * The landing's floor index: the first Elite Four floor, where a climb
 * past Victory Road starts. Equal to `VICTORY_ROAD_FLOORS` in
 * `dungeon.ts`, written out because the kind file reads this module
 * while the chunk modules are still loading, before `dungeon.ts` is
 */
export const LANDING_FLOOR = 3;

/** The Champion's floor index, the tower's top */
export const CHAMPION_FLOOR = TOWER_FLOORS - 1;

/** How many trainers stand on each member's floor besides the member */
export const LADDER_TRAINERS = 2;

/** How many pokemon a member's trainer fields */
export const TRAINER_PARTY_SIZE = 4;

/** The label of a Victory Road ace or a member's trainer, which picks the foe's roster */
export const ACE_LABEL = 'ace';

/** The label of the Elite Four member on the stairs */
export const MEMBER_LABEL = 'member';

/** The label of the Champion at the top */
export const CHAMPION_LABEL = 'champion';

/** One player in a tower's Hall of Fame */
export interface HallOfFameEntry {
  nickname: string;
  /** When their run cleared the tower */
  clearedAt: number;
}

/** How many names the Hall of Fame shows, first clears first */
export const HALL_OF_FAME_LIMIT = 20;

/** One league's tower: its four members in floor order, its Champion and its badge case */
export interface TowerLeague {
  league: string;
  members: EliteMember[];
  champion: Champion;
  badges: Awards[];
}

/** The member who holds each Elite Four mark */
const MEMBER_OF_HONOR = new Map<Awards, EliteMember>();

for (const member of ELITE_MEMBERS) {
  MEMBER_OF_HONOR.set(ELITE_MEMBER_HONORS[member], member);
}

/** The towers by league, in the order `LEAGUE_HONORS` lists the leagues */
const LEAGUES = new Map<string, TowerLeague>();

for (const [league, honors] of Object.entries(LEAGUE_HONORS)) {
  // The members climb in the order the league's marks are listed
  const members: EliteMember[] = [];

  for (const honor of honors) {
    const member = MEMBER_OF_HONOR.get(honor);

    if (member != null) {
      members.push(member);
    }
  }

  let champion: Champion | null = null;

  for (const one of CHAMPIONS) {
    if (CHAMPION_LEAGUES[one] === league) {
      champion = one;
      break;
    }
  }
  if (members.length !== honors.length || champion == null) {
    throw new Error(`The ${league} League needs four members and a champion`);
  }
  LEAGUES.set(league, { league, members, champion, badges: getEliteBadges(members[0]) });
}

/** One league's tower, by the name the league is written in. Throws for an unknown league */
export function getTowerLeague(league: string): TowerLeague {
  const found = LEAGUES.get(league);

  if (found == null) {
    throw new Error(`No League tower for ${league}`);
  }
  return found;
}

/** Every league with a tower */
export function listTowerLeagues(): string[] {
  return [...LEAGUES.keys()];
}

/**
 * Which league's tower stands on a town's `EliteFour` lot. A fixture of
 * the lot, drawn once from the chunk seed and the cell: the league of a
 * member the biome seats, so a cold country still keeps an ice
 * specialist's league. Fixed for good, so a region's badge case, its
 * Hall of Fame and its Victory Road record never change hands
 */
export function findLotLeague(chunkSeed: string, biome: Biome, cell: number): string {
  // A biome no seat is written for falls back to every member
  const seated = Object.hasOwn(BIOME_ELITE_MEMBERS, biome) ? BIOME_ELITE_MEMBERS[biome] : [];
  const pool = seated.length > 0 ? seated : ELITE_MEMBERS;
  const rng = new AleaRNG(`${chunkSeed}league${cell}`);

  return ELITE_MEMBER_LEAGUES[pool[Math.floor(rng.random() * pool.length)]];
}

/** The member who holds a ladder floor, or null below the landing and on the Champion's floor */
export function getFloorMember(tower: TowerLeague, floor: number): EliteMember | null {
  if (floor < LANDING_FLOOR || floor >= CHAMPION_FLOOR) {
    return null;
  }
  return tower.members[floor - LANDING_FLOOR] ?? null;
}

/** A spawn roll: the species, its individual value and its trait value */
export type TowerSpawn = [species: Species, individualValue: number, traitValue: number];

/** A member's own six: five out of their pool, and their signature last */
export function createMemberParty(member: EliteMember, seed: string): TowerSpawn[] {
  const pool = getEliteMemberRoster(member);
  const rng = new AleaRNG(seed);
  const party: TowerSpawn[] = [];

  for (let at = 0; at < EXPERT_PARTY_SIZE - 1 && pool.length > 0; at += 1) {
    party.push([pool[Math.floor(rng.random() * pool.length)], rng.int32(), rng.int32()]);
  }
  party.push([ELITE_MEMBER_SIGNATURES[member], rng.int32(), rng.int32()]);
  return party;
}

/** One of a member's trainers: four out of the member's own pool, with no signature */
export function createTrainerParty(member: EliteMember, seed: string): TowerSpawn[] {
  const pool = getEliteMemberRoster(member);
  const rng = new AleaRNG(seed);
  const party: TowerSpawn[] = [];

  for (let at = 0; at < TRAINER_PARTY_SIZE && pool.length > 0; at += 1) {
    party.push([pool[Math.floor(rng.random() * pool.length)], rng.int32(), rng.int32()]);
  }
  return party;
}

/** The Champion's own named six, only the values drawn */
export function createChampionParty(champion: Champion, seed: string): TowerSpawn[] {
  const rng = new AleaRNG(seed);
  const party: TowerSpawn[] = [];

  for (const species of CHAMPION_PARTIES[champion]) {
    party.push([species, rng.int32(), rng.int32()]);
  }
  return party;
}
