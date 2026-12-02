import { describe, expect, it } from 'vitest';
import { FloorTile } from '../../../src/data/overworld/dungeon-floors';
import { type Floor, generateFloor, ladderFloor } from '../../../src/overworld/dungeon/floor';
import { getPuzzleThemes } from '../../../src/overworld/dungeon/puzzles/index';
import { checkFloor, walkFloor } from '../../../src/overworld/dungeon/solver';
import { isStairCell } from '../../../src/overworld/dungeon/stairs';

const DEPTHS = 8;
const SEEDS = 30;

/** A theme draws 240 floors, which takes a while */
const TIMEOUT = 180_000;

/** Fails when a floor's way in or on is not set into a south-facing wall and entered from the floor south of it */
function expectSetIntoWall(floor: Floor, where: string): void {
  const walk = walkFloor(floor);
  // A floor-level theme's puzzle is the whole floor, so the walk crosses it as one link and reaches no cell inside
  const wing = floor.puzzles.some((puzzle) => puzzle.built.room.w === floor.width);

  expect(isStairCell(floor.tiles, floor.width, floor.entry), `${where} entry`).toBe(true);
  if (floor.stairs !== null) {
    expect(isStairCell(floor.tiles, floor.width, floor.stairs), `${where} stairs`).toBe(true);
    // The cell south of the stairs is walked to, and the stairs are reached
    const front = floor.stairs + floor.width;

    if (wing) {
      expect(floor.tiles[front], `${where} front`).toBe(FloorTile.Floor);
    } else {
      expect(walk[front], `${where} front`).toBeGreaterThanOrEqual(0);
      expect(walk[floor.stairs], `${where} reach`).toBeGreaterThanOrEqual(0);
    }
  }
}

describe('stairs set into a wall', () => {
  const themes = [null, ...getPuzzleThemes()];

  for (const theme of themes) {
    it(
      `theme ${theme}: entry and stairs face south and the floor still solves`,
      () => {
        for (let depth = 0; depth < DEPTHS; depth++) {
          for (let seed = 0; seed < SEEDS; seed++) {
            const floor = generateFloor({
              seedKey: `stairs:${seed}`,
              floor: depth,
              kind: 1 + (seed % 3),
              theme,
              foes: [
                { tier: 'room', label: 'one' },
                { tier: 'horde', label: 'two' },
                depth === DEPTHS - 1
                  ? { tier: 'boss', label: 'boss' }
                  : { tier: 'guard', label: 'guard' },
              ],
            });
            const where = `theme ${theme} depth ${depth} seed ${seed}`;

            expectSetIntoWall(floor, where);
            expect(checkFloor(floor).ok, where).toBe(true);
          }
        }
      },
      TIMEOUT,
    );
  }

  it('holds on a ladder floor, a guard in front of the stairs', () => {
    for (let depth = 0; depth < DEPTHS; depth++) {
      const floor = ladderFloor({
        seedKey: 'stairs:ladder',
        floor: depth,
        kind: 3,
        theme: null,
        foes: [{ tier: depth === DEPTHS - 1 ? 'boss' : 'guard', label: 'end' }],
      });

      expectSetIntoWall(floor, `ladder depth ${depth}`);
      expect(checkFloor(floor).ok).toBe(true);
    }
  });
});
