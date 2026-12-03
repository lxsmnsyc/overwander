import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { type Floor, type FloorRequest, generateFloor } from '../../../src/overworld/dungeon/floor';
import { drawRunFloor } from '../../../src/overworld/dungeon/run-floor';
import { PuzzleTheme } from '../../../src/overworld/dungeon/puzzles/index';

/**
 * Every client draws the same floor from the same seed, so a change to the
 * generator must leave the floors of existing themes as they were. These
 * digests were taken before the puzzle groundwork changed the layout, and
 * retaken for the themes whose floors held a wall block under 3x3 when
 * dungeon-wall-minimum widened or opened it (every theme but Pads, Barriers and
 * Clues), for Ledges again when puzzle-ledges-rework redrew its rooms and when puzzle-ledges-mainline replaced them with lips, and for every theme when dungeon-wall-stairs set the entry and the stairs into a north wall; a failure here means existing players would see a different floor.
 */

const HIDEOUT = 1;
const LAIR = 2;
const ELITE_FOUR = 3;
const TRAIL = 7;
const SUMMIT = 8;

const THEMES: (PuzzleTheme | null)[] = [
  null,
  PuzzleTheme.Plain,
  PuzzleTheme.Ice,
  PuzzleTheme.Boulders,
  PuzzleTheme.Gates,
  PuzzleTheme.Pads,
  PuzzleTheme.Conveyors,
  PuzzleTheme.Barriers,
  PuzzleTheme.Cracked,
  PuzzleTheme.Dark,
  PuzzleTheme.Ledges,
  PuzzleTheme.Stones,
  PuzzleTheme.Clues,
  PuzzleTheme.Currents,
];

const KINDS = [HIDEOUT, LAIR, ELITE_FOUR, TRAIL, SUMMIT];

const DIGESTS: Record<string, string> = {
  null: '4022e1ef7f040391',
  '0': '5c426bc35363b65a',
  '1': 'af3ca083edbaab8d',
  '2': 'ce21e58347362e1b',
  '3': '1722e0a7fcfbd592',
  '4': 'fc011393b1ea5c0a',
  '5': '0d79f89d4cb0d8d0',
  '6': '7686a7fec68ba537',
  '7': '7dfff6aabf6ab1c5',
  '8': 'fb496a9c77e40b95',
  '9': 'afaa36ce58abc139',
  '10': 'df469cb45028890e',
  '11': 'b7ad160b5fb6df7f',
  '12': 'f30a17627f7e09ae',
};

/** The floor as text, byte for byte, so two floors compare equal only when they are the same */
function describeFloor(floor: Floor): string {
  return JSON.stringify(floor, (key, value: unknown) => {
    if (value instanceof Uint8Array) {
      return key === 'tiles' ? Buffer.from(value).toString('base64') : value;
    }
    return value;
  });
}

/** Six floors of a theme: two seeds at three depths, over the kinds in turn, one with trainer ends */
function digestTheme(theme: PuzzleTheme | null): string {
  const hash = createHash('sha256');
  let turn = 0;
  for (const seed of ['digest:a', 'digest:b']) {
    for (const floor of [0, 2, 5]) {
      const kind = KINDS[turn % KINDS.length];
      const request: FloorRequest = {
        seedKey: `${seed}:${theme}`,
        floor,
        kind,
        theme,
        foes: [
          { tier: turn % 2 === 0 ? 'horde' : 'room', label: 'one' },
          { tier: 'room', label: 'two' },
          floor === 5 ? { tier: 'boss', label: 'boss' } : { tier: 'guard', label: 'guard' },
        ],
        branchEnds: kind === HIDEOUT ? 'trainers' : undefined,
      };
      hash.update(describeFloor(generateFloor(request)));
      turn++;
    }
  }
  return hash.digest('hex').slice(0, 16);
}

describe('floor digests', () => {
  for (const theme of THEMES) {
    it(`theme ${theme} draws the floors it drew before`, () => {
      const digest = digestTheme(theme);
      expect(digest).toBe(DIGESTS[String(theme)]);
    });
  }
});

/**
 * The League's one floor and the Summit's last floor, drawn by the kinds from
 * dungeon-grand-approaches on. They are hand-built, so the digest holds the
 * lengths, the seals and where each foe stands; the themed floors above are
 * untouched by that node
 */
function digestApproaches(floor: number, kind: number): string {
  const hash = createHash('sha256');

  for (const seed of ['digest:a', 'digest:b']) {
    hash.update(
      describeFloor(
        drawRunFloor({
          id: 'run',
          ref: { kind, key: `1:${kind}:0:0,0:0`, cell: 0, windowAt: 0 },
          floor,
          status: 'active',
          party: [],
          partner: null,
          seedKey: seed,
          startedAt: 0,
          updatedAt: 0,
          beaten: [],
        }),
      ),
    );
  }
  return hash.digest('hex').slice(0, 16);
}

describe('grand approach digests', () => {
  it('draws the League floor as it was first drawn', () => {
    expect(digestApproaches(3, ELITE_FOUR)).toBe('a93f09e0c698b8ba');
  });

  it('draws the Summit last floor as it was first drawn', () => {
    expect(digestApproaches(4, SUMMIT)).toBe('7733b0c7231d6a6f');
  });
});
