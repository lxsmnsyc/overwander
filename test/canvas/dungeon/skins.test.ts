import { describe, expect, it } from 'vitest';
import { getFloorLook, readSkinAt } from '../../../src/canvas/dungeon/look';
import readRunner from '../../../src/canvas/dungeon/runner';
import { registerSkin } from '../../../src/canvas/dungeon/skins';
import drawBase from '../../../src/canvas/dungeon/skins/looks/base';
import { readRimPixel } from '../../../src/canvas/dungeon/skins/rim';
import { readHex } from '../../../src/canvas/dungeon/skins/pixels';
import { SKIN_BASE } from '../../../src/canvas/overworld/terrain-tiles';
import { DungeonKind } from '../../../src/model/dungeon-record';
import { type Floor, ladderFloor } from '../../../src/overworld/dungeon/floor';
import { drawRunFloor } from '../../../src/overworld/dungeon/run-floor';

/**
 * The dungeon looks: which kind is drawn in which, the rim a drawn
 * terrain is cut from, and the carpet a hall is laid with
 */

const ALL = {
  n: true,
  s: true,
  e: true,
  w: true,
  nw: true,
  ne: true,
  sw: true,
  se: true,
};

/** The League floor of a run, drawn the way the game draws it */
function drawLeague(): Floor {
  return drawRunFloor({
    id: 'run',
    ref: { kind: DungeonKind.EliteFour, key: 'looks', cell: 0, windowAt: 0 },
    floor: 3,
    status: 'active',
    party: [],
    partner: null,
    seedKey: 'looks:0',
    startedAt: 0,
    updatedAt: 0,
    beaten: [],
  });
}

function drawLadder(kind: DungeonKind, floor: number): Floor {
  return ladderFloor({
    seedKey: 'looks:0',
    floor,
    kind,
    theme: null,
    foes: [{ tier: 'guard', label: 'member' }],
  });
}

describe('which kind is drawn in which look', () => {
  it('draws each kind that is not a cave in a look of its own', () => {
    const names = new Set<string>();

    for (const kind of [
      DungeonKind.Hideout,
      DungeonKind.Lair,
      DungeonKind.Frontier,
      DungeonKind.EndlessStair,
      DungeonKind.CompanionTrail,
      DungeonKind.Summit,
    ]) {
      const skin = getFloorLook(kind, drawLadder(kind, 1)).skin;

      expect(skin).not.toBeNull();
      names.add(skin?.spec.name ?? '');
    }
    expect(names.size).toBe(6);
  });

  it('stands the walls of a built place upright and lets a natural one slope', () => {
    const upright = (kind: DungeonKind): boolean | undefined =>
      getFloorLook(kind, drawLadder(kind, 1)).skin?.spec.upright;

    expect(upright(DungeonKind.Hideout)).toBe(true);
    expect(upright(DungeonKind.Frontier)).toBe(true);
    expect(upright(DungeonKind.EndlessStair)).toBe(true);
    expect(upright(DungeonKind.Lair)).toBe(false);
    expect(upright(DungeonKind.CompanionTrail)).toBe(false);
    expect(upright(DungeonKind.Summit)).toBe(false);
    for (const hall of getFloorLook(DungeonKind.EliteFour, drawLeague()).halls ?? []) {
      expect(hall.spec.upright).toBe(true);
    }
  });

  it('puts only the Summit under the open sky, the one look with a sky behind it', () => {
    for (const kind of [
      DungeonKind.Hideout,
      DungeonKind.Frontier,
      DungeonKind.EndlessStair,
      DungeonKind.Lair,
      DungeonKind.CompanionTrail,
    ]) {
      expect(getFloorLook(kind, drawLadder(kind, 1)).skin?.spec.outdoors, `${kind}`).toBe(false);
    }
    expect(
      getFloorLook(DungeonKind.Summit, drawLadder(DungeonKind.Summit, 1)).skin?.spec.outdoors,
    ).toBe(true);
  });

  it('keeps Victory Road and the tower below its landing a cave', () => {
    expect(
      getFloorLook(DungeonKind.VictoryRoad, drawLadder(DungeonKind.VictoryRoad, 1)).skin,
    ).toBeNull();
    expect(
      getFloorLook(DungeonKind.EliteFour, drawLadder(DungeonKind.EliteFour, 2)).skin,
    ).toBeNull();
  });

  it('draws the League floor as five halls, the Champion in the grandest', () => {
    const floor = drawLeague();
    const look = getFloorLook(DungeonKind.EliteFour, floor);

    expect(look.halls).toHaveLength(5);
    expect(look.halls?.[4].spec.name).toBe('hall-champion');
    for (const hall of look.halls?.slice(0, 4) ?? []) {
      expect(hall.spec.name.startsWith('hall-')).toBe(true);
      expect(hall.spec.carpet).not.toBeNull();
    }
  });

  it('gives each hall its own rows of the floor, changing half way up a flight', () => {
    const floor = drawLeague();
    const look = getFloorLook(DungeonKind.EliteFour, floor);

    for (const [index, room] of floor.rooms.entries()) {
      expect(readSkinAt(look, floor, room.y + 2)).toBe(look.halls?.[index]);
    }
    for (const flight of floor.flights ?? []) {
      expect(readSkinAt(look, floor, flight.y + flight.h - 1)).toBe(look.halls?.[flight.from]);
      expect(readSkinAt(look, floor, flight.y)).toBe(look.halls?.[flight.from + 1]);
    }
  });

  it('gives each look ids from the drawn range, apart from every other look', () => {
    const one = registerSkin('test-one', drawBase);
    const two = registerSkin('test-two', drawBase);

    expect(one.ground).toBeGreaterThanOrEqual(SKIN_BASE);
    expect(new Set([one.ground, one.rock, one.low, two.ground, two.rock, two.low]).size).toBe(6);
    expect(registerSkin('test-one', drawBase)).toBe(one);
  });

  it('reads a hex colour into its channels', () => {
    expect(readHex('#ff8000')).toEqual([255, 128, 0]);
    expect(readHex('nonsense')).toEqual([128, 128, 128]);
  });
});

