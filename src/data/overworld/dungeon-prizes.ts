import { DungeonKind } from '../../model/dungeon-record';
import { SYNDICATES, SYNDICATE_BOSS_HONORS } from './syndicate';
import type Awards from '../ids/awards';
import { Items } from '../ids/items';
import { Species } from '../ids/species';
import {
  CHAMPIONS,
  CHAMPION_TITLES,
  type Champion,
  ELITE_MEMBERS,
  ELITE_MEMBER_HONORS,
  type EliteMember,
  FRONTIER_BRAINS,
  FRONTIER_BRAIN_SYMBOLS,
  type FrontierBrain,
  LEGENDS,
  LEGEND_HONORS,
  type Legend,
} from './experts';

/**
 * What every dungeon kind pays beyond its fights' gold bands, in one
 * table. The kinds read their prizes from here, so the release text and
 * the table test read the same list the server pays from.
 *
 * Gold bands stay in `dungeon.ts` beside the purses. Marks, titles and
 * symbols are written in the experts' yaml, so the rows read them
 * through the getters below and keep no copy.
 *
 * The chunk modules load the kind files before most data has run, so
 * nothing here may read another dungeon data module at module level.
 */

/** The ledger reasons a dungeon pays gold under */
export type DungeonGoldReason = 'dungeon-reward' | 'stair-milestone';

/** What a Companion Trail partner gives on the first clear: an item, or an egg of a species */
export type TrailGift = { item: Items } | { egg: Species };

/** Who walks a trail, by the label their data and words are kept under */
export type TrailPartnerLabel = 'cheryl' | 'mira' | 'riley' | 'buck' | 'marley';

/**
 * Each partner's gift, once per account. Buck's Flame Orb and Marley's
 * Quick Claw are this game's own picks. The mainline gives none
 */
export const TRAIL_GIFTS: Record<TrailPartnerLabel, TrailGift> = {
  cheryl: { item: Items.LuckyEgg },
  mira: { item: Items.TwistedSpoon },
  riley: { egg: Species.Riolu },
  buck: { item: Items.FlameOrb },
  marley: { item: Items.QuickClaw },
};

/** The cap an Endless Stair milestone pays below `GOLDEN_CAP_FROM` */
export const STAIR_CAP = Items.BottleCap;

/** The cap an Endless Stair milestone pays from `GOLDEN_CAP_FROM` up */
export const STAIR_GOLDEN_CAP = Items.GoldenBottleCap;

/** The first milestone floor that pays a Golden Bottle Cap */
export const GOLDEN_CAP_FROM = 48;

/** What a milestone pays in gold for each floor climbed */
export const STAIR_MILESTONE_GOLD = 2500;

/** The mark a League member pays, beaten on their floor */
export function getMemberMark(member: EliteMember): Awards {
  return ELITE_MEMBER_HONORS[member];
}

/** The title a League tower's clear pays */
export function getChampionTitle(champion: Champion): Awards {
  return CHAMPION_TITLES[champion];
}

/** The mark a Summit's clear pays, for the legend seated there */
export function getLegendMark(legend: Legend): Awards {
  return LEGEND_HONORS[legend];
}

/** The symbol a Frontier clear pays: silver the first time, gold once the silver one is held */
export function getFrontierSymbol(brain: FrontierBrain, holdsSilver: boolean): Awards {
  const [silver, gold] = FRONTIER_BRAIN_SYMBOLS[brain];

  return holdsSilver ? gold : silver;
}

/** What one kind can pay a player, beyond what its fights' gold bands say */
export interface DungeonPrizeRow {
  /** The ledger reasons its gold moves under */
  gold: readonly DungeonGoldReason[];
  /** Every item it can hand over */
  items: readonly Items[];
  /** Every species whose egg it can lay */
  eggs: readonly Species[];
  /** Every award it can hang. A getter, since the experts' yaml fills the tables */
  awards: () => Awards[];
}

/** The League's marks and titles, read off the yaml */
function listLeagueAwards(): Awards[] {
  const awards: Awards[] = [];

  for (const member of ELITE_MEMBERS) {
    awards.push(getMemberMark(member));
  }
  for (const champion of CHAMPIONS) {
    awards.push(getChampionTitle(champion));
  }
  return awards;
}

/** Every legend's mark */
function listLegendAwards(): Awards[] {
  const awards: Awards[] = [];

  for (const legend of LEGENDS) {
    awards.push(getLegendMark(legend));
  }
  return awards;
}

/** Every house's silver and gold symbols */
function listFrontierAwards(): Awards[] {
  const awards: Awards[] = [];

  for (const brain of FRONTIER_BRAINS) {
    awards.push(...FRONTIER_BRAIN_SYMBOLS[brain]);
  }
  return awards;
}

/** The trail's gifts, split into items and eggs */
function listTrailGifts(): { items: Items[]; eggs: Species[] } {
  const items: Items[] = [];
  const eggs: Species[] = [];

  for (const gift of Object.values(TRAIL_GIFTS)) {
    if ('item' in gift) {
      items.push(gift.item);
    } else {
      eggs.push(gift.egg);
    }
  }
  return { items, eggs };
}

/** Each syndicate's boss mark, which a cleared hideout pays */
function listHideoutAwards(): Awards[] {
  const awards: Awards[] = [];

  for (const syndicate of SYNDICATES) {
    awards.push(SYNDICATE_BOSS_HONORS[syndicate]);
  }
  return awards;
}

function listNoAwards(): Awards[] {
  return [];
}

const TRAIL_PRIZES = listTrailGifts();

/**
 * One row per built kind. A lair's hordes leave the items of
 * `LAIR_DROPS`, and the legendary at its end is a catch, which is no
 * item, egg or award. A hideout pays gold and its syndicate's boss mark
 */
export const DUNGEON_PRIZES: ReadonlyMap<DungeonKind, DungeonPrizeRow> = new Map([
  [
    DungeonKind.Hideout,
    { gold: ['dungeon-reward'], items: [], eggs: [], awards: listHideoutAwards },
  ],
  [
    DungeonKind.Lair,
    {
      gold: ['dungeon-reward'],
      items: [Items.HeartScale, Items.PPMax, Items.MaxRevive],
      eggs: [],
      awards: listNoAwards,
    },
  ],
  [
    DungeonKind.EliteFour,
    { gold: ['dungeon-reward'], items: [], eggs: [], awards: listLeagueAwards },
  ],
  [DungeonKind.Summit, { gold: ['dungeon-reward'], items: [], eggs: [], awards: listLegendAwards }],
  [
    DungeonKind.CompanionTrail,
    {
      gold: ['dungeon-reward'],
      items: TRAIL_PRIZES.items,
      eggs: TRAIL_PRIZES.eggs,
      awards: listNoAwards,
    },
  ],
  [
    DungeonKind.EndlessStair,
    {
      gold: ['stair-milestone'],
      items: [STAIR_CAP, STAIR_GOLDEN_CAP],
      eggs: [],
      awards: listNoAwards,
    },
  ],
  [
    DungeonKind.Frontier,
    { gold: ['dungeon-reward'], items: [], eggs: [], awards: listFrontierAwards },
  ],
]);
