import { beforeAll, describe, expect, it } from 'vitest';
import { GateStyle, hasGateStyle } from '../../../../src/canvas/gate/registry';
import registerGameData from '../../../../src/data/index';
import { LEAGUE_HONORS } from '../../../../src/data/ids/awards';
import { VICTORY_ROAD_FLOORS, getDungeonPurse } from '../../../../src/data/overworld/dungeon';
import {
  ACE_LABEL,
  CHAMPION_FLOOR,
  CHAMPION_LABEL,
  LANDING_FLOOR,
  MEMBER_LABEL,
  TOWER_FLOORS,
  TRAINER_PARTY_SIZE,
  createChampionParty,
  createMemberParty,
  createTrainerParty,
  findLotLeague,
  getFloorMember,
  getTowerLeague,
  listTowerLeagues,
} from '../../../../src/data/overworld/dungeon-elite-four';
import {
  CHAMPION_PARTIES,
  ELITE_MEMBER_HONORS,
  ELITE_MEMBER_SIGNATURES,
  EXPERT_PARTY_SIZE,
  getEliteBadges,
  getEliteMemberRoster,
} from '../../../../src/data/overworld/experts';
import Landmark from '../../../../src/data/overworld/landmark';
import {
  DungeonKind,
  type DungeonRunRecord,
  asDungeonRunRecord,
  getDungeonKey,
} from '../../../../src/model/dungeon-record';
import { dungeonAt, getEntranceStyle } from '../../../../src/overworld/dungeon/entrances';
import { isPayingFoe, rollFightPurse } from '../../../../src/overworld/dungeon/fights';
import { drawRunFloor, getRunFloorKinds } from '../../../../src/overworld/dungeon/run-floor';
import { ACE_TRAINER_GOLD, CHAMPION_GOLD, ELITE_GOLD } from '../../../../src/overworld/stop/gold';
import { getTownLots, townOfRegion } from '../../../../src/overworld/town';
import World from '../../../../src/overworld/world';
import { findTowerLots } from './towers';

beforeAll(() => {
  registerGameData();
});

function createRun(floor: number, cell = 7): DungeonRunRecord {
  return asDungeonRunRecord({
    id: 'run-a',
    ref: {
      kind: DungeonKind.EliteFour,
      key: getDungeonKey(1, DungeonKind.EliteFour, 0, 4, -2, cell),
      cell,
      windowAt: 10800000,
    },
    floor,
    status: 'active',
    party: ['a'],
  });
}

