import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { type Floor, type FloorRequest, generateFloor } from '../../../src/overworld/dungeon/floor';
import { PuzzleTheme } from '../../../src/overworld/dungeon/puzzles/index';

/**
 * Every client draws the same floor from the same seed, so a change to the
 * generator must leave the floors of existing themes as they were. These
 * digests were taken before the puzzle groundwork changed the layout, and
 * retaken for the themes whose floors held a wall block under 3x3 when
 * dungeon-wall-minimum widened or opened it (every theme but Pads, Barriers and
 * Clues), and for Ledges again when puzzle-ledges-rework redrew its rooms; a failure here means existing players would see a different floor.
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
  null: '7718b8a4a0779815',
  '0': 'f4cd0bd85d15788e',
  '1': 'f8d8c4a2e3d586b6',
  '2': 'c2aaa5080dc8cffe',
  '3': '6f59219d84a50af7',
  '4': '986485843d2cd6c4',
  '5': 'b9c1366c592b0fc2',
  '6': '919bfe6953761849',
  '7': 'ca59e6723f9d7d06',
  '8': '35e23c4f6874a8b0',
  '9': 'a653a731391a52bb',
  '10': 'dd401d23393a14c8',
  '11': 'fdacef0cdb8f4c20',
  '12': '32c5b7057140e997',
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
