import SimplexNoise from '../../core/simplex';
import { settleLevel } from '../../overworld/terrain/terrace';
import type { Floor } from '../../overworld/dungeon/floor';
import { isRock } from './look';

/**
 * The mountain a climb under the open sky stands on, stood up the way the world's ground is:
 * a height field cut into levels, then settled so no step is one cell wide (`settleLevel`).
 * The field is highest at the last hall, which is the peak, and falls away from it on every
 * side, roughened by noise so its terraces are not rings drawn round a box. Lower down, the
 * rock beside a flight keeps to a level over the steps, the snowfield the climb starts in.
 */

/** How many cells the mountain runs out for each level it falls */
const FALL = 2;

/** How far the noise lifts or sinks the ground, in levels, and how wide its swells are, in cells */
const ROUGH = 1.2;
const SWELL = 5;

/** Which field of the noise the mountain is read from */
const PEAK_SALT = 0x5ea7;

const noise = new SimplexNoise(0, PEAK_SALT);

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
      // Out from the peak's box, a level down for every `FALL` cells, swelling with the noise,
      // and never as high as the peak itself
      const dx = Math.max(peak.left - x, x - peak.right, 0);
      const dy = Math.max(peak.top - y, y - peak.bottom, 0);
      const away = Math.hypot(dx, dy);
      const field = peak.level - 1 - (away - 1) / FALL + ROUGH * noise.noise(x / SWELL, y / SWELL);
      const mountain = Math.min(peak.level - 1, Math.floor(field));

      // Beside a flight lower down the rock stands a level over the steps, as it always has
      level = Math.min(level + 1, mountain);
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
