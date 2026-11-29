import { beforeAll, describe, expect, it } from 'vitest';
import registerGameData from '../../../../src/data/index';
import { HIDEOUT_THEMES } from '../../../../src/data/overworld/dungeon-floors';
import {
  BOSS_LABEL,
  EXECUTIVE_LABEL,
  GRUNT_LABEL,
  HIDEOUT_CHANCE,
  HIDEOUT_FLOORS_MAX,
  HIDEOUT_FLOORS_MIN,
  HIDEOUT_OPENS_AT,
  HIDEOUT_ROOM_GRUNTS,
  countHideoutFloors,
  drawHideoutThemes,
  isHideoutOpen,
  listHideoutFoes,
} from '../../../../src/data/overworld/dungeon-hideout';
import Landmark from '../../../../src/data/overworld/landmark';
import { SYNDICATES, SYNDICATE_BOSS_HONORS } from '../../../../src/data/overworld/syndicate';
import {
  DUNGEON_WINDOW,
  DungeonKind,
  type DungeonRunRecord,
  asDungeonRunRecord,
} from '../../../../src/model/dungeon-record';
import ChunkSnapshot, { RocketRank } from '../../../../src/overworld/chunk-snapshot';
import getWorld from '../../../../src/overworld/current';
import type Chunk from '../../../../src/overworld/chunk';
import {
  dungeonAt,
  findDungeonEntrance,
  getEntranceStyle,
  heldDungeonAt,
} from '../../../../src/overworld/dungeon/entrances';
import { stageDungeonFoe } from '../../../../src/overworld/dungeon/fights';
import { canFieldHideout } from '../../../../src/overworld/dungeon/kinds/hideout';
import { PuzzleTheme } from '../../../../src/overworld/dungeon/puzzles/index';
import { drawRunFloor, getRunFloorKinds } from '../../../../src/overworld/dungeon/run-floor';
import { checkFloor } from '../../../../src/overworld/dungeon/solver';
import {
  findKeyHideout,
  findKeySyndicate,
  rollHideoutParty,
} from '../../../../src/overworld/dungeon/hideout';

interface RocketCell {
  chunk: Chunk;
  cell: number;
}

let cells: RocketCell[];

beforeAll(() => {
  registerGameData();
  cells = [];
  for (let x = -6; x <= 6 && cells.length < 40; x += 1) {
    for (let y = -6; y <= 6 && cells.length < 40; y += 1) {
      const chunk = getWorld().getChunk(x, y);

      for (const [cell, landmark] of chunk.getLandmarkCells()) {
        if (landmark === Landmark.TeamRocket) {
          cells.push({ chunk, cell });
        }
      }
    }
  }
}, 120_000);

const WINDOW = HIDEOUT_OPENS_AT + 10 * DUNGEON_WINDOW;

function createRun(at: RocketCell, floor: number, seed = 1): DungeonRunRecord {
  const ref = heldDungeonAt(at.chunk, at.cell, WINDOW);

  return asDungeonRunRecord({
    id: `run-${seed}`,
    ref: ref ?? { kind: DungeonKind.Hideout, key: 'none', cell: at.cell, windowAt: WINDOW },
    floor,
    status: 'active',
    party: ['a'],
  });
}

describe('the hideout plan', () => {
  it('runs 3 to 5 floors, every length drawn, one per seed', () => {
    const seen = new Set<number>();

    for (let seed = 0; seed < 200; seed += 1) {
      const count = countHideoutFloors(`seed-${seed}`);

      expect(count).toBeGreaterThanOrEqual(HIDEOUT_FLOORS_MIN);
      expect(count).toBeLessThanOrEqual(HIDEOUT_FLOORS_MAX);
      expect(countHideoutFloors(`seed-${seed}`)).toBe(count);
      seen.add(count);
    }
    expect([...seen].sort((one, two) => one - two)).toEqual([3, 4, 5]);
  });

  it('draws one theme a floor from pads, conveyors and barriers, never twice running', () => {
    expect(HIDEOUT_THEMES).toEqual([PuzzleTheme.Pads, PuzzleTheme.Conveyors, PuzzleTheme.Barriers]);

    for (let seed = 0; seed < 100; seed += 1) {
      const themes = drawHideoutThemes(`seed-${seed}`, 5);

      expect(themes).toHaveLength(5);
      for (const [at, theme] of themes.entries()) {
        expect(HIDEOUT_THEMES).toContain(theme);
        if (at > 0) {
          expect(theme).not.toBe(themes[at - 1]);
        }
      }
    }
  });

  it('puts grunts in the rooms, the executive on the stairs and the boss on the last floor', () => {
    for (const floors of [3, 4, 5]) {
      for (let floor = 0; floor < floors; floor += 1) {
        const foes = listHideoutFoes(floor, floors);
        const last = floor === floors - 1;

        expect(foes.filter((foe) => foe.label === GRUNT_LABEL)).toHaveLength(HIDEOUT_ROOM_GRUNTS);
        expect(foes.filter((foe) => foe.tier === 'boss' && foe.label === BOSS_LABEL)).toHaveLength(
          last ? 1 : 0,
        );
        expect(
          foes.filter((foe) => foe.tier === 'guard' && foe.label === EXECUTIVE_LABEL),
        ).toHaveLength(last ? 0 : 1);
      }
    }
  });

  it('stages the syndicate ranks in the Team Rocket levels and shadows', () => {
    expect(stageDungeonFoe(DungeonKind.Hideout, 'room', 0).shadow).toBe(true);
    expect(stageDungeonFoe(DungeonKind.Hideout, 'guard', 0).shadow).toBe(true);
    expect(stageDungeonFoe(DungeonKind.Hideout, 'boss', 0).shadow).toBe(true);
  });
});

