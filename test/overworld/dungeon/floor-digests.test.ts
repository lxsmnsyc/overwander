import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { type Floor, type FloorRequest, generateFloor } from '../../../src/overworld/dungeon/floor';
import { PuzzleTheme } from '../../../src/overworld/dungeon/puzzles/index';

/**
 * Every client draws the same floor from the same seed, so a change to the
 * generator must leave the floors of existing themes as they were. These
 * digests were taken before the puzzle groundwork changed the layout; a
 * failure here means existing players would see a different floor.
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
  null: '6d43e5548144a42c',
  '0': 'd80676d181a076b1',
  '1': '875003e05928dd60',
  '2': '058469b7599d5c34',
  '3': '718b1e40f93eb790',
  '4': 'd7ed937c2e62b4ee',
  '5': '29e89f988cbeb958',
  '6': '29bce89a9939d849',
  '7': '9bd9bf7b8bfdc1c5',
  '8': '3db631150eb2e7ba',
  '9': 'b85de8c748564dbc',
  '10': '5bad366c705d984e',
  '11': '7c946aa89cc994cf',
  '12': '57231b4814008351',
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
