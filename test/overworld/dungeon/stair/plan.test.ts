import { beforeAll, describe, expect, it } from 'vitest';
import { GateStyle, hasGateStyle } from '../../../../src/canvas/gate/registry';
import { EMBLEM_PATHS } from '../../../../src/canvas/gate/emblems';
import { getFoeSheet } from '../../../../src/canvas/dungeon/look';
import registerGameData from '../../../../src/data/index';
import { MAX_LEVEL } from '../../../../src/data/constants/levels';
import Awards from '../../../../src/data/ids/awards';
import { Items } from '../../../../src/data/ids/items';
import { getDungeonPurse } from '../../../../src/data/overworld/dungeon';
import {
  STAIR_ACE_LABEL,
  StairRung,
  countStairParty,
  getStairLevels,
  getStairMilestone,
  getStairRung,
  holdsLegendMark,
  isStairHealFloor,
  isStairMilestone,
} from '../../../../src/data/overworld/dungeon-stair';
import { STAIR_MILESTONE_GOLD } from '../../../../src/data/overworld/dungeon-prizes';
import { drawSummitAce } from '../../../../src/data/overworld/dungeon-summit';
import { CHAMPION_TITLES, LEGENDS, LEGEND_HONORS } from '../../../../src/data/overworld/experts';
import { TRAINER_CHARSETS } from '../../../../src/data/overworld/trainers/classes';
import {
  DungeonKind,
  type DungeonRunRecord,
  asDungeonRunRecord,
  getDungeonKey,
  getDungeonWindow,
} from '../../../../src/model/dungeon-record';
import { Depth } from '../../../../src/overworld/depth';
import {
  GATE_ORDER,
  getEntranceStyle,
  listGateKinds,
} from '../../../../src/overworld/dungeon/entrances';
import { rollFightPurse } from '../../../../src/overworld/dungeon/fights';
import { drawRunFloor, getRunFloorKinds } from '../../../../src/overworld/dungeon/run-floor';
import World from '../../../../src/overworld/world';
import { findStairGates } from './gates';

beforeAll(() => {
  registerGameData();
});

function createRun(floor: number, cell = 37): DungeonRunRecord {
  return asDungeonRunRecord({
    id: 'run-1',
    ref: {
      kind: DungeonKind.EndlessStair,
      key: getDungeonKey(1, DungeonKind.EndlessStair, 0, 4, -2, cell),
      cell,
      windowAt: 0,
    },
    floor,
    status: 'active',
    party: ['a'],
  });
}

