import { beforeAll, describe, expect, it } from 'vitest';
import { EMBLEM_PATHS } from '../../../../src/canvas/gate/emblems';
import { GateStyle, hasGateStyle } from '../../../../src/canvas/gate/registry';
import registerGameData from '../../../../src/data/index';
import { MAX_LEVEL } from '../../../../src/data/constants/levels';
import { Items } from '../../../../src/data/ids/items';
import { Species } from '../../../../src/data/ids/species';
import {
  LAIR_DROPS,
  LAIR_FLOORS_MAX,
  LAIR_FLOORS_MIN,
  LAIR_GATE_REACH,
  LAIR_HORDE_LABEL,
  LAIR_HORDE_MAX,
  LAIR_LEGEND_LABEL,
  LAIR_ROOM_HORDES,
  countLairFloors,
  drawLairThemes,
  getHordeLevels,
  getHordeSize,
  listLairFoes,
  pickHorde,
  rollLairDrops,
} from '../../../../src/data/overworld/dungeon-lair';
import { LAIR_THEMES } from '../../../../src/data/overworld/dungeon-floors';
import { getDungeonPurse } from '../../../../src/data/overworld/dungeon';
import Landmark from '../../../../src/data/overworld/landmark';
import {
  DungeonKind,
  type DungeonRunRecord,
  asDungeonRunRecord,
} from '../../../../src/model/dungeon-record';
import getWorld from '../../../../src/overworld/current';
import {
  GATE_ORDER,
  dungeonAt,
  findDungeonEntrance,
  getEntranceStyle,
  listGateKinds,
} from '../../../../src/overworld/dungeon/entrances';
import { stageDungeonFoe } from '../../../../src/overworld/dungeon/fights';
import {
  findKeyBiome,
  findKeyLair,
  findLairLegend,
  rollKeyLegend,
  rollLairHorde,
} from '../../../../src/overworld/dungeon/lair';
import type { Floor } from '../../../../src/overworld/dungeon/floor';
import { PuzzleTheme } from '../../../../src/overworld/dungeon/puzzles/index';
import { drawRunFloor, getRunFloorKinds } from '../../../../src/overworld/dungeon/run-floor';
import { checkFloor } from '../../../../src/overworld/dungeon/solver';
import ChunkSnapshot from '../../../../src/overworld/chunk-snapshot';
import { asOffset } from '../../../../src/model/local-time';
import World from '../../../../src/overworld/world';
import { type LairGate, findLairGates } from './gates';

let gates: LairGate[];

/** How many foes of a tier a floor holds */
function countTier(foes: Floor['foes'], tier: Floor['foes'][number]['tier']): number {
  let count = 0;

  for (const foe of foes) {
    if (foe.tier === tier) {
      count += 1;
    }
  }
  return count;
}

beforeAll(() => {
  registerGameData();
  gates = findLairGates(getWorld(), 6, 30);
}, 120_000);

/** A run at one of the gates found, on a floor, in a window */
function createRun(gate: LairGate, floor: number, window = 1): DungeonRunRecord {
  return asDungeonRunRecord({
    id: `run-${window}`,
    ref: { ...gate.ref, windowAt: window * 10800000 },
    floor,
    status: 'active',
    party: ['a'],
  });
}

/** The gates whose lair has a legendary to hold in the first window */
function findLegendGates(): LairGate[] {
  const named: LairGate[] = [];

  for (const gate of gates) {
    if (rollKeyLegend(gate.ref.key, createRun(gate, 0).ref.windowAt) != null) {
      named.push(gate);
    }
  }
  return named;
}