describe('the rim of a drawn terrain', () => {
  const spec = {
    name: 'test-rim',
    top: () => [10, 20, 30] as const,
    face: () => [200, 100, 50] as const,
    lip: [1, 1, 1] as const,
    lipLit: [250, 250, 250] as const,
  };

  it('is the top material where every neighbour stands', () => {
    expect(readRimPixel(spec, ALL, 8, 8)).toEqual([10, 20, 30]);
  });

  it('shows the face only in the lower rows under a dropped south edge', () => {
    const south = { ...ALL, s: false };

    expect(readRimPixel(spec, south, 8, 10)).toEqual([200, 100, 50]);
    expect(readRimPixel(spec, south, 8, 5)).toEqual(spec.lipLit);
    expect(readRimPixel(spec, south, 8, 2)).toEqual([10, 20, 30]);
  });

  it('outlines a dropped west edge, with the lit line inside it', () => {
    const west = { ...ALL, w: false };

    expect(readRimPixel(spec, west, 0, 8)).toEqual(spec.lip);
    expect(readRimPixel(spec, west, 1, 8)).toEqual(spec.lipLit);
  });
});

describe('the carpet of a hall', () => {
  it("runs from the way in to the Champion's seat and on down the aisle", () => {
    const floor = drawLeague();
    const carpet = readRunner(floor);
    const seat = floor.foes.find((foe) => foe.tier === 'boss')?.cell ?? -1;

    expect(carpet.has(seat)).toBe(true);
    expect(carpet.has(seat + floor.width)).toBe(true);
    // The way in is the carpet's own foot, and the carpet is three cells wide there
    expect(carpet.has(floor.entry)).toBe(true);
    expect(carpet.has(floor.entry - 1)).toBe(true);
    expect(carpet.has(floor.entry + 1)).toBe(true);
  });

  it('is kept for the floor it was read from', () => {
    const floor = drawLeague();

    expect(readRunner(floor)).toBe(readRunner(floor));
  });
});