describe('the Endless Stair plan', () => {
  it('climbs one room a floor, an ace before the stairs, with no top', () => {
    expect(getRunFloorKinds()).toContain(DungeonKind.EndlessStair);
    for (const at of [0, 7, 47, 300]) {
      const floor = drawRunFloor(createRun(at));

      expect(floor.stairs).not.toBeNull();
      expect(floor.rooms).toHaveLength(1);
      expect(floor.stashes).toEqual([]);
      expect(floor.foes).toHaveLength(1);
      expect(floor.foes[0]).toMatchObject({ tier: 'guard', label: STAIR_ACE_LABEL });
    }
  });

  it('has no window: every run is keyed at 0', () => {
    expect(getDungeonWindow(DungeonKind.EndlessStair, Date.now())).toBe(0);
    expect(createRun(0).seedKey.endsWith(':0')).toBe(true);
  });

  it('raises each floor one step from under the party’s strongest', () => {
    expect(getStairLevels(50, 1)).toEqual([42, 45]);
    expect(getStairLevels(50, 6)).toEqual([47, 50]);
    expect(getStairLevels(50, 8)).toEqual([49, 52]);
    expect(getStairLevels(50, 48)).toEqual([89, 92]);
    // Held inside 1 and the level cap
    expect(getStairLevels(2, 1)).toEqual([1, 1]);
    expect(getStairLevels(90, 15)).toEqual([MAX_LEVEL - 4, MAX_LEVEL - 1]);
    // At the cap the whole band stands on it
    expect(getStairLevels(90, 60)).toEqual([MAX_LEVEL, MAX_LEVEL]);
    expect(getStairLevels(MAX_LEVEL, 6)).toEqual([MAX_LEVEL, MAX_LEVEL]);
    for (let floor = 1; floor < 40; floor++) {
      expect(getStairLevels(30, floor + 1)[1]).toBe(getStairLevels(30, floor)[1] + 1);
    }
  });

  it('steps a level 100 party up the outfit ladder every 8 floors past the cap', () => {
    expect(getStairRung(MAX_LEVEL, 1)).toBe(StairRung.Ace);
    expect(getStairRung(MAX_LEVEL, 6)).toBe(StairRung.Ace);
    expect(getStairRung(MAX_LEVEL, 13)).toBe(StairRung.Ace);
    expect(getStairRung(MAX_LEVEL, 14)).toBe(StairRung.Elite);
    expect(getStairRung(MAX_LEVEL, 21)).toBe(StairRung.Elite);
    expect(getStairRung(MAX_LEVEL, 22)).toBe(StairRung.Champion);
    expect(getStairRung(MAX_LEVEL, 29)).toBe(StairRung.Champion);
    expect(getStairRung(MAX_LEVEL, 30)).toBe(StairRung.Legend);
    expect(getStairRung(MAX_LEVEL, 200)).toBe(StairRung.Legend);
  });

  it('keeps a level 50 party on aces until its foes reach the cap', () => {
    // Floor 56 stands at level 100, so 8 past the cap is floor 64
    expect(getStairRung(50, 1)).toBe(StairRung.Ace);
    expect(getStairRung(50, 56)).toBe(StairRung.Ace);
    expect(getStairRung(50, 63)).toBe(StairRung.Ace);
    expect(getStairRung(50, 64)).toBe(StairRung.Elite);
    expect(getStairLevels(50, 55)[1]).toBe(MAX_LEVEL - 1);
    expect(getStairLevels(50, 56)).toEqual([MAX_LEVEL, MAX_LEVEL]);
  });

  it('fields as many as the party, one more every 16 floors, up to six', () => {
    expect(countStairParty(3, 1)).toBe(3);
    expect(countStairParty(3, 16)).toBe(3);
    expect(countStairParty(3, 17)).toBe(4);
    expect(countStairParty(3, 33)).toBe(5);
    expect(countStairParty(6, 1)).toBe(6);
    expect(countStairParty(5, 100)).toBe(6);
  });

  it('pays a Bottle Cap on floors 8 to 40 and a Golden Bottle Cap from 48, with 2,500 a floor', () => {
    for (const floor of [8, 16, 24, 32, 40]) {
      expect(getStairMilestone(floor)).toEqual({ item: Items.BottleCap, gold: 2500 * floor });
    }
    for (const floor of [48, 56, 160]) {
      expect(getStairMilestone(floor)).toEqual({ item: Items.GoldenBottleCap, gold: 2500 * floor });
    }
    expect(getStairMilestone(8)?.gold).toBe(20000);
    expect(STAIR_MILESTONE_GOLD).toBe(2500);
    for (const floor of [0, 1, 7, 9, 15, 47, 49]) {
      expect(getStairMilestone(floor)).toBeNull();
      expect(isStairMilestone(floor)).toBe(false);
    }
  });

  it('heals only after an 8th floor', () => {
    const healed: number[] = [];

    for (let floor = 1; floor <= 40; floor++) {
      if (isStairHealFloor(floor)) {
        healed.push(floor);
      }
    }
    expect(healed).toEqual([8, 16, 24, 32, 40]);
  });

  it('pays no gold for a fight, on any floor', () => {
    for (const tier of ['room', 'guard', 'boss', 'horde'] as const) {
      expect(getDungeonPurse(DungeonKind.EndlessStair, tier, 0)).toBeNull();
    }

    const run = createRun(7);
    const floor = drawRunFloor(run);

    expect(rollFightPurse(run, floor, floor.foes[0], 'player')).toBe(0);
  });

  it('keeps one ace a floor, in their own class’s coat', () => {
    for (const at of [0, 1, 2, 8]) {
      const run = createRun(at);
      const floor = drawRunFloor(run);
      const foe = floor.foes[0];
      const sheet = getFoeSheet(DungeonKind.EndlessStair, floor, foe);

      expect(TRAINER_CHARSETS[drawSummitAce(`${run.seedKey}:${foe.id}`)]).toContain(sheet);
      expect(getFoeSheet(DungeonKind.EndlessStair, drawRunFloor(run), foe)).toBe(sheet);
    }
  });

  it('opens only to a holder of any legend’s mark', () => {
    expect(holdsLegendMark(new Set())).toBe(false);
    expect(holdsLegendMark(new Set(Object.values(CHAMPION_TITLES)))).toBe(false);
    expect(holdsLegendMark(new Set([Awards.BoulderBadge]))).toBe(false);
    expect(LEGENDS.length).toBeGreaterThan(0);
    for (const legend of LEGENDS) {
      expect(holdsLegendMark(new Set([LEGEND_HONORS[legend]]))).toBe(true);
    }
  });
});

