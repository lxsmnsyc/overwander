import { describe, expect, it } from 'vitest';
import Biome, { isOpenSea } from '../../../src/data/ids/biome';
import {
  CUT_RIM,
  type CellLook,
  UPRIGHT_EXTRA,
  isFaceShown,
  isTall,
  layersAt,
  readWallLevel,
  stackFace,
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

      // One tile along an edge, a mitred pair at a corner
      expect(face, `${x},${y}`).toHaveLength(x === y ? 2 : 1);
      // The tile asked for is always from the bottom row: the low side south, the rock north
      for (const lay of face) {
        expect(lay.near?.n).toBe(true);
        expect(lay.near?.s).toBe(false);
      }
    }
  });

  it('draws a step between two floors as rock alone, its lip on the top above it', () => {
    const step: CellLook = {
      ...wall(),
      role: () => 'ground',
      bare: () => false,
    };
    // (2,4) is the south slope of the block, and (2,3) the top it falls from
    const slope = layersAt(pack, step, 2, 4, true).filter((lay) => lay.step === 5);
    const top = layersAt(pack, step, 2, 3, true).filter((lay) => lay.step === 5);

    expect(slope.length).toBeGreaterThan(0);
    expect(slope.every((lay) => lay.rock === true && lay.lip !== true)).toBe(true);
    expect(top).toHaveLength(1);
    expect(top[0]).toMatchObject({ lip: true, spin: 0 });
  });

  it('turns the lip to the side the slope falls toward', () => {
    const step: CellLook = { ...wall(), role: () => 'ground', bare: () => false };

    // East, north and west slopes of the block, seen from the top beside each
    for (const [x, y, spin] of [
      [3, 2, 1],
      [2, 1, 2],
      [1, 2, 3],
    ]) {
      const lips = layersAt(pack, step, x, y, true).filter((lay) => lay.lip === true);

      expect(lips, `${x},${y}`).toHaveLength(1);
      expect(lips[0].spin, `${x},${y}`).toBe(spin);
    }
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

      // Only the face, one tile or a mitred pair: no ground under it, and none painted into the tile's corners
      // The corners, inside and out, are a mitred pair
      const corner = (x === 2 && y === 2) || y === 0;

      expect(lays.length, `${x},${y}`).toBe(corner ? 2 : 1);
      for (const lay of lays) {
        expect(lay.rock, `${x},${y}`).toBe(true);
        expect(lay.over, `${x},${y}`).toBeNull();
      }
    }
  });

  it('mitres the cell where two walls meet, each half turned like its wall', () => {
    // The cell beside the notch has rock on all four sides and only a diagonal low
    const notched: CellLook = {
      ...wall(),
      role: (x, y) => (rock(x, y) && !(x >= 3 && y >= 3) ? 'wall' : 'ground'),
      bare: (x, y) => rock(x, y) && !(x >= 3 && y >= 3),
      level: (x, y) => (rock(x, y) && !(x >= 3 && y >= 3) ? 1 : 0),
    };
    const joint = layersAt(pack, notched, 2, 2, true);

    // The low corner is the south-east: the half by the east side carries on the wall falling
    // south, and the half by the south side, cut over it, the wall falling east
    expect(joint).toHaveLength(2);
    expect(joint[0].joint).toBe(true);
    expect(joint[0].spin).toBe(0);
    expect(joint[0].half).toBeUndefined();
    expect(joint[1].joint).toBe(true);
    expect(joint[1].spin).toBe(1);
    expect(joint[1].half).toBe('sw');
    expect(joint[1].near?.s).toBe(false);
    // An outside corner: the north-west of the block, the half by the north side falls north
    // and the half by the west side, cut over it, falls west
    const outside = layersAt(pack, notched, 0, 0, true);

    expect(outside).toHaveLength(2);
    expect(outside[0].spin).toBe(2);
    expect(outside[1].spin).toBe(3);
    expect(outside[1].half).toBe('sw');
    // A cell on the notch's side is turned to fall the way that side does
    expect(layersAt(pack, notched, 2, 3, true)[0].spin).toBe(1);
  });

  it('lays an upright wall as its top alone, and leaves a sloped one as it was', () => {
    const upright: CellLook = { ...wall(), upright: (x, y) => rock(x, y) };

    // Along an edge and at a corner: one tile, the top, laid as the neighbourhood asks
    for (const [x, y] of [
      [2, 4],
      [0, 0],
    ]) {
      const lays = layersAt(pack, upright, x, y, true);

      expect(lays, `${x},${y}`).toHaveLength(1);
      expect(lays[0].terrain.name).toBe('mountain-top');
      expect(lays[0].spin ?? 0).toBe(0);
    }
    // The middle of the block draws nothing, as before
    expect(layersAt(pack, upright, 2, 2, true)).toHaveLength(0);
    // The flat board and a sloped wall keep their own tiles
    expect(layersAt(pack, upright, 2, 4, false)[0]?.terrain.name).not.toBe('mountain-top');
    expect(layersAt(pack, wall(), 2, 4, true)[0].terrain.name).toBe('mountain-face');
  });

  it('lays the top of a covered sloped wall amid its rock, and keeps the slope at its rim', () => {
    const covered: CellLook = { ...wall(), covered: (x, y) => rock(x, y) };

    expect(layersAt(pack, covered, 2, 2, true).map((lay) => lay.terrain.name)).toEqual([
      'mountain-top',
    ]);
    expect(layersAt(pack, covered, 2, 4, true)[0].terrain.name).toBe('mountain-face');
    expect(layersAt(pack, wall(), 2, 2, true)).toHaveLength(0);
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

describe('a cliff more than a level tall', () => {
  it('stands a cell flat over ground more than a level below it, on a side or a corner', () => {
    const level = (x: number, y: number): number => (x === 0 && y === 0 ? 3 : 1);
    const corner = (x: number, y: number): number => (x === 1 && y === 1 ? 0 : 1);
    const gentle = (x: number, y: number): number => (x === 0 && y === 0 ? 2 : 1);

    expect(isTall(level, 0, 0)).toBe(true);
    expect(isTall((x, y) => corner(x, y) + (x === 0 && y === 0 ? 1 : 0), 0, 0)).toBe(true);
    expect(isTall(gentle, 0, 0)).toBe(false);
  });

  it('draws its face as a tile for each level, the last cut short', () => {
    const pieces = stackFace(10, 6.5, 6.5, 1);

    expect(pieces).toHaveLength(4);
    for (const piece of pieces.slice(0, 3)) {
      expect(piece.showFrom).toBe(1);
      expect(piece.showTo).toBe(1);
    }
    expect(pieces[3]).toMatchObject({ top: 7, from: 6.5, to: 6.5, showFrom: 0.5, showTo: 0.5 });
  });

  it('keeps a face of one level as one tile', () => {
    expect(stackFace(2, 1, 1, 1)).toEqual([{ top: 2, from: 1, to: 1, showFrom: 1, showTo: 1 }]);
  });
});
