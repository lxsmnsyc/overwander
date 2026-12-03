import { describe, expect, it } from 'vitest';
import Biome, { isOpenSea } from '../../../src/data/ids/biome';
import { type CellLook, layersAt } from '../../../src/canvas/overworld/terrain-cell';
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

  it('is cut to the rock rows of the tile, whichever side of the rock the floor is on', () => {
    // The cells along each edge of the block, and its corners
    for (const [x, y] of [
      [2, 0],
      [2, 4],
      [0, 2],
      [4, 2],
      [0, 0],
      [4, 4],
    ]) {
      const face = layersAt(pack, wall(), x, y, true).filter((lay) => lay.rock === true);

      expect(face, `${x},${y}`).toHaveLength(1);
      // The tile asked for is always from the bottom row: the low side south, the rock north
      expect(face[0].near?.n).toBe(true);
      expect(face[0].near?.s).toBe(false);
    }
  });

  it('keeps a step between two floors drawn as it was, lip and all', () => {
    const step: CellLook = {
      ...wall(),
      role: () => 'ground',
      bare: () => false,
    };
    const lays = layersAt(pack, step, 2, 0, true).filter((lay) => lay.step === 5);

    expect(lays.length).toBeGreaterThan(0);
    expect(lays.some((lay) => lay.rock === true)).toBe(false);
  });

  it('stays the plain ring on the flat board', () => {
    const lays = layersAt(pack, wall(), 2, 0, false).filter((lay) => lay.step === 5);

    expect(lays.some((lay) => lay.rock === true)).toBe(false);
  });

  it('lays nothing under a wall, at an outside corner or an inside one', () => {
    // (0,0) is an outside corner of the block, and the cell beside a notch in it an inside one
    const notched: CellLook = {
      ...wall(),
      role: (x, y) => (rock(x, y) && !(x >= 3 && y >= 3) ? 'wall' : 'ground'),
      bare: (x, y) => rock(x, y) && !(x >= 3 && y >= 3),
      level: (x, y) => (rock(x, y) && !(x >= 3 && y >= 3) ? 1 : 0),
    };

    for (const [x, y] of [
      [0, 0],
      [4, 0],
      [2, 2],
      [3, 2],
      [2, 3],
    ]) {
      const lays = layersAt(pack, notched, x, y, true);

      // One tile, the face: no ground under it, and none painted into the tile's corners
      expect(lays, `${x},${y}`).toHaveLength(1);
      expect(lays[0].rock, `${x},${y}`).toBe(true);
      expect(lays[0].over, `${x},${y}`).toBeNull();
    }
  });

  it('lays the front face, unturned, where two walls meet', () => {
    // The cell beside the notch has rock on all four sides and only a diagonal low
    const notched: CellLook = {
      ...wall(),
      role: (x, y) => (rock(x, y) && !(x >= 3 && y >= 3) ? 'wall' : 'ground'),
      bare: (x, y) => rock(x, y) && !(x >= 3 && y >= 3),
      level: (x, y) => (rock(x, y) && !(x >= 3 && y >= 3) ? 1 : 0),
    };
    const joint = layersAt(pack, notched, 2, 2, true);

    expect(joint).toHaveLength(1);
    expect(joint[0].joint).toBe(true);
    expect(joint[0].spin).toBe(0);
    expect(joint[0].near?.s).toBe(false);
    // A cell on the notch's side is turned to fall the way that side does
    expect(layersAt(pack, notched, 2, 3, true)[0].spin).toBe(1);
  });

  it('turns each side of a wall to fall the way the wall does', () => {
    // The quarters a face is turned back by, picked so the low side reads as south
    const spin = (x: number, y: number): number | undefined =>
      layersAt(pack, wall(), x, y, true).find((lay) => lay.rock === true)?.spin;

    expect(spin(2, 4)).toBe(0);
    expect(spin(2, 0)).toBe(2);
    expect(spin(4, 2)).toBe(1);
    expect(spin(0, 2)).toBe(3);
  });
});