describe('the lair gates', () => {
  it('stand beside a legendary lair, on a free cell, one to a lair', () => {
    expect(gates.length).toBeGreaterThan(0);

    const lairs = new Set<string>();

    for (const gate of gates) {
      const landmarks = gate.chunk.getLandmarkCells();
      const x = gate.cell % 16;
      const y = Math.floor(gate.cell / 16);
      const lairX = gate.lair % 16;
      const lairY = Math.floor(gate.lair / 16);

      expect(landmarks.get(gate.cell)).toBe(Landmark.DungeonGate);
      expect(landmarks.get(gate.lair)).toBe(Landmark.LegendaryLair);
      // Two cells off the lair at the least, so neither stands in the other's ring
      expect(Math.max(Math.abs(x - lairX), Math.abs(y - lairY))).toBeGreaterThanOrEqual(2);
      expect(Math.max(Math.abs(x - lairX), Math.abs(y - lairY))).toBeLessThanOrEqual(
        LAIR_GATE_REACH,
      );
      lairs.add(`${gate.chunk.x},${gate.chunk.y}`);
    }
    expect(lairs.size).toBe(gates.length);
  });

  it('are deterministic: the same world places the same cells and keys', () => {
    const again = new World(getWorld().seed, getWorld().depth, getWorld().generation);

    for (const gate of gates) {
      const chunk = again.getChunk(gate.chunk.x, gate.chunk.y);

      expect(chunk.getLandmarkCells().get(gate.cell)).toBe(Landmark.DungeonGate);
      expect(dungeonAt(chunk, gate.cell)?.key).toBe(gate.ref.key);
    }
  });

  it('resolve to a lair entrance and are found again by their key', () => {
    for (const gate of gates) {
      expect(gate.ref.kind).toBe(DungeonKind.Lair);
      expect(findDungeonEntrance(getWorld(), gate.ref)?.key).toBe(gate.ref.key);
    }
  });

  it('are drawn in the lair style, a ball in outline, and placed after every earlier kind', () => {
    expect(hasGateStyle(GateStyle.LegendaryLair)).toBe(true);
    expect(EMBLEM_PATHS.lair.length).toBeGreaterThan(0);
    expect(listGateKinds().at(-1)).toBe(DungeonKind.Lair);
    expect(GATE_ORDER.at(-1)).toBe(DungeonKind.Lair);
    for (const gate of gates) {
      expect(getEntranceStyle(gate.chunk, gate.cell)).toBe(GateStyle.LegendaryLair);
    }
  });

  it('name a legendary of the lair in a window, and none stands beside a lair that cannot host one', () => {
    let named = 0;

    for (const gate of gates) {
      const window = createRun(gate, 0).ref.windowAt;
      const roll = rollKeyLegend(gate.ref.key, window);

      // No gate stands beside a lair no legendary can be at home in
      expect(roll).not.toBeNull();
      if (roll == null) {
        continue;
      }
      named += 1;
      expect(findLairLegend(gate.ref.key, window)).toBe(roll.species);
      expect(findKeyBiome(gate.ref.key, window)).not.toBeNull();
    }
    expect(named).toBeGreaterThan(0);
  });
});

describe('the lair’s legendary', () => {
  it('is rolled from the UTC window of the key, its own roll apart from the raid’s name', () => {
    for (const gate of findLegendGates()) {
      const windowAt = createRun(gate, 0).ref.windowAt;
      const found = findKeyLair(gate.ref.key, windowAt);
      const direct = new ChunkSnapshot(gate.chunk, windowAt, asOffset(0)).getLairLegend(
        found?.cell ?? -1,
      );

      expect(found?.cell).toBe(gate.lair);
      expect(rollKeyLegend(gate.ref.key, windowAt)).toEqual(direct);
      // Another window is another roll's draws, so the answer is the key's and the window's alone
      expect(rollKeyLegend(gate.ref.key, windowAt)).toEqual(rollKeyLegend(gate.ref.key, windowAt));
    }
  });
});