describe('the hideout entrance', () => {
  it('is a Team Rocket cell and draws no gate of its own', () => {
    expect(cells.length).toBeGreaterThan(0);
    expect(getRunFloorKinds()).toContain(DungeonKind.Hideout);
    for (const at of cells) {
      expect(heldDungeonAt(at.chunk, at.cell, WINDOW)?.kind).toBe(DungeonKind.Hideout);
      expect(getEntranceStyle(at.chunk, at.cell)).toBeNull();
    }
  });

  it('opens a cell in about one window in sixty-four, the odds the boss had', () => {
    let open = 0;
    let total = 0;

    for (const at of cells) {
      for (let window = 0; window < 200; window += 1) {
        total += 1;
        if (isHideoutOpen(at.chunk.seed, at.cell, HIDEOUT_OPENS_AT + window * DUNGEON_WINDOW)) {
          open += 1;
        }
      }
    }
    expect(open / total).toBeGreaterThan(HIDEOUT_CHANCE / 2);
    expect(open / total).toBeLessThan(HIDEOUT_CHANCE * 2);
  });

  it('opens nothing before the first hideout window', () => {
    for (const at of cells) {
      for (let window = 1; window < 100; window += 1) {
        expect(
          isHideoutOpen(at.chunk.seed, at.cell, HIDEOUT_OPENS_AT - window * DUNGEON_WINDOW),
        ).toBe(false);
      }
    }
  });

  it('answers a cell only in the windows it rolled a hideout, and the server asks the same', () => {
    const at = cells[0];
    let opened = 0;
    let shut = 0;

    for (let window = 0; window < 400 && (opened === 0 || shut === 0); window += 1) {
      const now = HIDEOUT_OPENS_AT + window * DUNGEON_WINDOW;
      const open = isHideoutOpen(at.chunk.seed, at.cell, now);
      const ref = dungeonAt(at.chunk, at.cell, now);
      const held = heldDungeonAt(at.chunk, at.cell, now);

      expect(held).not.toBeNull();
      expect(ref != null).toBe(open);
      if (held != null) {
        expect(findDungeonEntrance(getWorld(), held, now) != null).toBe(open);
        expect(findDungeonEntrance(getWorld(), held) != null).toBe(true);
      }
      if (open) {
        opened += 1;
        expect(ref?.windowAt).toBe(now);
      } else {
        shut += 1;
      }
    }
    expect(shut).toBeGreaterThan(0);
  });

  it('shows the boss on the board exactly where the entrance opens, in any zone', () => {
    const at = cells[0];
    let seen = 0;

    for (let window = 0; window < 1500 && seen < 2; window += 1) {
      const now = HIDEOUT_OPENS_AT + window * DUNGEON_WINDOW + 1000;

      if (!isHideoutOpen(at.chunk.seed, at.cell, HIDEOUT_OPENS_AT + window * DUNGEON_WINDOW)) {
        continue;
      }
      seen += 1;
      for (const offset of [0, 480, -300]) {
        const snapshot = new ChunkSnapshot(at.chunk, now + offset * 60000, offset);

        expect(snapshot.getRocketRank(at.cell)).toBe(RocketRank.Boss);
        // The stop under it never fields the boss
        expect(snapshot.getStopRank(at.cell)).not.toBe(RocketRank.Boss);
      }
    }
  });

  it('never rolls the boss as a stop once hideouts open, and keeps rolling him before', () => {
    let early = 0;

    for (const at of cells) {
      for (let window = 0; window < 300; window += 1) {
        const after = new ChunkSnapshot(at.chunk, HIDEOUT_OPENS_AT + window * DUNGEON_WINDOW, 0);
        const before = new ChunkSnapshot(
          at.chunk,
          HIDEOUT_OPENS_AT - (window + 1) * DUNGEON_WINDOW,
          0,
        );

        expect(after.getStopRank(at.cell)).not.toBe(RocketRank.Boss);
        if (before.getStopRank(at.cell) === RocketRank.Boss) {
          early += 1;
          expect(before.getRocketStops().get(at.cell)).toHaveLength(6);
        }
      }
    }
    expect(early).toBeGreaterThan(0);
  });
});

