import { beforeAll, describe, expect, it } from 'vitest';
import { GateStyle, hasGateStyle } from '../../../../src/canvas/gate/registry';
import { getFoeSheet, readFloorSeedKey } from '../../../../src/canvas/dungeon/look';
import registerGameData from '../../../../src/data/index';
import { getDungeonPurse } from '../../../../src/data/overworld/dungeon';
import {
  LEGEND_FLOOR,
  LEGEND_LABEL,
  SUMMIT_ACE_LABEL,
  SUMMIT_FLOORS,
  createLegendParty,
  drawSummitAce,
  drawSummitThemes,
  holdsChampionTitle,
  rollSummitLegend,
} from '../../../../src/data/overworld/dungeon-summit';
import Awards from '../../../../src/data/ids/awards';
import {
  CHAMPION_TITLES,
  LEGENDS,
  LEGEND_CHARSETS,
  LEGEND_HONORS,
  LEGEND_PARTIES,
} from '../../../../src/data/overworld/experts';
import {
  DungeonKind,
  type DungeonRunRecord,
  asDungeonRunRecord,
  getDungeonKey,
  getSeedKey,
} from '../../../../src/model/dungeon-record';
import { Depth } from '../../../../src/overworld/depth';
import { getEntranceStyle } from '../../../../src/overworld/dungeon/entrances';
import {
  isPayingFoe,
  rollFightPurse,
  stageDungeonFoe,
} from '../../../../src/overworld/dungeon/fights';
import {
  PuzzleTheme,
  getPuzzleThemes,
  hasPuzzle,
} from '../../../../src/overworld/dungeon/puzzles/index';
import { drawRunFloor, getRunFloorKinds } from '../../../../src/overworld/dungeon/run-floor';
import { checkFloor, hasPairedWalls } from '../../../../src/overworld/dungeon/solver';
import { ACE_TRAINER_GOLD, LEGEND_GOLD } from '../../../../src/overworld/stop/gold';
import { LEGEND_PARTY_LEVELS } from '../../../../src/overworld/stop/levels';
import World from '../../../../src/overworld/world';
import { TRAINER_CHARSETS } from '../../../../src/data/overworld/trainers/classes';
import { findSummitGates } from './gates';

beforeAll(() => {
  registerGameData();
});

const WINDOW = 10800000;

function createRun(floor: number, window = 1, cell = 37): DungeonRunRecord {
  return asDungeonRunRecord({
    id: `run-${window}`,
    ref: {
      kind: DungeonKind.Summit,
      key: getDungeonKey(1, DungeonKind.Summit, 0, 4, -2, cell),
      cell,
      windowAt: window * WINDOW,
    },
    floor,
    status: 'active',
    party: ['a'],
  });
}