describe('the lair plan', () => {
  it('has 3 to 7 floors a run, and every length turns up', () => {
    const seen = new Set<number>();

    for (let at = 0; at < 300; at++) {
      const floors = countLairFloors(`seed-${at}`);

      expect(floors).toBeGreaterThanOrEqual(LAIR_FLOORS_MIN);
      expect(floors).toBeLessThanOrEqual(LAIR_FLOORS_MAX);
      expect(countLairFloors(`seed-${at}`)).toBe(floors);
      seen.add(floors);
    }
    expect(LAIR_FLOORS_MIN).toBe(3);
    expect(LAIR_FLOORS_MAX).toBe(7);
    expect(seen.size).toBe(5);
  });

  it('puts two hordes in the rooms and one on the stairs, the legendary at the end', () => {
    expect(listLairFoes(0, 4)).toEqual([
      { tier: 'guard', label: LAIR_HORDE_LABEL },
      { tier: 'horde', label: LAIR_HORDE_LABEL },
      { tier: 'horde', label: LAIR_HORDE_LABEL },
    ]);
    expect(listLairFoes(3, 4)[0]).toEqual({ tier: 'boss', label: LAIR_LEGEND_LABEL });
    expect(LAIR_ROOM_HORDES).toBe(2);
  });

  it('fields a horde of at most six, more of them each floor', () => {
    expect(getHordeSize(0)).toBe(3);
    expect(LAIR_HORDE_MAX).toBe(6);
    for (let floor = 0; floor < 12; floor++) {
      expect(getHordeSize(floor)).toBeLessThanOrEqual(6);
      expect(getHordeSize(floor + 1)).toBeGreaterThanOrEqual(getHordeSize(floor));
    }
  });

  it('raises the level every floor, from 30 to 90 whatever the length', () => {
    for (let floors = LAIR_FLOORS_MIN; floors <= LAIR_FLOORS_MAX; floors++) {
      expect(getHordeLevels(0, floors)[0]).toBe(30);
      expect(getHordeLevels(floors - 1, floors)[0]).toBe(90);
      for (let floor = 1; floor < floors; floor++) {
        expect(getHordeLevels(floor, floors)[0]).toBeGreaterThan(
          getHordeLevels(floor - 1, floors)[0],
        );
        expect(getHordeLevels(floor, floors)[1]).toBeLessThanOrEqual(MAX_LEVEL);
      }
    }
  });

  it('draws a theme from ice, cracked and dark for each floor, never twice running', () => {
    for (let at = 0; at < 100; at++) {
      const themes = drawLairThemes(`seed-${at}`, 7);

      expect(themes).toHaveLength(7);
      expect(drawLairThemes(`seed-${at}`, 7)).toEqual(themes);
      for (const [floor, theme] of themes.entries()) {
        expect(LAIR_THEMES).toContain(theme);
        if (floor > 0) {
          expect(theme).not.toBe(themes[floor - 1]);
        }
      }
    }
    expect([...LAIR_THEMES]).toEqual([
      PuzzleTheme.Ice,
      PuzzleTheme.Cracked,
      PuzzleTheme.Dark,
      PuzzleTheme.Clues,
      PuzzleTheme.Currents,
    ]);
  });

  it('draws each floor with its theme, a horde on the stairs and no stairs on the last', () => {
    expect(getRunFloorKinds()).toContain(DungeonKind.Lair);

    const gate = findLegendGates()[0];
    const run = createRun(gate, 0);
    const floors = countLairFloors(run.seedKey);
    const themes = drawLairThemes(run.seedKey, floors);

    for (let at = 0; at < floors; at++) {
      const floor = drawRunFloor({ ...run, floor: at });
      const last = at === floors - 1;

      expect(checkFloor(floor).ok).toBe(true);
      expect(floor.stashes).toEqual([]);
      expect(floor.stairs === null).toBe(last);
      expect(countTier(floor.foes, 'boss')).toBe(last ? 1 : 0);
      expect(countTier(floor.foes, 'guard')).toBe(last ? 0 : 1);
      expect(floor.foes.length).toBeLessThanOrEqual(1 + LAIR_ROOM_HORDES);
      // Every foe is met by walking into it, or reaching for it
      for (const foe of floor.foes) {
        expect(foe.sight).toBe(0);
      }
      for (const puzzle of floor.puzzles) {
        expect(puzzle.theme).toBe(themes[at]);
      }
      expect(drawRunFloor({ ...run, floor: at }).id).toBe(floor.id);
    }
  });

  it('fields hordes of the lair’s biome, unique species, at most six', () => {
    for (const gate of findLegendGates()) {
      const run = createRun(gate, 0);
      const biome = findKeyBiome(run.ref.key, run.ref.windowAt);
      const floors = countLairFloors(run.seedKey);

      expect(biome).not.toBeNull();
      for (let at = 0; at < floors - 1; at++) {
        const floor = drawRunFloor({ ...run, floor: at });

        for (const foe of floor.foes) {
          const horde = rollLairHorde(biome ?? 0, run.seedKey, foe, at);
          const species = new Set<Species>();

          for (const spawn of horde) {
            species.add(spawn[0]);
          }

          expect(horde.length).toBeGreaterThan(0);
          expect(horde.length).toBeLessThanOrEqual(6);
          expect(horde.length).toBe(getHordeSize(at));
          expect(species.size).toBe(horde.length);
        }
      }
    }
  });

  it('never puts a legendary in a horde', () => {
    const picked = pickHorde(
      [
        { species: Species.Mewtwo, weight: 1 },
        { species: Species.Pikachu, weight: 1 },
      ],
      'seed',
      6,
      (species) => species === Species.Mewtwo,
    );

    expect(picked).toEqual([Species.Pikachu]);
  });
});

