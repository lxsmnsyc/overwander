import { describe, expect, it } from 'vitest';
import { getFloorLook } from '../../../src/canvas/dungeon/look';
import {
  CAVE,
  buildStairFaces,
  readColours,
  readStairPixel,
} from '../../../src/canvas/dungeon/painters/stairs';
import { DungeonKind } from '../../../src/model/dungeon-record';
import { type Floor, ladderFloor } from '../../../src/overworld/dungeon/floor';

/**
 * The stairs: a flight of treads standing in a recess in the wall, rising on the way
 * up and sinking on the way down, in the palette of the kind of dungeon it is set in
 */

const KINDS = [
  DungeonKind.Hideout,
  DungeonKind.Lair,
  DungeonKind.Frontier,
  DungeonKind.EndlessStair,
  DungeonKind.CompanionTrail,
  DungeonKind.Summit,
];

function drawLadder(kind: DungeonKind): Floor {
  return ladderFloor({
    seedKey: 'stairs:0',
    floor: 1,
    kind,
    theme: null,
    foes: [{ tier: 'guard', label: 'member' }],
  });
}

/** The height of the top of each tread, from the foot of the flight, whichever way it goes */
function readTreadHeights(up: boolean): number[] {
  const heights: number[] = [];

  for (const face of buildStairFaces(up, null)) {
    // A tread is a flat quad: four corners at one height, wider than it is deep
    const [first, second, third] = face.points;

    if (first[1] === second[1] && second[1] === third[1] && first[0] !== second[0]) {
      heights.push(first[1]);
    }
  }
  return heights;
}

describe('the flight of stairs', () => {
  it('has five treads, each higher than the last on the way up', () => {
    const heights = readTreadHeights(true);

    expect(heights).toHaveLength(5);
    for (let step = 1; step < heights.length; step++) {
      expect(heights[step]).toBeGreaterThan(heights[step - 1]);
    }
  });

  it('has five treads, each lower than the last on the way down', () => {
    const heights = readTreadHeights(false);

    expect(heights).toHaveLength(5);
    expect(heights[0]).toBeCloseTo(0);
    for (let step = 1; step < heights.length; step++) {
      expect(heights[step]).toBeLessThan(heights[step - 1]);
    }
  });

  it('paints up and down differently: shape, light and the flat board', () => {
    const up = buildStairFaces(true, null);
    const down = buildStairFaces(false, null);

    expect(JSON.stringify(up)).not.toBe(JSON.stringify(down));
    // The way up climbs over the ground and the way down sinks under it
    expect(Math.min(...up.flatMap((face) => face.points.map((point) => point[1])))).toBe(0);
    expect(Math.min(...down.flatMap((face) => face.points.map((point) => point[1])))).toBeLessThan(
      0,
    );

    // The way up is lit toward its top and the way down darkens: compare the top and bottom tread
    const light = (colour: readonly number[]): number => colour[0] + colour[1] + colour[2];
    const tops = (faces: typeof up): number[] =>
      faces
        .filter((face) => face.points.every((point) => point[1] === face.points[0][1]))
        .map((face) => light(face.colour));

    expect(tops(up).at(-1)).toBeGreaterThan(tops(up)[0]);
    expect(tops(down).at(-1)).toBeLessThan(tops(down)[0]);

    // From above, the two are different pictures too
    let differ = 0;

    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        if (readStairPixel('up-floor', x, y).join() !== readStairPixel('down-floor', x, y).join()) {
          differ++;
        }
      }
    }
    expect(differ).toBeGreaterThan(100);
  });

  it('opens a flight in an upright wall from the floor to the wall top', () => {
    const tops = (faces: readonly { points: readonly (readonly number[])[] }[]): number[] => {
      const heights: number[] = [];

      for (const face of faces) {
        for (const point of face.points) {
          heights.push(point[1]);
        }
      }
      return heights;
    };
    const up = buildStairFaces(true, null, 4, true);
    const down = buildStairFaces(false, null, 4, true);

    // The way up climbs to the wall's top, a tread for each half cell of rise
    expect(Math.max(...tops(up))).toBe(4);
    expect(Math.min(...tops(up))).toBe(0);
    // The way down sinks under the floor, and its cheeks still stand to the top
    expect(Math.min(...tops(down))).toBeLessThan(-0.5);
    expect(Math.max(...tops(down))).toBe(4);
    // A sloped wall's flight stays under its slope
    expect(Math.max(...tops(buildStairFaces(true, null, 2)))).toBeLessThan(2);
  });

  it('cuts an open face its whole height and an open top all but its back lip', () => {
    // The jamb stands on the outer columns, and the middle is clear on every row of the face
    expect(readStairPixel('open-face', 0, 0)[3]).toBe(255);
    expect(readStairPixel('open-face', 8, 0)[3]).toBe(0);
    expect(readStairPixel('open-top', 15, 8)[3]).toBe(255);
  });

  it('takes each kind of dungeon its own palette', () => {
    const lows = new Set<string>();

    for (const kind of KINDS) {
      const palette = getFloorLook(kind, drawLadder(kind)).skin?.spec.stair ?? null;

      expect(palette).not.toBeNull();

      const colours = readColours(palette);
      const treads = buildStairFaces(true, palette).filter((face) =>
        face.points.every((point) => point[1] === face.points[0][1]),
      );

      // The first tread is the palette's tread, left as it is, and no kind shares it with the cave's
      expect([...treads[0].colour]).toEqual([colours.tread[0], colours.tread[1], colours.tread[2]]);
      expect([...treads[0].colour]).not.toEqual([CAVE.tread[0], CAVE.tread[1], CAVE.tread[2]]);
      lows.add(treads[0].colour.join());
    }
    expect(lows.size).toBe(KINDS.length);
  });
});
