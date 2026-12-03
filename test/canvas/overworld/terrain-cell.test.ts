import { describe, expect, it } from 'vitest';
import Biome, { isOpenSea } from '../../../src/data/ids/biome';
import {
  CUT_RIM,
  type CellLook,
  UPRIGHT_EXTRA,
  isFaceShown,
  layersAt,
  readWallLevel,
} from '../../../src/canvas/overworld/terrain-cell';
import type { TerrainRole, TerrainTiles } from '../../../src/canvas/overworld/terrain-tiles';

const NAMES: Partial<Record<Biome, string>> = {
  [Biome.Ocean]: 'ocean',
  [Biome.KelpForest]: 'kelp-forest',
  [Biome.PolarOcean]: 'polar-ocean',
  [Biome.Tundra]: 'tundra',
  [Biome.Mountain]: 'mountain',
};

/** A pack with names and edges only, which is all the layering reads */
/* oxlint-disable typescript/no-unsafe-type-assertion */
const pack = {
  of: (biome: Biome, role: TerrainRole) => {
    const name = NAMES[biome];

    if (name == null || role === 'deep') {
      return null;
    }
    return {
      name: `${name}-${role}`,
      role,
      tone: [0, 0, 0],
      // An open sea's water has no edge of its own
      drawn: !(isOpenSea(biome) && role === 'water'),
    };
  },
} as unknown as TerrainTiles;
/* oxlint-enable typescript/no-unsafe-type-assertion */

/** Every sea blend laid over dry ground in a window of cells */
function seaBlendsOnLand(look: CellLook): string[] {
  const found: string[] = [];

  for (let y = -2; y <= 3; y++) {
    for (let x = -2; x <= 3; x++) {
      if (look.role(x, y) === 'water') {
        continue;
      }
      for (const lay of layersAt(pack, look, x, y)) {
        const sea = [Biome.Ocean, Biome.KelpForest, Biome.PolarOcean].some(
          (biome) => lay.terrain.name === `${NAMES[biome]}-blend`,
        );

        if (sea) {
          found.push(`${x},${y} ${lay.terrain.name}`);
        }
      }
    }
  }
  return found;
}

describe('laying ground beside the open sea', () => {
  it('lays no water ring on an island where two seas meet', () => {
    const island: CellLook = {
      biome: (x) => (x <= 0 ? Biome.KelpForest : Biome.Ocean),
      role: (x, y) => (x >= 0 && x <= 1 && y >= 0 && y <= 1 ? 'ground' : 'water'),
      paved: () => false,
    };

    expect(seaBlendsOnLand(island)).toEqual([]);
  });

  it('lays no water ring on a cave floor under the sea', () => {
    const floor = (biome: (x: number) => Biome): CellLook => ({
      biome,
      role: () => 'ground',
      paved: () => false,
    });

    expect(seaBlendsOnLand(floor((x) => (x <= 0 ? Biome.KelpForest : Biome.Ocean)))).toEqual([]);
    expect(seaBlendsOnLand(floor((x) => (x <= 0 ? Biome.PolarOcean : Biome.Tundra)))).toEqual([]);
  });

  it('still rings the dry ground of a coast in the sea beside it', () => {
    const coast: CellLook = {
      biome: (x) => (x <= 0 ? Biome.Tundra : Biome.PolarOcean),
      role: (x) => (x <= 0 ? 'ground' : 'water'),
      paved: () => false,
    };

    expect(layersAt(pack, coast, 0, 0).map((lay) => lay.terrain.name)).toContain(
      'polar-ocean-blend',
    );
  });
});

describe('the side of a wall on the laid-back board', () => {
  /** A 5x5 block of rock one level up in a floor of the same country, bare as a dungeon's rock is */
  const rock = (x: number, y: number): boolean => x >= 0 && x < 5 && y >= 0 && y < 5;
  const wall = (): CellLook => ({
    biome: () => Biome.Mountain,
    role: (x, y) => (rock(x, y) ? 'wall' : 'ground'),
    paved: () => false,
    bare: (x, y) => rock(x, y),
    level: (x, y) => (rock(x, y) ? 1 : 0),
    seam: () => false,
  });

  it('lays a wall cell as its top alone, its faces standing apart from it', () => {
    // Along each edge of the block and at its corners: one tile, the top
    for (const [x, y] of [
      [2, 0],
      [2, 4],
      [0, 2],
      [4, 2],
      [0, 0],
      [4, 4],
    ]) {
      const lays = layersAt(pack, wall(), x, y, true);

      expect(
        lays.map((lay) => lay.terrain.name),
        `${x},${y}`,
      ).toEqual(['mountain-top']);
      expect(lays[0].spin ?? 0, `${x},${y}`).toBe(0);
    }
    // The middle of the block draws nothing
    expect(layersAt(pack, wall(), 2, 2, true)).toHaveLength(0);
  });

  it('lays the top of covered rock amid its block', () => {
    const covered: CellLook = { ...wall(), covered: (x, y) => rock(x, y) };

    expect(layersAt(pack, covered, 2, 2, true).map((lay) => lay.terrain.name)).toEqual([
      'mountain-top',
    ]);
  });

  it('lays the higher ground of a step as its top, with no cliff on the cell', () => {
    const step: CellLook = {
      ...wall(),
      role: () => 'ground',
      bare: () => false,
    };
    const lays = layersAt(pack, step, 2, 4, true);

    // The plain ground gives way to the top, picked from the face's ring, and nothing slopes
    expect(lays.some((lay) => lay.top === true && lay.terrain.name === 'mountain-face')).toBe(true);
    expect(lays.some((lay) => lay.terrain.name === 'mountain-ground' && lay.near == null)).toBe(
      false,
    );
    expect(lays.some((lay) => (lay.spin ?? 0) !== 0)).toBe(false);
  });

  it('stays the plain ring on the flat board', () => {
    const lays = layersAt(pack, wall(), 2, 0, false).filter((lay) => lay.step === 5);

    expect(lays.length).toBeGreaterThan(0);
    expect(lays.some((lay) => lay.top === true)).toBe(false);
  });
});

describe('an upright wall in front of the camera', () => {
  // A room of floor from 1 to 3, inside a ring of wall two cells thick
  const floor = (x: number, y: number): boolean => x >= 1 && x <= 3 && y >= 1 && y <= 3;
  const level = (x: number, y: number): number => (floor(x, y) ? 0 : 1);
  const upright = (x: number, y: number): boolean => !floor(x, y);
  const read = (x: number, y: number, turns = 0): number =>
    readWallLevel(level, upright, x, y, turns, new Map());

  it('is cut down to a rim on the near side, and stands full on the far one', () => {
    // The camera looks north: the south wall would hide the floor, the north one backs it
    expect(read(2, 4)).toBe(CUT_RIM);
    expect(read(2, 5)).toBe(CUT_RIM);
    expect(read(2, 0)).toBe(1 + UPRIGHT_EXTRA);
    expect(read(0, 2)).toBe(1 + UPRIGHT_EXTRA);
    // Turned half round, the north wall is the near one
    expect(read(2, 0, 2)).toBe(CUT_RIM);
    expect(read(2, 4, 2)).toBe(1 + UPRIGHT_EXTRA);
  });

  it('drops a face only to ground, or to a wall that is drawn', () => {
    expect(isFaceShown(level, upright, 2, 2)).toBe(true);
    expect(isFaceShown(level, upright, 0, 0)).toBe(true);
    // Rock two cells from the floor draws nothing, so no face drops into it
    expect(isFaceShown(level, upright, -1, 2)).toBe(false);
  });
});
