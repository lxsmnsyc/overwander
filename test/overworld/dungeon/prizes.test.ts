import { beforeAll, describe, expect, it } from 'vitest';
import registerGameData from '../../../src/data/index';
import { AWARD_NAMES } from '../../../src/data/awards';
import type { Items } from '../../../src/data/ids/items';
import { getItemData } from '../../../src/data/items/__create';
import { getSpeciesData } from '../../../src/data/species/__create';
import {
  DUNGEON_PRIZES,
  GOLDEN_CAP_FROM,
  STAIR_CAP,
  STAIR_GOLDEN_CAP,
  TRAIL_GIFTS,
} from '../../../src/data/overworld/dungeon-prizes';
import { LAIR_DROPS } from '../../../src/data/overworld/dungeon-lair';
import { getStairMilestone } from '../../../src/data/overworld/dungeon-stair';
import { PARTNERS, TRAIL_PARTNERS } from '../../../src/data/overworld/dungeon-trail';
import { DungeonKind } from '../../../src/model/dungeon-record';
import { hasDungeonEntrance } from '../../../src/overworld/dungeon/entrances';

/**
 * The one table of what each dungeon kind pays beyond its fights' gold:
 * every built kind has a row, every id in it names something that
 * exists, and the kinds pay from the table and keep no copy.
 */

beforeAll(() => {
  registerGameData();
});

/** Every kind the enum has, built or not */
const KINDS: DungeonKind[] = [
  DungeonKind.Hideout,
  DungeonKind.Lair,
  DungeonKind.EliteFour,
  DungeonKind.VictoryRoad,
  DungeonKind.Frontier,
  DungeonKind.EndlessStair,
  DungeonKind.CompanionTrail,
  DungeonKind.Summit,
];

describe('the dungeon prize table', () => {
  it('has a row for every built kind and none for a kind with no entrance', () => {
    for (const kind of KINDS) {
      expect(DUNGEON_PRIZES.has(kind), `kind ${kind}`).toBe(hasDungeonEntrance(kind));
    }
    // The lairs' row is what their hordes leave
    const dropped: Items[] = [];

    for (const drop of LAIR_DROPS) {
      dropped.push(drop.item);
    }
    expect(DUNGEON_PRIZES.get(DungeonKind.Lair)?.items).toEqual(dropped);
  });

  it('names only items, species and awards that exist', () => {
    for (const [kind, row] of DUNGEON_PRIZES) {
      for (const item of row.items) {
        expect(() => getItemData(item), `kind ${kind} item ${item}`).not.toThrow();
      }
      for (const species of row.eggs) {
        expect(() => getSpeciesData(species), `kind ${kind} egg ${species}`).not.toThrow();
      }
      for (const award of row.awards()) {
        expect(AWARD_NAMES[award], `kind ${kind} award ${award}`).toBeTruthy();
      }
      expect(row.gold.length, `kind ${kind}`).toBeGreaterThan(0);
    }
  });

  it('lists the awards the League, the Summit and the Frontier hang', () => {
    expect(DUNGEON_PRIZES.get(DungeonKind.EliteFour)?.awards().length).toBeGreaterThan(0);
    expect(DUNGEON_PRIZES.get(DungeonKind.Summit)?.awards().length).toBeGreaterThan(0);
    expect(DUNGEON_PRIZES.get(DungeonKind.Frontier)?.awards().length).toBeGreaterThan(0);
    expect(DUNGEON_PRIZES.get(DungeonKind.CompanionTrail)?.awards()).toEqual([]);
    expect(DUNGEON_PRIZES.get(DungeonKind.EndlessStair)?.awards()).toEqual([]);
  });

  it('is what the trail partners give and the Stair milestones pay', () => {
    for (const partner of TRAIL_PARTNERS) {
      const { label, gift } = PARTNERS[partner];

      expect(gift).toBe(TRAIL_GIFTS[label]);
    }
    expect(getStairMilestone(8)?.item).toBe(STAIR_CAP);
    expect(getStairMilestone(GOLDEN_CAP_FROM)?.item).toBe(STAIR_GOLDEN_CAP);

    const trail = DUNGEON_PRIZES.get(DungeonKind.CompanionTrail);

    expect(trail?.items.length).toBe(4);
    expect(trail?.eggs.length).toBe(1);
    expect(DUNGEON_PRIZES.get(DungeonKind.EndlessStair)?.items).toEqual([
      STAIR_CAP,
      STAIR_GOLDEN_CAP,
    ]);
  });
});