describe('the Summit plan', () => {
  it('has five floors: four puzzle floors of aces, then the legend alone', () => {
    expect(getRunFloorKinds()).toContain(DungeonKind.Summit);
    expect(SUMMIT_FLOORS).toBe(5);
    expect(LEGEND_FLOOR).toBe(4);

    const themes = drawSummitThemes(createRun(0).seedKey, getPuzzleThemes());

    for (let floor = 0; floor < SUMMIT_FLOORS; floor++) {
      const drawn = drawRunFloor(createRun(floor));
      const tiers = drawn.foes.map((foe) => `${foe.tier}:${foe.label}`).sort();

      expect(checkFloor(drawn).ok).toBe(true);
      expect(hasPairedWalls(drawn.tiles, drawn.width, drawn.height)).toBe(true);
      expect(drawn.stashes).toEqual([]);
      if (floor < LEGEND_FLOOR) {
        expect(tiers).toEqual([
          `guard:${SUMMIT_ACE_LABEL}`,
          `room:${SUMMIT_ACE_LABEL}`,
          `room:${SUMMIT_ACE_LABEL}`,
        ]);
        expect(drawn.stairs).not.toBeNull();
        // Every puzzle room on the floor is of the floor's own theme
        for (const puzzle of drawn.puzzles) {
          expect(puzzle.theme).toBe(themes[floor]);
        }
      } else {
        expect(tiers).toEqual([`boss:${LEGEND_LABEL}`]);
        expect(drawn.stairs).toBeNull();
        expect(drawn.puzzles).toEqual([]);
      }
    }
  });

  it('draws from the puzzle registry’s own list', () => {
    const listed = getPuzzleThemes();

    // Plain and Victory Road's three today, each one registered, lowest first
    expect(listed).toContain(PuzzleTheme.Plain);
    for (const theme of [PuzzleTheme.Boulders, PuzzleTheme.Ledges, PuzzleTheme.Gates]) {
      expect(listed).toContain(theme);
    }
    for (const theme of listed) {
      expect(hasPuzzle(theme)).toBe(true);
    }
    expect([...listed].sort((one, two) => one - two)).toEqual(listed);
  });

  it('never draws a theme twice in a run, over 200 seeds', () => {
    const registered: PuzzleTheme[] = [];

    for (const theme of getPuzzleThemes()) {
      if (theme !== PuzzleTheme.Plain) {
        registered.push(theme);
      }
    }

    const every = [
      PuzzleTheme.Ice,
      PuzzleTheme.Boulders,
      PuzzleTheme.Gates,
      PuzzleTheme.Pads,
      PuzzleTheme.Conveyors,
      PuzzleTheme.Barriers,
      PuzzleTheme.Cracked,
      PuzzleTheme.Dark,
      PuzzleTheme.Ledges,
    ];
    const seen = new Set<PuzzleTheme>();

    // Today the registry holds Victory Road's three
    expect(registered.length).toBeGreaterThanOrEqual(3);
    for (let seed = 0; seed < 200; seed++) {
      const themes = drawSummitThemes(createRun(0, seed).seedKey, getPuzzleThemes());
      const drawn: PuzzleTheme[] = [];

      for (const theme of themes) {
        if (theme !== PuzzleTheme.Plain) {
          drawn.push(theme);
        }
      }

      expect(themes).toHaveLength(LEGEND_FLOOR);
      expect(new Set(drawn).size).toBe(drawn.length);
      expect(drawn.length).toBe(Math.min(registered.length, LEGEND_FLOOR));
      for (const theme of drawn) {
        expect(registered).toContain(theme);
        seen.add(theme);
      }
      // With every theme registered, the four floors still take four different ones
      const full = drawSummitThemes(createRun(0, seed).seedKey, [PuzzleTheme.Plain, ...every]);

      expect(new Set(full).size).toBe(LEGEND_FLOOR);
      expect(full).not.toContain(PuzzleTheme.Plain);
    }
    // Every registered theme turns up somewhere over the seeds
    expect(new Set(seen)).toEqual(new Set(registered));
  });

  it('seats one legend per Summit and window, the same on every ask', () => {
    const run = createRun(LEGEND_FLOOR, 7);
    const legend = rollSummitLegend(run.seedKey);

    expect(LEGENDS).toContain(legend);
    // The gate's own ref in the same window reads the same seat
    expect(rollSummitLegend(getSeedKey(run.ref))).toBe(legend);
    for (let ask = 0; ask < 5; ask++) {
      expect(rollSummitLegend(createRun(ask % SUMMIT_FLOORS, 7).seedKey)).toBe(legend);
    }

    // The seat changes hands over the windows
    const seated = new Set<number>();

    for (let window = 0; window < 60; window++) {
      seated.add(rollSummitLegend(createRun(0, window).seedKey));
    }
    expect(seated.size).toBeGreaterThan(1);
  });

  it('fields the legend’s own six on floor 5, standing in their own sheet', () => {
    const run = createRun(LEGEND_FLOOR, 3);
    const drawn = drawRunFloor(run);
    const [boss] = drawn.foes;
    const legend = rollSummitLegend(run.seedKey);

    expect(readFloorSeedKey(drawn.id)).toBe(run.seedKey);

    // Each ace on the way up stands in a sheet of the Ace class their seed draws
    const below = createRun(0, 3);

    for (const ace of drawRunFloor(below).foes) {
      const seed = `${below.seedKey}:${ace.id}`;

      expect(TRAINER_CHARSETS[drawSummitAce(seed)]).toContain(
        getFoeSheet(DungeonKind.Summit, drawRunFloor(below), ace),
      );
    }
    expect(getFoeSheet(DungeonKind.Summit, drawn, boss)).toBe(LEGEND_CHARSETS[legend][0]);
    for (const one of LEGENDS) {
      const party = createLegendParty(one, `${run.seedKey}:${boss.id}`);

      expect(party.map(([species]) => species)).toEqual(LEGEND_PARTIES[one]);
      expect(party).toHaveLength(6);
      expect(LEGEND_HONORS[one]).toBeDefined();
    }
    // The legend is raised at the ceiling, and so are the aces on the way up
    expect(stageDungeonFoe(DungeonKind.Summit, 'boss', LEGEND_FLOOR).levels).toEqual(
      LEGEND_PARTY_LEVELS,
    );
    expect(stageDungeonFoe(DungeonKind.Summit, 'room', 0).levels).toEqual(LEGEND_PARTY_LEVELS);
    expect(stageDungeonFoe(DungeonKind.Summit, 'guard', 0).levels).toEqual(LEGEND_PARTY_LEVELS);
  });

  it('pays the Gold table: aces on the way up, the legend purse at the top', () => {
    let low = 0;
    let high = 0;

    for (let floor = 0; floor < SUMMIT_FLOORS; floor++) {
      const run = createRun(floor);
      const drawn = drawRunFloor(run);

      for (const foe of drawn.foes) {
        const band = getDungeonPurse(DungeonKind.Summit, foe.tier, floor);

        expect(isPayingFoe(drawn, foe)).toBe(true);
        expect(band).toEqual(foe.label === LEGEND_LABEL ? LEGEND_GOLD : ACE_TRAINER_GOLD);

        const purse = rollFightPurse(run, drawn, foe, 'player-a');

        expect(purse).toBeGreaterThanOrEqual(band?.[0] ?? 0);
        expect(purse).toBeLessThanOrEqual(band?.[1] ?? 0);
        low += band?.[0] ?? 0;
        high += band?.[1] ?? 0;
      }
    }
    // Twelve aces and the legend (about 820k, dungeons.md "Gold")
    expect(low).toBe(12 * 25000 + 250000);
    expect(high).toBe(12 * 60000 + 500000);
  });

  it('opens only to a holder of any region’s Champion title', () => {
    expect(holdsChampionTitle(new Set())).toBe(false);
    expect(holdsChampionTitle(new Set([Awards.RedDefeated]))).toBe(false);
    for (const title of Object.values(CHAMPION_TITLES)) {
      expect(holdsChampionTitle(new Set([title]))).toBe(true);
    }
  });
});

describe('the Summit gate', () => {
  const world = new World('overworld');

  it('stands out in the country, drawn in its own style', () => {
    const gates = findSummitGates(world, 3);

    expect(gates.length).toBeGreaterThan(0);
    for (const { chunk, cell, ref } of gates) {
      expect(ref.key).toBe(getDungeonKey(1, DungeonKind.Summit, 0, chunk.x, chunk.y, cell));
      expect(getEntranceStyle(chunk, cell)).toBe(GateStyle.Summit);
    }
    expect(hasGateStyle(GateStyle.Summit)).toBe(true);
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
          if (getEntranceStyle(chunk, cell) === GateStyle.Summit) {
            gates += 1;
          }
        }
        for (const cell of below.getLandmarkCells().keys()) {
          if (getEntranceStyle(below, cell) === GateStyle.Summit) {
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
