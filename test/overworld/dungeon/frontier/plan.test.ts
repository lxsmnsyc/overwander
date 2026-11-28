import { beforeAll, describe, expect, it } from 'vitest';
import { EMBLEM_PATHS } from '../../../../src/canvas/gate/emblems';
import { GateStyle, hasGateStyle } from '../../../../src/canvas/gate/registry';
import { getFoeSheet } from '../../../../src/canvas/dungeon/look';
import registerGameData from '../../../../src/data/index';
import { getDungeonPurse } from '../../../../src/data/overworld/dungeon';
import {
  BRAIN_FLOOR,
  BRAIN_LABEL,
  FACTORY_LABEL,
  FRONTIER_FLOORS,
  createBrainParty,
  drawRentalParty,
  getFrontierPartyLimit,
  getFrontierRule,
  holdsFrontierCrown,
  isCounterRule,
  listFrontierFoes,
} from '../../../../src/data/overworld/dungeon-frontier';
import { getFrontierSymbol } from '../../../../src/data/overworld/dungeon-prizes';
import {
  ArcadePanel,
  FRONTIER_BRAINS,
  FRONTIER_BRAIN_CHARSETS,
  FRONTIER_BRAIN_GOLD_PARTIES,
  FRONTIER_BRAIN_PARTIES,
  FRONTIER_BRAIN_RULES,
  FRONTIER_BRAIN_SYMBOLS,
  FRONTIER_BRAIN_TITLES,
  FRONTIER_RENTAL_OFFER,
  FRONTIER_TEAM_SIZE,
  FrontierRule,
  getRentalPool,
} from '../../../../src/data/overworld/experts';
import { Statuses, packStatuses } from '../../../../src/data/ids/status';
import { findFightRental } from '../../../../src/game/dungeon/entry';
import type { CatchSnapshot } from '../../../../src/model/catch-snapshot';
import {
  DungeonKind,
  type DungeonRef,
  type DungeonRunRecord,
  asDungeonRunRecord,
} from '../../../../src/model/dungeon-record';
import { getMaxHealth } from '../../../../src/model/health';
import ChunkSnapshot from '../../../../src/overworld/chunk-snapshot';
import getWorld from '../../../../src/overworld/current';
import findKeyBrain from '../../../../src/overworld/dungeon/brains';
import { getEntranceStyle } from '../../../../src/overworld/dungeon/entrances';
import { getFightPayKey, rollFightPurse } from '../../../../src/overworld/dungeon/fights';
import { drawRunFloor, getRunFloorKinds } from '../../../../src/overworld/dungeon/run-floor';
import {
  FRONTIER_OUTFIT,
  FRONTIER_PARTY_LEVELS,
  applyHouseRule,
  createStopParty,
  rentalOffer,
} from '../../../../src/overworld/stop';
import { type FrontierHouseCell, findFrontierHouses } from './houses';

let houses: FrontierHouseCell[] = [];

beforeAll(() => {
  registerGameData();
  houses = findFrontierHouses(getWorld(), 6);
});

function createRun(ref: DungeonRef, floor: number, id = 'run-1'): DungeonRunRecord {
  return asDungeonRunRecord({ id, ref, floor, status: 'active', party: ['a'] });
}

/** One of a house's pokemon, raised as the house raises them */
function createMember(chunk: FrontierHouseCell['chunk']): CatchSnapshot {
  return createStopParty(
    new ChunkSnapshot(chunk, 0),
    drawRentalParty('member'),
    false,
    FRONTIER_PARTY_LEVELS,
    FRONTIER_OUTFIT,
  )[0];
}

