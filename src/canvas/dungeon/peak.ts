import { holdToSkirt, settleLevel } from '../../overworld/terrain/terrace';
import type { Floor } from '../../overworld/dungeon/floor';
import { isRock } from './look';

/**
 * The mountain a climb under the open sky stands on, stood up the way the world's ground is
 * round a town on a slope. The last hall is the levelled ground and the rock round it is its
 * skirt (`holdToSkirt`): one level lower for each king's move out, until the ground the climb
 * stands on catches up, then settled so no step is one cell wide (`settleLevel`). The hall is
 * the highest ground, so it is the peak, on a stack of single cliffs down to the climb.
 */

/** The walkable cells at a climb's highest level, as the box they fill */
interface Peak {
  left: number;
  right: number;
  top: number;
  bottom: number;
  level: number;
}

function findPeak(floor: Floor, climb: Int16Array): Peak | null {
  let level = Number.NEGATIVE_INFINITY;

  for (const one of climb) {
    level = Math.max(level, one);
  }

  const peak: Peak = { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity, level };

  for (let y = 0; y < floor.height; y++) {
    if (climb[y] !== level) {
      continue;
    }
    for (let x = 0; x < floor.width; x++) {
      if (!isRock(floor, x, y)) {
        peak.left = Math.min(peak.left, x);
        peak.right = Math.max(peak.right, x);
        peak.top = Math.min(peak.top, y);
        peak.bottom = Math.max(peak.bottom, y);
      }
    }
  }
  return peak.left > peak.right ? null : peak;
}

const kept = new WeakMap<Floor, (x: number, y: number) => number>();

/**
 * How high each cell of a climb's floor stands, in levels, by floor cell: a walkable cell at
 * its row's level, and rock on the mountain under it. Null for a floor with no peak
 */
export default function readPeakLevels(
  floor: Floor,
  climb: Int16Array,
): ((x: number, y: number) => number) | null {
  const known = kept.get(floor);

  if (known != null) {
    return known;
  }

  const peak = findPeak(floor, climb);

  if (peak == null) {
    return null;
  }

  const rowLevel = (y: number): number => climb[Math.min(Math.max(y, 0), floor.height - 1)];
  const raws = new Map<number, number>();
  const settled = new Map<number, number>();
  const keyOf = (x: number, y: number): number => (y + 0x8000) * 0x10000 + (x + 0x8000);

  // The field's level at a cell, before the 2x2 rule
  const raw = (x: number, y: number): number => {
    const key = keyOf(x, y);
    const had = raws.get(key);

    if (had != null) {
      return had;
    }

    let level = rowLevel(y);

    if (isRock(floor, x, y)) {
      // Rock beside a flight lower down stands a level over its steps, as on any climb; the
      // rows of the hall and past it have no flight, so their rock lies at the climb's foot
      const natural = level < peak.level ? level + 1 : 0;
      // King's moves out from the hall, as a town's skirt counts them
      const give = Math.max(peak.left - x, x - peak.right, peak.top - y, y - peak.bottom, 1);

      // Held to the hall's skirt, and never as high as the hall
      level = Math.min(peak.level - 1, holdToSkirt(natural, peak.level, give));
    }
    raws.set(key, level);
    return level;
  };

  const read = (x: number, y: number): number => {
    if (!isRock(floor, x, y)) {
      return rowLevel(y);
    }

    const key = keyOf(x, y);
    const had = settled.get(key);

    if (had != null) {
      return had;
    }

    const level = settleLevel(raw, x, y);

    settled.set(key, level);
    return level;
  };

  kept.set(floor, read);
  return read;
}
