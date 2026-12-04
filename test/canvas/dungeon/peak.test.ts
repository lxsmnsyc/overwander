import { beforeAll, describe, expect, it } from 'vitest';
import registerGameData from '../../../src/data/index';
import { LEGEND_FLOOR } from '../../../src/data/overworld/dungeon-summit';
import { isRock } from '../../../src/canvas/dungeon/look';
import readPeakLevels from '../../../src/canvas/dungeon/peak';
import { DungeonKind, asDungeonRunRecord, getDungeonKey } from '../../../src/model/dungeon-record';
import { readApproachLevels } from '../../../src/overworld/dungeon/approach';
import { drawRunFloor } from '../../../src/overworld/dungeon/run-floor';

/**
 * The Summit's last floor stands on a mountain: the legend's hall is the peak, and the rock
 * round it falls away in terraces settled as the world's ground is, never a step one cell wide
 */

beforeAll(() => {
  registerGameData();
});

function drawLegendFloor(): ReturnType<typeof drawRunFloor> {
  return drawRunFloor({
    ...asDungeonRunRecord({
      id: 'run-a',
      ref: {
        kind: DungeonKind.Summit,
        key: getDungeonKey(1, DungeonKind.Summit, 0, 4, -2, 7),
        cell: 7,
        windowAt: 10800000,
      },
      floor: LEGEND_FLOOR,
      status: 'active',
      party: ['a'],
    }),
    seedKey: 'peak-a',
  });
}

describe('the mountain under the Summit', () => {
  it('stands the last hall highest, with every cell of rock round it lower', () => {
    const floor = drawLegendFloor();
    const climb = readApproachLevels(floor);
    const levels = readPeakLevels(floor, climb);
    let top = Number.NEGATIVE_INFINITY;

    expect(levels).not.toBeNull();
    for (const one of climb) {
      top = Math.max(top, one);
    }
    for (let y = -8; y < floor.height + 8; y++) {
      for (let x = -8; x < floor.width + 8; x++) {
        if (isRock(floor, x, y)) {
          expect(levels?.(x, y), `${x},${y}`).toBeLessThan(top);
        }
      }
    }
  });

  it('falls away from the peak, far lower at the edge of the board than beside the hall', () => {
    const floor = drawLegendFloor();
    const levels = readPeakLevels(floor, readApproachLevels(floor));
    const middle = Math.floor(floor.width / 2);

    expect(levels?.(middle, -12) ?? 0).toBeLessThan((levels?.(middle, -1) ?? 0) - 3);
  });

  it('settles every terrace at least two cells wide', () => {
    const floor = drawLegendFloor();
    const levels = readPeakLevels(floor, readApproachLevels(floor));
    const at = (x: number, y: number): number => levels?.(x, y) ?? 0;

    for (let y = -6; y < floor.height + 6; y++) {
      for (let x = -6; x < floor.width + 6; x++) {
        // Some 2x2 block holding the cell stands at least as high as it does
        let broad = false;

        for (const [ox, oy] of [
          [0, 0],
          [-1, 0],
          [0, -1],
          [-1, -1],
        ]) {
          broad ||=
            Math.min(
              at(x + ox, y + oy),
              at(x + ox + 1, y + oy),
              at(x + ox, y + oy + 1),
              at(x + ox + 1, y + oy + 1),
            ) >= at(x, y);
        }
        expect(broad, `${x},${y}`).toBe(true);
      }
    }
  });

  it('leaves a flat cell under every slope before the next one falls', () => {
    const floor = drawLegendFloor();
    const levels = readPeakLevels(floor, readApproachLevels(floor));
    const at = (x: number, y: number): number => levels?.(x, y) ?? 0;

    for (let y = -10; y < floor.height + 10; y++) {
      for (let x = -10; x < floor.width + 10; x++) {
        if (!isRock(floor, x, y)) {
          continue;
        }
        // No cell within two king's moves stands more than a level over a cell of rock
        let highest = Number.NEGATIVE_INFINITY;

        for (let dy = -2; dy <= 2; dy++) {
          for (let dx = -2; dx <= 2; dx++) {
            highest = Math.max(highest, at(x + dx, y + dy));
          }
        }
        expect(highest - at(x, y), `${x},${y}`).toBeLessThanOrEqual(1);
      }
    }
  });
});