describe('the Battle Frontier plan', () => {
  it('climbs seven floors at every house: a Factory trainer on six stairs, the Brain on top', () => {
    expect(getRunFloorKinds()).toContain(DungeonKind.Frontier);
    expect(FRONTIER_FLOORS).toBe(7);
    expect(BRAIN_FLOOR).toBe(FRONTIER_FLOORS - 1);
    expect(houses.length).toBeGreaterThan(0);
    for (const { ref } of houses) {
      for (let at = 0; at < FRONTIER_FLOORS; at++) {
        const floor = drawRunFloor(createRun(ref, at));
        const top = at === BRAIN_FLOOR;

        expect(floor.rooms).toHaveLength(1);
        expect(floor.stashes).toEqual([]);
        expect(floor.foes).toHaveLength(1);
        expect(floor.foes[0]).toMatchObject(
          top ? { tier: 'boss', label: BRAIN_LABEL } : { tier: 'guard', label: FACTORY_LABEL },
        );
        expect(floor.stairs == null).toBe(top);
      }
    }
    expect(listFrontierFoes(0)).toEqual([{ tier: 'guard', label: FACTORY_LABEL }]);
    expect(listFrontierFoes(BRAIN_FLOOR)).toEqual([{ tier: 'boss', label: BRAIN_LABEL }]);
  });

  it('reads the Brain off the house, and stands them on top in their own sheet', () => {
    for (const { chunk, cell, ref } of houses) {
      const brain = findKeyBrain(ref.key);

      expect(brain).toBe(new ChunkSnapshot(chunk, 0).getFrontierBrain(cell));
      if (brain == null) {
        continue;
      }

      const floor = drawRunFloor(createRun(ref, BRAIN_FLOOR));

      expect(getFoeSheet(DungeonKind.Frontier, floor, floor.foes[0])).toBe(
        FRONTIER_BRAIN_CHARSETS[brain][0],
      );
    }
  });

  it('fights every floor under the Brain’s own rule, three a side and one at the Hall', () => {
    for (const brain of FRONTIER_BRAINS) {
      const rule = getFrontierRule(brain);

      expect(rule).toBe(FRONTIER_BRAIN_RULES[brain]);
      expect(getFrontierPartyLimit(brain)).toBe(
        rule === FrontierRule.Singled ? 1 : FRONTIER_TEAM_SIZE,
      );
      expect(isCounterRule(rule)).toBe(
        rule === FrontierRule.Countered || rule === FrontierRule.Singled,
      );
    }
  });

  it('fields the first three, the second three for a holder of silver, and rents where none are named', () => {
    const pool = new Set(getRentalPool());

    for (const brain of FRONTIER_BRAINS) {
      const first = createBrainParty(brain, false, 'seed');
      const second = createBrainParty(brain, true, 'seed');

      expect(first).toEqual(createBrainParty(brain, false, 'seed'));
      if (FRONTIER_BRAIN_PARTIES[brain].length === 0) {
        expect(first).toHaveLength(FRONTIER_TEAM_SIZE);
        for (const [species] of first) {
          expect(pool.has(species)).toBe(true);
        }
        continue;
      }

      const named: number[] = [];
      const gold: number[] = [];

      for (const [species] of first) {
        named.push(species);
      }
      for (const [species] of second) {
        gold.push(species);
      }
      expect(named).toEqual(FRONTIER_BRAIN_PARTIES[brain]);
      expect(gold).toEqual(FRONTIER_BRAIN_GOLD_PARTIES[brain]);
    }
    // A Factory trainer's three come out of the crate, the same for the same seed
    const factory = drawRentalParty('foe');

    expect(factory).toHaveLength(FRONTIER_TEAM_SIZE);
    expect(drawRentalParty('foe')).toEqual(factory);
    for (const [species] of factory) {
      expect(pool.has(species)).toBe(true);
    }
  });

  it('applies the Pyramid’s and the Arcade’s rooms to the house’s own side', () => {
    const party = [{ ...createMember(houses[0].chunk), statuses: 0 }];

    expect(party[0].items.length).toBeGreaterThan(0);
    expect(applyHouseRule(party, { stripped: true, panel: undefined })[0].items).toEqual([]);
    expect(applyHouseRule(party, { stripped: false, panel: undefined })[0].items).toEqual(
      party[0].items,
    );
    expect(applyHouseRule(party, { stripped: false, panel: ArcadePanel.Poisoned })[0].statuses).toBe(
      packStatuses([Statuses.Poisoned]),
    );

    const mended = applyHouseRule(party, { stripped: false, panel: ArcadePanel.Mended })[0];

    expect(mended.health).toBe(getMaxHealth(mended));
    expect(applyHouseRule(party, { stripped: false, panel: ArcadePanel.Sun })[0]).toBe(party[0]);
  });

  it('lays out the same rental table for a fight across reloads, and another for the next', () => {
    const ref = houses[0].ref;
    const run = createRun(ref, 0);
    const foe = drawRunFloor(run).foes[0];
    const offer = rentalOffer(getFightPayKey(run, foe));

    expect(offer).toHaveLength(FRONTIER_RENTAL_OFFER);
    // A reload reads the run again: the same fight deals the same six
    const reloaded = createRun(ref, 0);

    expect(rentalOffer(getFightPayKey(reloaded, drawRunFloor(reloaded).foes[0]))).toEqual(offer);

    const next = createRun(ref, 1);

    expect(rentalOffer(getFightPayKey(next, drawRunFloor(next).foes[0]))).not.toEqual(offer);
    // The board offers it only at the Factory, and the same six the server draws
    for (const house of houses) {
      const at = createRun(house.ref, 0);
      const guard = drawRunFloor(at).foes[0];
      const rental = findFightRental(at, guard);

      if (getFrontierRule(findKeyBrain(house.ref.key) ?? 0) === FrontierRule.Rented) {
        expect(rental).toEqual({
          offer: rentalOffer(getFightPayKey(at, guard)),
          size: FRONTIER_TEAM_SIZE,
        });
      } else {
        expect(rental).toBeNull();
      }
    }
  });

  it('pays 25k to 60k for each stairs guard, the Brain 200k to 400k, and nothing in the rooms', () => {
    expect(getDungeonPurse(DungeonKind.Frontier, 'guard', 0)).toEqual([25000, 60000]);
    expect(getDungeonPurse(DungeonKind.Frontier, 'boss', BRAIN_FLOOR)).toEqual([200000, 400000]);
    expect(getDungeonPurse(DungeonKind.Frontier, 'room', 0)).toBeNull();
    expect(getDungeonPurse(DungeonKind.Frontier, 'horde', 0)).toBeNull();

    const ref = houses[0].ref;

    for (let at = 0; at < FRONTIER_FLOORS; at++) {
      const run = createRun(ref, at);
      const floor = drawRunFloor(run);
      const purse = rollFightPurse(run, floor, floor.foes[0], 'player');
      const [low, high] = at === BRAIN_FLOOR ? [200000, 400000] : [25000, 60000];

      expect(purse).toBeGreaterThanOrEqual(low);
      expect(purse).toBeLessThanOrEqual(high);
    }
  });

  it('opens to the region’s Champion and pays silver, then gold', () => {
    for (const brain of FRONTIER_BRAINS) {
      const [silver, gold] = FRONTIER_BRAIN_SYMBOLS[brain];

      expect(holdsFrontierCrown(new Set(), brain)).toBe(false);
      expect(holdsFrontierCrown(new Set([FRONTIER_BRAIN_TITLES[brain]]), brain)).toBe(true);
      expect(getFrontierSymbol(brain, false)).toBe(silver);
      expect(getFrontierSymbol(brain, true)).toBe(gold);
    }
  });
});

describe('the Battle Frontier gate', () => {
  it('stands on the house the world already lays, drawn in its own style', () => {
    for (const { chunk, cell } of houses) {
      expect(getEntranceStyle(chunk, cell)).toBe(GateStyle.BattleFrontier);
    }
    expect(hasGateStyle(GateStyle.BattleFrontier)).toBe(true);
    expect(EMBLEM_PATHS.frontier).toHaveLength(1);
  });
});
