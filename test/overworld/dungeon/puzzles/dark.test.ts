import { beforeAll, describe, expect, it } from 'vitest';
import AleaRNG from '../../../../src/core/alea';
import Abilities from '../../../../src/data/ids/abilities';
import registerGameData from '../../../../src/data/index';
import { Items } from '../../../../src/data/ids/items';
import { Moves } from '../../../../src/data/ids/moves';
import { Species } from '../../../../src/data/ids/species';
import { getLearnableMoves } from '../../../../src/data/species';
import { FloorTile, generateFloor } from '../../../../src/overworld/dungeon/floor';
import { DungeonKind } from '../../../../src/model/dungeon-record';
import { getFloorLook } from '../../../../src/canvas/dungeon/look';
import {
  DARK_SIGHT,
  LIT_SIGHT,
  type SightMember,
  getSightRadius,
} from '../../../../src/overworld/dungeon/puzzles/dark';
import { PuzzleTheme, getPuzzle } from '../../../../src/overworld/dungeon/puzzles/index';
import expectPuzzleContract from './contract';

const CANDIDATES = [
  Species.Rattata,
  Species.Pikachu,
  Species.Machop,
  Species.Geodude,
  Species.Abra,
];

let blind: Species;
let flasher: Species;

beforeAll(() => {
  registerGameData();

  // One species that can learn Flash and one that cannot, read off the data
  const learns = (species: Species): boolean =>
    new Set(getLearnableMoves(species)).has(Moves.Flash);
  let without: Species | null = null;
  let sighted: Species | null = null;

  for (const species of CANDIDATES) {
    if (learns(species)) {
      sighted ??= species;
    } else {
      without ??= species;
    }
  }
  if (without == null || sighted == null) {
    throw new Error('no species with and without Flash among the candidates');
  }
  blind = without;
  flasher = sighted;
});

function member(species: Species, extra: Partial<SightMember> = {}): SightMember {
  return { species, abilities: [], items: [], ...extra };
}

describe('the dark puzzle theme', () => {
  it('is registered by the glob over puzzles/*.ts', () => {
    expect(getPuzzle(PuzzleTheme.Dark).theme).toBe(PuzzleTheme.Dark);
  });

  it('keeps the puzzle contract, solvable with no light', () => {
    expectPuzzleContract(getPuzzle(PuzzleTheme.Dark));
  }, 120_000);

  it('sees 2 cells with no light and 5 with each of the three sources', () => {
    expect(DARK_SIGHT).toBe(2);
    expect(LIT_SIGHT).toBe(5);
    expect(getSightRadius([])).toBe(2);
    expect(getSightRadius([member(blind), member(blind)])).toBe(2);
    expect(
      getSightRadius([member(blind), member(blind, { abilities: [Abilities.Illuminate] })]),
    ).toBe(5);
    expect(getSightRadius([member(flasher)])).toBe(5);
    expect(getSightRadius([member(blind, { items: [Items.ExplorerKit] })])).toBe(5);
    // Sources do not stack
    expect(
      getSightRadius([
        member(flasher, { abilities: [Abilities.Illuminate], items: [Items.ExplorerKit] }),
      ]),
    ).toBe(5);
  });

  it('sets a dark floor look to the sight radius, and leaves another floor lit', () => {
    const dark = generateFloor({
      seedKey: 'dark-look',
      floor: 1,
      kind: DungeonKind.Lair,
      theme: PuzzleTheme.Dark,
      foes: [{ tier: 'guard', label: 'guard' }],
    });
    const plain = generateFloor({
      seedKey: 'dark-look',
      floor: 1,
      kind: DungeonKind.Lair,
      theme: null,
      foes: [{ tier: 'guard', label: 'guard' }],
    });

    expect(dark.puzzles.length).toBeGreaterThan(0);
    expect(getFloorLook(DungeonKind.Lair, dark).light).toBe(2);
    expect(getFloorLook(DungeonKind.Lair, dark, getSightRadius([member(flasher)])).light).toBe(5);
    expect(getFloorLook(DungeonKind.Lair, plain, 2).light).toBeGreaterThan(5);
  });

  it('puts the way out past what 2 cells show, with the room dark and walked as plain floor', () => {
    const spec = getPuzzle(PuzzleTheme.Dark);
    const width = 15;

    for (let depth = 0; depth < 8; depth++) {
      for (let seed = 0; seed < 40; seed++) {
        const tiles = new Uint8Array(width * 13);
        const room = { x: 2, y: 2, w: 11, h: 7, entry: 5 * width + 2, exit: 5 * width + 12 };

        for (let y = room.y; y < room.y + room.h; y++) {
          tiles.fill(FloorTile.Floor, y * width + room.x, y * width + room.x + room.w);
        }

        const built = spec.build(new AleaRNG(`dark:${depth}:${seed}`), room, depth, tiles, width);
        const moves = spec.solve(built);

        expect(tiles.includes(FloorTile.Dark)).toBe(true);
        expect(moves?.length, `depth ${depth} seed ${seed}`).toBeGreaterThan(DARK_SIGHT);
        // A rock stops a step and nothing else does
        const into = spec.step(built, built.start, 3);

        expect(into.state).toBe(built.start);
      }
    }
  }, 120_000);
});