describe('the League tower plan', () => {
  it('has eight floors: the road below the landing, four members, then the Champion', () => {
    expect(getRunFloorKinds()).toContain(DungeonKind.EliteFour);
    expect(TOWER_FLOORS).toBe(8);
    expect(LANDING_FLOOR).toBe(VICTORY_ROAD_FLOORS);
    expect(CHAMPION_FLOOR).toBe(7);

    for (let floor = 0; floor < TOWER_FLOORS; floor++) {
      const drawn = drawRunFloor(createRun(floor));
      const tiers = drawn.foes.map((foe) => `${foe.tier}:${foe.label}`).sort();

      if (floor < LANDING_FLOOR) {
        // Victory Road: an ace on the stairs and two in the rooms
        expect(tiers).toEqual([`guard:${ACE_LABEL}`, `room:${ACE_LABEL}`, `room:${ACE_LABEL}`]);
        expect(drawn.stairs).not.toBeNull();
      } else if (floor < CHAMPION_FLOOR) {
        expect(tiers).toEqual([`guard:${MEMBER_LABEL}`]);
        expect(drawn.stairs).not.toBeNull();
      } else {
        expect(tiers).toEqual([`boss:${CHAMPION_LABEL}`]);
        expect(drawn.stairs).toBeNull();
      }
    }
  });

  it('holds only its member on each member floor and the Champion alone on top, on every seed', () => {
    for (let seed = 0; seed < 200; seed++) {
      for (let floor = LANDING_FLOOR; floor < TOWER_FLOORS; floor++) {
        const run = { ...createRun(floor), seedKey: `league-seed-${seed}` };
        const foes = drawRunFloor(run).foes;

        expect(foes).toHaveLength(1);
        expect(foes[0].label).toBe(floor < CHAMPION_FLOOR ? MEMBER_LABEL : CHAMPION_LABEL);
      }
    }
  });

  it('draws the same floor for the same run', () => {
    expect(drawRunFloor(createRun(5))).toEqual(drawRunFloor(createRun(5)));
  });

  it('seats each league in its own floor order, with its champion and badge case', () => {
    const leagues = listTowerLeagues();

    expect(leagues.sort()).toEqual(Object.keys(LEAGUE_HONORS).sort());
    for (const league of leagues) {
      const tower = getTowerLeague(league);
      const honors = tower.members.map((member) => ELITE_MEMBER_HONORS[member]);

      expect(honors).toEqual(LEAGUE_HONORS[league]);
      expect(tower.badges).toEqual(getEliteBadges(tower.members[0]));
      expect(tower.badges.length).toBeGreaterThanOrEqual(8);
      expect(getFloorMember(tower, LANDING_FLOOR - 1)).toBeNull();
      expect(getFloorMember(tower, CHAMPION_FLOOR)).toBeNull();
      for (let floor = LANDING_FLOOR; floor < CHAMPION_FLOOR; floor++) {
        expect(getFloorMember(tower, floor)).toBe(tower.members[floor - LANDING_FLOOR]);
      }
    }
  });

  it('fields each ladder floor out of its member and the top out of the champion', () => {
    for (const league of listTowerLeagues()) {
      const tower = getTowerLeague(league);

      for (let floor = LANDING_FLOOR; floor < CHAMPION_FLOOR; floor++) {
        const member = getFloorMember(tower, floor);

        expect(member).not.toBeNull();
        if (member == null) {
          continue;
        }

        const pool = new Set(getEliteMemberRoster(member));
        const own = createMemberParty(member, `seed:${floor}`);
        const trainer = createTrainerParty(member, `seed:${floor}:trainer`);

        // The member's six: five from their pool and their signature last
        expect(own).toHaveLength(EXPERT_PARTY_SIZE);
        expect(own.at(-1)?.[0]).toBe(ELITE_MEMBER_SIGNATURES[member]);
        for (const [species] of own.slice(0, -1)) {
          expect(pool.has(species)).toBe(true);
        }
        // Their trainers field four of the same pool
        expect(trainer).toHaveLength(TRAINER_PARTY_SIZE);
        for (const [species] of trainer) {
          expect(pool.has(species)).toBe(true);
        }
        expect(createMemberParty(member, `seed:${floor}`)).toEqual(own);
      }

      const champion = createChampionParty(tower.champion, 'seed:top');

      expect(champion.map(([species]) => species)).toEqual(CHAMPION_PARTIES[tower.champion]);
    }
  });

  it('pays the Gold table: aces, then each member, then the Champion at the top', () => {
    let low = 0;
    let high = 0;

    for (let floor = 0; floor < TOWER_FLOORS; floor++) {
      const run = createRun(floor);
      const drawn = drawRunFloor(run);

      for (const foe of drawn.foes) {
        const band = getDungeonPurse(DungeonKind.EliteFour, foe.tier, floor);

        expect(isPayingFoe(drawn, foe)).toBe(true);
        if (foe.label === MEMBER_LABEL) {
          expect(band).toEqual(ELITE_GOLD);
        } else if (foe.label === CHAMPION_LABEL) {
          expect(band).toEqual(CHAMPION_GOLD);
        } else {
          expect(band).toEqual(ACE_TRAINER_GOLD);
        }

        const purse = rollFightPurse(run, drawn, foe, 'player-a');

        expect(purse).toBeGreaterThanOrEqual(band?.[0] ?? 0);
        expect(purse).toBeLessThanOrEqual(band?.[1] ?? 0);
        if (floor >= LANDING_FLOOR) {
          low += band?.[0] ?? 0;
          high += band?.[1] ?? 0;
        }
      }
    }
    // Floors 4 to 8: four members alone, one Champion
    expect(low).toBe(4 * 50000 + 150000);
    expect(high).toBe(4 * 110000 + 300000);
  });
});

describe('the League gate', () => {
  const world = new World('overworld');

  it('stands on every town League lot, drawn as the League gate', () => {
    const lots = findTowerLots(world, 6);

    expect(lots.length).toBeGreaterThan(0);
    for (const { chunk, cell } of lots) {
      expect(chunk.getLandmarkCells().get(cell)).toBe(Landmark.EliteFour);
      expect(dungeonAt(chunk, cell)?.kind).toBe(DungeonKind.EliteFour);
      expect(getEntranceStyle(chunk, cell)).toBe(GateStyle.LeagueGate);
    }
    // The kind file registered the gate's look along with its entrance
    expect(hasGateStyle(GateStyle.LeagueGate)).toBe(true);
  });

  it('keeps one league per lot for good', () => {
    for (const { chunk, cell } of findTowerLots(world, 6)) {
      const league = findLotLeague(chunk.seed, chunk.biome, cell);

      expect(listTowerLeagues()).toContain(league);
      expect(findLotLeague(chunk.seed, chunk.biome, cell)).toBe(league);
    }
  });

  it('lays no Champion lot in any town', () => {
    for (let regionY = -6; regionY < 6; regionY++) {
      for (let regionX = -6; regionX < 6; regionX++) {
        const town = townOfRegion(world, regionX, regionY);

        for (const lot of town == null ? [] : getTownLots(world, town)) {
          expect(lot.landmark).not.toBe(Landmark.Champion);
        }
      }
    }
  });
});
