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
const FALL = 3;

/**
 * How many rows of a flight climb one level on the mountain. The mountain falls no faster than
 * a level every two cells, which leaves a flat cell under each slope; a flight climbing faster
 * runs down a cutting, and its foot stands in a pit walled by cliffs stacked level on level
 */
const FLIGHT_ROWS = 2;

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

  // A row's level on the mountain, the climb taken at the mountain's own pace
  const rowLevel = (y: number): number =>
    climb[Math.min(Math.max(y, 0), floor.height - 1)] / FLIGHT_ROWS;
  const top = peak.level / FLIGHT_ROWS;
  const raws = new Map<number, number>();
  const settled = new Map<number, number>();
  const keyOf = (x: number, y: number): number => (y + 0x8000) * 0x10000 + (x + 0x8000);

  // How far a cell stands across its row from the row's walkable cells, in cells: a row with
  // none is as far as the mountain reaches
  const findAcross = (x: number, y: number): number => {
    const row = Math.min(Math.max(y, 0), floor.height - 1);
    let left = Number.POSITIVE_INFINITY;
    let right = Number.NEGATIVE_INFINITY;

    for (let cx = 0; cx < floor.width; cx++) {
      if (!isRock(floor, cx, row)) {
        left = Math.min(left, cx);
        right = Math.max(right, cx);
      }
    }
    if (left > right) {
      return Number.POSITIVE_INFINITY;
    }
    return Math.max(left - x, x - right, 0) + Math.abs(y - row);
  };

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
      const field = top - 1 - (away - 1) / FALL + ROUGH * noise.noise(x / SWELL, y / SWELL);
      const mountain = Math.min(top - 1, Math.floor(field));

      // Beside the steps or a room lower down the rock stands level with them, and climbs a
      // level for every two cells it stands away, until the mountain is lower
      const across = findAcross(x, y);

      level = Math.min(Math.ceil(level) + Math.floor(across / 2), mountain);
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

  const ledged = readLedges(floor, read);

  kept.set(floor, ledged);
  return ledged;
}

/** How far past the floor's edge the ledges are worked out, in cells: past all the board shows */
const LEDGE_PAD = 32;

/** The most rounds of cutting and lifting the ledges take, past which what stands is kept */
const LEDGE_ROUNDS = 64;

/** The cells of a 2x2 block, as offsets from its top left */
const BLOCKS: [number, number][] = [
  [0, 0],
  [1, 0],
  [0, 1],
  [1, 1],
];

/**
 * Rock cut back so every slope falls one level onto a flat cell before the next one: no cell
 * stands more than a level over another within two king's moves of it, as the world's own
 * ground does. Two terraces against each other would make one slope fall two levels, and its
 * tile would stretch over both. The walkable cells keep their level, so rock is first cut
 * down to a level over the lowest cell near it, then the rock right under a walkable cell is
 * lifted back to within a level of it
 */
function readLedges(
  floor: Floor,
  settled: (x: number, y: number) => number,
): (x: number, y: number) => number {
  const wide = floor.width + LEDGE_PAD * 2;
  const tall = floor.height + LEDGE_PAD * 2;
  const levels = new Float64Array(wide * tall);
  const rock = new Uint8Array(wide * tall);

  for (let y = 0; y < tall; y++) {
    for (let x = 0; x < wide; x++) {
      levels[y * wide + x] = settled(x - LEDGE_PAD, y - LEDGE_PAD);
      rock[y * wide + x] = isRock(floor, x - LEDGE_PAD, y - LEDGE_PAD) ? 1 : 0;
    }
  }

  const inside = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < wide && y < tall;

  // Whether some 2x2 block holding a cell has every cell of it on the given side of the
  // cell's level: at least as high, or at most as high. A cell in no such block is a lone
  // bump or a lone dip, a terrace one cell wide
  const isBroad = (x: number, y: number, level: number, side: number): boolean => {
    for (const [ox, oy] of BLOCKS) {
      let whole = true;

      for (const [dx, dy] of BLOCKS) {
        const ax = x - ox + dx;
        const ay = y - oy + dy;

        if (inside(ax, ay) && (levels[ay * wide + ax] - level) * side < 0) {
          whole = false;
          break;
        }
      }
      if (whole) {
        return true;
      }
    }
    return false;
  };

  // The level a cell of rock is cut to (`pass` -1) or lifted to (`pass` 1): within a level of
  // every cell within two moves. The lift answers to every cell, the cut only to rock, and a
  // lone bump comes down a level with the cut
  const findBound = (x: number, y: number, pass: number): number => {
    const at = y * wide + x;
    let bound = levels[at];

    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const other = (y + dy) * wide + x + dx;

        if (!inside(x + dx, y + dy)) {
          continue;
        }
        if (pass < 0 && rock[other] === 1) {
          bound = Math.min(bound, levels[other] + 1);
        } else if (pass > 0) {
          // Rock stands on whole levels, even beside a flight halfway up one
          bound = Math.max(bound, Math.ceil(levels[other] - 1));
        }
      }
    }
    if (pass < 0 && bound === levels[at] && !isBroad(x, y, bound, 1)) {
      bound -= 1;
    }
    return bound;
  };

  // Whether a lone dip of rock may come up a level: no cell within two moves stands under it
  const canFill = (x: number, y: number): boolean => {
    const at = y * wide + x;

    if (rock[at] === 0 || isBroad(x, y, levels[at], -1)) {
      return false;
    }
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        if (inside(x + dx, y + dy) && levels[(y + dy) * wide + x + dx] < levels[at]) {
          return false;
        }
      }
    }
    return true;
  };

  // Rock is cut down first, so the mountain keeps its own shape and the lift only reaches as
  // far as the walkable cells need. Each moves cells one way only, so each settles; the sweeps
  // repeat until it has
  for (const pass of [-1, 1]) {
    for (let round = 0, moved = true; moved && round < LEDGE_ROUNDS; round++) {
      moved = false;
      for (let at = 0; at < levels.length; at++) {
        const bound =
          rock[at] === 0 ? levels[at] : findBound(at % wide, Math.floor(at / wide), pass);

        if (bound !== levels[at]) {
          levels[at] = bound;
          moved = true;
        }
      }
    }
  }

  // Then a pit one cell wide, a terrace one cell wide upside down, comes up a level where it may
  for (let round = 0, moved = true; moved && round < LEDGE_ROUNDS; round++) {
    moved = false;
    for (let at = 0; at < levels.length; at++) {
      if (canFill(at % wide, Math.floor(at / wide))) {
        levels[at] += 1;
        moved = true;
      }
    }
  }

  return (x, y) => {
    const gx = x + LEDGE_PAD;
    const gy = y + LEDGE_PAD;

    return gx >= 0 && gy >= 0 && gx < wide && gy < tall ? levels[gy * wide + gx] : settled(x, y);
  };
}