describe('the Endless Stair gate', () => {
  const world = new World('overworld');

  it('stands alone out in the country, drawn in its own style', () => {
    const gates = findStairGates(world, 3);

    expect(gates.length).toBeGreaterThan(0);
    for (const { chunk, cell, ref } of gates) {
      expect(ref.key).toBe(getDungeonKey(1, DungeonKind.EndlessStair, 0, chunk.x, chunk.y, cell));
      expect(getEntranceStyle(chunk, cell)).toBe(GateStyle.EndlessStair);
    }
    expect(hasGateStyle(GateStyle.EndlessStair)).toBe(true);
    expect(EMBLEM_PATHS.stair).toHaveLength(2);
  });

  it('places gates in the order kinds were added, the Stair last, and lists every kind that plans one', () => {
    const placed = listGateKinds();

    expect(new Set(GATE_ORDER).size).toBe(GATE_ORDER.length);
    expect(GATE_ORDER.indexOf(DungeonKind.EndlessStair)).toBe(2);
    for (const kind of placed) {
      expect(GATE_ORDER).toContain(kind);
    }
    // Placed in the list's own order
    const listed: DungeonKind[] = [];

    for (const kind of GATE_ORDER) {
      if (placed.includes(kind)) {
        listed.push(kind);
      }
    }
    expect(placed).toEqual(listed);
    expect(placed).toEqual(
      expect.arrayContaining([
        DungeonKind.Summit,
        DungeonKind.CompanionTrail,
        DungeonKind.EndlessStair,
      ]),
    );
  });

  it('is about as rare as a Battle Frontier facility, and never underground', () => {
    const cave = world.at(Depth.Cave);
    let gates = 0;
    let underground = 0;

    for (let chunkY = -15; chunkY < 15; chunkY++) {
      for (let chunkX = -15; chunkX < 15; chunkX++) {
        const chunk = world.getChunk(chunkX, chunkY);
        const below = cave.getChunk(chunkX, chunkY);

        for (const cell of chunk.getLandmarkCells().keys()) {
          if (getEntranceStyle(chunk, cell) === GateStyle.EndlessStair) {
            gates += 1;
          }
        }
        for (const cell of below.getLandmarkCells().keys()) {
          if (getEntranceStyle(below, cell) === GateStyle.EndlessStair) {
            underground += 1;
          }
        }
      }
    }
    // 900 chunks at one in forty is about 22, less where no cell is free
    expect(gates).toBeGreaterThan(5);
    expect(gates).toBeLessThan(45);
    expect(underground).toBe(0);
  });
});