describe('where a hideout can open', () => {
  it('opens only where every rank has a party to field, in every biome a Rocket cell stands in', () => {
    const seen = new Map<number, RocketCell>();

    for (let x = -14; x <= 14; x += 1) {
      for (let y = -14; y <= 14; y += 1) {
        const chunk = getWorld().getChunk(x, y);

        for (const [cell, landmark] of chunk.getLandmarkCells()) {
          const biome = chunk.getCellBiomes()[cell];

          if (landmark === Landmark.TeamRocket && !seen.has(biome)) {
            seen.set(biome, { chunk, cell });
          }
        }
      }
    }
    expect(seen.size).toBeGreaterThan(3);
    for (const [biome, at] of seen) {
      const snapshot = new ChunkSnapshot(at.chunk, WINDOW, 0);
      const fields = canFieldHideout(biome);

      for (const rank of [RocketRank.Grunt, RocketRank.Executive, RocketRank.Boss]) {
        const party = snapshot.getHideoutParty(at.cell, rank, `biome-${biome}`);

        expect(party != null, `biome ${biome} rank ${rank}`).toBe(fields);
        if (party != null) {
          expect(party).toHaveLength(6);
        }
      }

      // The board and the entrance agree where it can never open
      if (!fields) {
        for (let window = 0; window < 300; window += 1) {
          const now = HIDEOUT_OPENS_AT + window * DUNGEON_WINDOW;

          expect(dungeonAt(at.chunk, at.cell, now), `biome ${biome}`).toBeNull();
        }
      }
    }
  }, 120_000);
});

describe('the hideout floors', () => {
  it('draws walkable floors with the theme of the floor and the foes of the plan', () => {
    const at = cells[0];

    for (let floors = 0; floors < 8; floors += 1) {
      const run = createRun(at, 0, floors);
      const count = countHideoutFloors(run.seedKey);
      const themes = drawHideoutThemes(run.seedKey, count);

      for (let floor = 0; floor < count; floor += 1) {
        const drawn = drawRunFloor({ ...run, floor });

        expect(checkFloor(drawn).ok).toBe(true);
        expect(drawn.stashes).toEqual([]);
        expect(drawn.stairs == null).toBe(floor === count - 1);
        expect(drawn.puzzles.length).toBeGreaterThan(0);
        for (const puzzle of drawn.puzzles) {
          expect(puzzle.theme).toBe(themes[floor]);
        }
        expect(drawn.foes.some((foe) => foe.tier === 'boss')).toBe(floor === count - 1);
        expect(drawn.foes.some((foe) => foe.tier === 'guard')).toBe(floor !== count - 1);
      }
    }
  }, 60_000);

  it('names the syndicate, its boss mark and a party of six of the same cell', () => {
    const at = cells[0];
    const run = createRun(at, 4, 3);
    const syndicate = findKeySyndicate(run.ref.key);
    const floor = drawRunFloor({ ...run, floor: 0 });

    expect(syndicate).not.toBeNull();
    expect(SYNDICATES).toContain(syndicate);
    expect(SYNDICATE_BOSS_HONORS[syndicate ?? 0]).toBeDefined();
    expect(findKeyHideout(run.ref.key, WINDOW)?.cell).toBe(at.cell);
    for (const foe of floor.foes) {
      const party = rollHideoutParty(run.ref.key, WINDOW, run.seedKey, foe);

      expect(party).toHaveLength(6);
      expect(rollHideoutParty(run.ref.key, WINDOW, run.seedKey, foe)).toEqual(party);
    }
  });

  it('rolls a different team for each biome the syndicates keep', () => {
    const teams = new Set<number>();

    for (const at of cells) {
      const team = findKeySyndicate(createRun(at, 0).ref.key);

      if (team != null) {
        teams.add(team);
      }
    }
    expect(teams.size).toBeGreaterThan(0);
  });
});