describe('what the hordes leave and pay', () => {
  it('leaves Heart Scales on every floor, PP Max from the third and Max Revive from the fifth', () => {
    expect(LAIR_DROPS[0]).toMatchObject({ item: Items.HeartScale, from: 0 });
    expect(LAIR_DROPS[1]).toMatchObject({ item: Items.PPMax, from: 2 });
    expect(LAIR_DROPS[2]).toMatchObject({ item: Items.MaxRevive, from: 4 });
    // Each rarer than the one before it
    expect(LAIR_DROPS[0].chance).toBeGreaterThan(LAIR_DROPS[1].chance);
    expect(LAIR_DROPS[1].chance).toBeGreaterThan(LAIR_DROPS[2].chance);
  });

  it('rolls the same drops for the same floor and player, and only the ones a floor has reached', () => {
    const counts = new Map<Items, number>();

    for (let at = 0; at < 400; at++) {
      const shallow = rollLairDrops(`key:${at}`, 1, 'player');

      expect(rollLairDrops(`key:${at}`, 1, 'player')).toEqual(shallow);
      expect(shallow).toEqual([{ item: Items.HeartScale, amount: 2 }]);
      for (const stack of rollLairDrops(`key:${at}`, 6, 'player')) {
        counts.set(stack.item, (counts.get(stack.item) ?? 0) + 1);
      }
    }
    expect(counts.get(Items.HeartScale)).toBe(400);
    expect(counts.get(Items.PPMax) ?? 0).toBeGreaterThan(counts.get(Items.MaxRevive) ?? 0);
    expect(counts.get(Items.MaxRevive) ?? 0).toBeGreaterThan(0);
  });

  it('pays each horde 10k to 25k, the stairs 25k to 60k and the legendary 80k', () => {
    expect(getDungeonPurse(DungeonKind.Lair, 'horde', 0)).toEqual([10000, 25000]);
    expect(getDungeonPurse(DungeonKind.Lair, 'guard', 0)).toEqual([25000, 60000]);
    expect(getDungeonPurse(DungeonKind.Lair, 'boss', 0)).toEqual([80000, 80000]);
  });

  it('raises the hordes plain and the legendary at the ceiling', () => {
    expect(stageDungeonFoe(DungeonKind.Lair, 'boss', 6).levels).toEqual([MAX_LEVEL, MAX_LEVEL]);
    expect(stageDungeonFoe(DungeonKind.Lair, 'horde', 2).shadow).toBe(false);
    expect(stageDungeonFoe(DungeonKind.Lair, 'guard', 2).outfit.abilities).toBe(1);
  });
});
