import type { CellMark } from '../../overworld/board/ground';
import type Biome from '../../data/ids/biome';
import { isOpenSea } from '../../data/ids/biome';
import type { Around, Terrain, TerrainTiles, Tone } from './terrain-tiles';
import { around, enclosed, turned } from './terrain-tiles';

/**
 * One cell of ground, built up in the order the ground is laid.
 *
 * Water everywhere first, the deep in the middle of a wide water, the
 * ground over it, the shore where the two meet, paving, the cliff, and
 * last the blend where one country meets the next. A cell is a handful
 * of layers at most and one tile at least, so it is composed
 * once into a 16x16 and kept: a board redrawn every frame asks for the
 * same few hundred cells over and over, and two cells alike ask for
 * the same picture.
 *
 * A step up is drawn here as well, where the caller knows the levels:
 * the edge tile of the higher ground is the cliff, and the laid-back
 * board only tilts that tile down to the ground below.
 *
 * The board draws it laid back under the camera and the terrain demo
 * draws it flat, which is why the composing lives here rather than in
 * either of them.
 */

/** What a cell of the world is, as far as the ground is concerned. */
export interface CellLook {
  biome: (x: number, y: number) => Biome;
  role: (x: number, y: number) => 'ground' | 'water' | 'wall';
  /** Whether a town's street or a building's plot is paved over it. */
  paved: (x: number, y: number) => boolean;
  /** Whether a route or a town's open ground is worn to a trail here, where the caller knows. */
  trail?: (x: number, y: number) => boolean;
  /** How high the ground stands, where the caller knows. */
  level?: (x: number, y: number) => number;
  /** Whether a way through a step runs here, where the caller knows. */
  seam?: (x: number, y: number) => boolean;
  /** Whether nothing is drawn here but a cliff and the ground under it: a cave's rock. */
  bare?: (x: number, y: number) => boolean;
  /** Whether a wall cell stands upright: flat at its height, its faces drawn apart from its tile */
  upright?: (x: number, y: number) => boolean;
  /** A mark on the south face of an upright wall, painted on the face rather than the tile */
  faceMark?: (x: number, y: number) => CellMark | null;
  /** Whether a cell of rock inside a wall draws its top all the same, to roof a flight running through it */
  covered?: (x: number, y: number) => boolean;
  /** How low the ground lies at a cell's top left corner, in levels, where the lowest of four is not it. */
  corner?: (x: number, y: number) => number | null;
  /**
   * A mark laid into the ground itself, over every layer of the cell,
   * where the caller has one: a dungeon's hole, switch or floor barrier.
   * Part of the floor, so walls and anything standing are drawn over it
   */
  mark?: (x: number, y: number, standing: boolean) => CellMark | null;
}

/** One tile to draw, and what to stand its rim in. */
interface Lay {
  terrain: Terrain;
  near: Around | null;
  over: Tone | null;
  whole: boolean;
  /** Which step laid it, so a caller can stop partway. */
  step: number;
  /** How many quarters the art was picked turned, and is drawn turned back by */
  spin?: number;
  /** Whether it is the side face of a wall, cut to the rock rows of the tile */
  rock?: boolean;
  /** Whether it is the corner cell where two walls meet, which has no mark of the face's in its middle */
  joint?: boolean;
  /** Whether it is the plateau's lip, laid on the top above a slope (`Terrain.lip`) */
  lip?: boolean;
  /**
   * The half of the cell it covers, named by the corner it holds off the diagonal: the
   * triangle of every corner but the opposite one. A joint is mitred, a half for each wall
   */
  half?: Corner;
}

/** A corner of a cell. */
type Corner = 'nw' | 'ne' | 'sw' | 'se';

/**
 * By the low corner of a joint, its two halves: the corner each holds off the diagonal,
 * and the side its wall falls toward. The half by the side wall falls the way the
 * wall that runs across does, and the half by the cross wall the way the side wall does
 */
const MITRE: Record<Corner, readonly (readonly [Corner, 'n' | 's' | 'e' | 'w'])[]> = {
  se: [
    ['ne', 's'],
    ['sw', 'e'],
  ],
  sw: [
    ['nw', 's'],
    ['se', 'w'],
  ],
  ne: [
    ['se', 'n'],
    ['nw', 'e'],
  ],
  nw: [
    ['sw', 'n'],
    ['ne', 'w'],
  ],
};

/** Each corner as [across, down] in the cell, in pixels once scaled by the cell's size. */
const CORNER_SPOT: Record<Corner, [number, number]> = {
  nw: [0, 0],
  ne: [1, 0],
  sw: [0, 1],
  se: [1, 1],
};

/**
 * By the corner between the two low sides of an outside corner, its two halves: each
 * holds the far end of one low side and falls the way that side does
 */
const OUTSIDE: Record<Corner, readonly (readonly [Corner, 'n' | 's' | 'e' | 'w'])[]> = {
  se: [
    ['sw', 's'],
    ['ne', 'e'],
  ],
  sw: [
    ['se', 's'],
    ['nw', 'w'],
  ],
  ne: [
    ['nw', 'n'],
    ['se', 'e'],
  ],
  nw: [
    ['ne', 'n'],
    ['sw', 'w'],
  ],
};

const OPPOSITE: Record<Corner, Corner> = { nw: 'se', ne: 'sw', sw: 'ne', se: 'nw' };

/** The neighbourhood an upright wall's face is drawn for: rock all round but under it */
export const UPRIGHT_FACE: Around = {
  n: true,
  s: false,
  e: true,
  w: true,
  nw: true,
  ne: true,
  sw: true,
  se: true,
};

/**
 * Each side of an upright wall cell: the step to the cell beside it, the two top corners of
 * the face as [across, down] in the cell, left to right as seen from outside, and the corners
 * of the cell beside that meet them (far left, far right, near right, near left)
 */
export const UPRIGHT_SIDES = [
  // South, toward the camera: left to right runs west to east
  { dx: 0, dz: 1, from: [0, 1], to: [1, 1], below: [0, 1] },
  // North: seen from the north, left to right runs east to west
  { dx: 0, dz: -1, from: [1, 0], to: [0, 0], below: [2, 3] },
  // East: seen from the east, left to right runs south to north
  { dx: 1, dz: 0, from: [1, 1], to: [1, 0], below: [3, 0] },
  // West: seen from the west, left to right runs north to south
  { dx: -1, dz: 0, from: [0, 0], to: [0, 1], below: [1, 2] },
] as const;

/** Each quarter the camera is turned by, the step from a cell toward the camera, as [x, y] */
const TOWARD_CAMERA = [
  [0, 1],
  [1, 0],
  [0, -1],
  [-1, 0],
] as const;

/** How high a wall cut away for the camera still stands, in levels: a rim the floor's edge is drawn on */
export const CUT_RIM = 0.15;

/**
 * How much higher than its level an upright wall stands, in levels. The camera's tilt
 * shortens a standing face, and two levels read as two tiles on screen. The face's art is
 * stretched over the whole height
 */
export const UPRIGHT_EXTRA = 1;

/** How far a cut runs through solid rock away from the camera before it gives up, in cells */
const CUT_REACH = 16;

/**
 * How high an upright wall stands, in levels. A wall that would hide the ground behind it
 * from the camera is cut down to a rim, as a built place's near wall is in the mainline
 * games: the ground straight behind it is lower, or the rock behind it is cut too and the
 * wall does not face the camera over lower ground of its own. `turns` is how far round the
 * camera has been walked, in quarters, and `kept` holds the answers for one build
 */
export function readWallLevel(
  level: (x: number, y: number) => number,
  upright: (x: number, y: number) => boolean,
  x: number,
  y: number,
  turns: number,
  kept: Map<number, boolean>,
): number {
  const here = level(x, y);

  if (!upright(x, y)) {
    return here;
  }
  return isCutAway(level, upright, x, y, turns, kept, 0)
    ? here - 1 + CUT_RIM
    : here + UPRIGHT_EXTRA;
}

function isCutAway(
  level: (x: number, y: number) => number,
  upright: (x: number, y: number) => boolean,
  x: number,
  y: number,
  turns: number,
  kept: Map<number, boolean>,
  depth: number,
): boolean {
  // Answers are kept by cell, packed into one number for the map
  const key = (y + 0x8000) * 0x10000 + (x + 0x8000);
  const known = kept.get(key);

  if (known != null) {
    return known;
  }

  const [tx, ty] = TOWARD_CAMERA[((turns % 4) + 4) % 4];
  const here = level(x, y);
  const ax = x - tx;
  const ay = y - ty;
  let cut = false;

  // Lower ground straight behind the wall: the wall would hide it
  if (!upright(ax, ay) && level(ax, ay) < here) {
    cut = true;
  } else if (depth < CUT_REACH && upright(ax, ay) && level(ax, ay) === here) {
    // Rock behind a cut wall is cut too, unless the wall faces the camera over lower ground
    const facing = !upright(x + tx, y + ty) && level(x + tx, y + ty) < here;

    cut = !facing && isCutAway(level, upright, ax, ay, turns, kept, depth + 1);
  }
  kept.set(key, cut);
  return cut;
}

/**
 * Whether a cell stands over ground more than a level below it, on any side or corner. A
 * slope falling that far would stretch one tile over every level of it, so a tall cell stands
 * flat at its height as an upright wall does, and its faces are a tile for each level
 */
export function isTall(level: (x: number, y: number) => number, x: number, y: number): boolean {
  const here = level(x, y);

  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (level(x + dx, y + dy) < here - 1) {
        return true;
      }
    }
  }
  return false;
}

/**
 * The height each tile of a face stands for: one level. A face taller than that is drawn as
 * a stack of tiles, one per level from its top down, and the last is cut short where the
 * face ends. Each piece is the top and foot of one tile, as heights, and how much of the
 * tile's height it shows at each end of its foot
 */
export function stackFace(
  top: number,
  lowFrom: number,
  lowTo: number,
  step: number,
): { top: number; from: number; to: number; showFrom: number; showTo: number }[] {
  const pieces: { top: number; from: number; to: number; showFrom: number; showTo: number }[] = [];

  for (let high = top; high > Math.min(lowFrom, lowTo) + step * 0.01; high -= step) {
    const from = Math.max(lowFrom, high - step);
    const to = Math.max(lowTo, high - step);

    if (from >= high && to >= high) {
      continue;
    }
    pieces.push({
      top: high,
      from,
      to,
      showFrom: (high - from) / step,
      showTo: (high - to) / step,
    });
  }
  return pieces;
}

/**
 * Whether an upright wall's face may drop to the cell beside it: the ground, or a wall whose
 * top is drawn because ground lies lower round it. Solid rock inside a wall draws nothing,
 * so a face dropping into it would stand alone in the dark
 */
export function isFaceShown(
  level: (x: number, y: number) => number,
  upright: (x: number, y: number) => boolean,
  x: number,
  y: number,
): boolean {
  if (!upright(x, y)) {
    return true;
  }

  const here = level(x, y);

  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (level(x + dx, y + dy) < here) {
        return true;
      }
    }
  }
  return false;
}

const faces = new Map<string, HTMLCanvasElement>();

/**
 * The art an upright wall's face is drawn with: the look's face, and a mark painted on it
 * where the face has one, with the window the mark cuts made clear
 */
export function composeFace(face: Terrain, mark: CellMark | null): HTMLCanvasElement {
  const art = face.wall(UPRIGHT_FACE, null);

  if (mark == null) {
    return art;
  }

  const key = `${face.name}|${mark.key}`;
  const known = faces.get(key);

  if (known != null) {
    return known;
  }

  const made = document.createElement('canvas');

  made.width = art.width;
  made.height = art.height;

  const context = made.getContext('2d');

  if (context == null) {
    return art;
  }
  context.imageSmoothingEnabled = false;
  context.drawImage(art, 0, 0);
  context.drawImage(mark.art, 0, 0);
  if (mark.cut != null) {
    context.globalCompositeOperation = 'destination-out';
    context.drawImage(mark.cut, 0, 0);
  }
  faces.set(key, made);
  return made;
}

/** The steps, in the order the ground is laid. */
export const STEPS = ['water', 'deep', 'ground', 'shore', 'paving', 'cliffs', 'blends'] as const;

function stepOf(name: (typeof STEPS)[number]): number {
  return STEPS.indexOf(name);
}

/**
 * The one step that follows the camera: the edge between water and
 * ground. Its art hangs a shore from one corner of the tile, so it
 * reads wrong from some angles unless it is picked in the camera's
 * frame and laid back again. Everything else keeps the world's own way
 * round, so walking the camera about leaves the country where it is
 */
const SHORE = stepOf('shore');

/** One cell of ground, in pixels. */
const SIZE = 16;

/** How many composed cells are kept before the oldest are dropped. */
const KEPT = 4096;

const made = new Map<string, HTMLCanvasElement>();

function keyOf(lays: Lay[]): string {
  const parts: string[] = [];

  for (const one of lays) {
    const near = one.near;
    const mask =
      near == null
        ? 'f'
        : `${near.n ? 1 : 0}${near.e ? 1 : 0}${near.s ? 1 : 0}${near.w ? 1 : 0}` +
          `${near.nw ? 1 : 0}${near.ne ? 1 : 0}${near.sw ? 1 : 0}${near.se ? 1 : 0}`;

    parts.push(
      `${one.terrain.name}:${mask}:${one.whole ? 'w' : 'q'}${one.rock === true ? 'r' : ''}${one.lip === true ? 'l' : ''}${one.joint === true ? 'j' : ''}${one.half ?? ''}:${one.over == null ? '' : one.over.join(',')}:${one.spin ?? 0}`,
    );
  }
  return parts.join('|');
}

/** The eight neighbours, for the shore test. */
const ROUND: [number, number][] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
];

/**
 * The side of a cell each quarter turn brings round to the south, by turn: the side a slope
 * falls toward when `downhill` gives that turn
 */
const SIDES: [number, number][] = [
  [0, 1],
  [1, 0],
  [0, -1],
  [-1, 0],
];

/**
 * How many quarters a cliff's neighbourhood is turned so its low side
 * reads as south, which picks from the bottom row of the ring, or the
 * bottom of the inside corner where only a diagonal is low
 */
function downhill(near: Around): number {
  for (let spin = 0; spin < 4; spin += 1) {
    if (!turned(near, spin).s) {
      return spin;
    }
  }
  for (let spin = 0; spin < 4; spin += 1) {
    const one = turned(near, spin);

    if (!one.se || !one.sw) {
      return spin;
    }
  }
  return 0;
}

/**
 * The two halves of a wall cell where two walls meet, or null where it is not such a cell.
 * An inside corner has rock on all four sides and one corner low; an outside corner has
 * two sides low that meet at a corner. Each half carries on the wall beside it
 */
function findMitre(near: Around): { corner: Corner; spin: number; near: Around }[] | null {
  // Which corner the mitre is named by: the low one inside, the one between the two low sides outside
  let pairs: readonly (readonly [Corner, 'n' | 's' | 'e' | 'w'])[] | null = null;

  if (near.n && near.s && near.e && near.w) {
    for (const corner of ['nw', 'ne', 'sw', 'se'] as const) {
      if (!near[corner]) {
        pairs = MITRE[corner];
      }
    }
  } else if (near.n !== near.s && near.e !== near.w) {
    pairs = OUTSIDE[`${near.n ? 's' : 'n'}${near.e ? 'w' : 'e'}` as const];
  }
  if (pairs == null) {
    return null;
  }
  const halves: { corner: Corner; spin: number; near: Around }[] = [];

  // Each half holds a corner off the diagonal, and falls the way the wall on its side does
  for (const [corner, fall] of pairs) {
    const slope: Around = {
      n: true,
      s: true,
      e: true,
      w: true,
      nw: true,
      ne: true,
      sw: true,
      se: true,
    };

    slope[fall] = false;
    const spin = downhill(slope);

    halves.push({ corner, spin, near: { ...turned(slope, spin), n: true, s: false } });
  }
  return halves;
}

/**
 * Every tile a cell is made of, in the order they go down. `standing` is
 * the laid-back board, where a cliff tile is tilted down its step: there
 * it always shows the face of the rock, turned to fall the way the step does
 */
export function layersAt(
  pack: TerrainTiles,
  look: CellLook,
  x: number,
  y: number,
  standing = false,
): Lay[] {
  const wet = (cx: number, cy: number): boolean => look.role(cx, cy) === 'water';
  const dry = (cx: number, cy: number): boolean => !wet(cx, cy);
  const groundAt = (cx: number, cy: number): Terrain | null =>
    pack.of(look.biome(cx, cy), 'ground');
  const water = pack.of(look.biome(x, y), 'water');
  const ground = groundAt(x, y);
  const lays: Lay[] = [];

  if (water != null) {
    lays.push({ terrain: water, near: null, over: null, whole: false, step: stepOf('water') });
  }
  // the deep, two cells or more from any shore: the pool darkens toward
  // its middle, and the rim of the deep fades out into the water round it.
  // Water in a country with no deep of its own is shallow, so the rim runs
  // along that border rather than the deep stopping dead against it
  const deep = pack.of(look.biome(x, y), 'deep');
  const open = (cx: number, cy: number): boolean => {
    if (pack.of(look.biome(cx, cy), 'deep') == null || !wet(cx, cy)) {
      return false;
    }
    for (const [dx, dy] of ROUND) {
      if (!wet(cx + dx, cy + dy)) {
        return false;
      }
    }
    return true;
  };

  if (deep != null && open(x, y)) {
    lays.push({
      terrain: deep,
      near: around(x, y, open),
      over: null,
      whole: false,
      step: stepOf('deep'),
    });
  }
  // Under the water beside dry ground as well, but only where the water
  // draws the shore: a pool's rounded edge lets the ground show through.
  // Where the ground draws it instead, as an island does, the water beside
  // it stays water
  let underShore = false;

  if (water?.drawn === true) {
    for (const [dx, dy] of ROUND) {
      if (dry(x + dx, y + dy)) {
        underShore = true;
        break;
      }
    }
  }

  if (ground != null && (dry(x, y) || underShore)) {
    lays.push({ terrain: ground, near: null, over: null, whole: false, step: stepOf('ground') });
  }
  // where the two meet. water with no edge of its own leaves the shore
  // to the ground, which is how a beach was drawn
  if (water != null && ground != null) {
    if (water.drawn && wet(x, y)) {
      const near = around(x, y, wet);

      if (!enclosed(near)) {
        lays.push({ terrain: water, near, over: ground.tone, whole: false, step: SHORE });
      }
    } else if (!water.drawn && dry(x, y)) {
      const near = around(x, y, dry);

      if (!enclosed(near)) {
        // An island's shore is drawn half a tile in from its rim, so it is
        // taken whole: quarters of it meet out of step at every corner
        const island = isOpenSea(look.biome(x, y));

        lays.push({ terrain: ground, near, over: water.tone, whole: island, step: SHORE });
      }
    }
  }
  // An open sea draws no edge of its own, so the dry ground of another
  // country beside it lays the sea's hollow ring, turned like any shore.
  // Not an island: its own ground's rim is its shore already
  if (dry(x, y) && !isOpenSea(look.biome(x, y))) {
    const seas = new Set<Biome>();

    for (const [dx, dy] of ROUND) {
      const biome = look.biome(x + dx, y + dy);

      if (biome !== look.biome(x, y) && wet(x + dx, y + dy) && isOpenSea(biome)) {
        seas.add(biome);
      }
    }
    for (const sea of seas) {
      const ring = pack.of(sea, 'blend');

      if (ring != null) {
        const near = around(x, y, (cx, cy) => dry(cx, cy) || look.biome(cx, cy) !== sea);

        lays.push({ terrain: ring, near, over: null, whole: false, step: SHORE });
      }
    }
  }
  // the road is one thing wherever it runs: its neighbourhood is asked
  // of the paving alone, so crossing a border changes only the ground
  // its rim is painted in
  // a route and a town's open ground are a beaten trail, laid under the
  // paving so a street's rim meets worn earth. Nothing is drawn where a
  // route fords water
  const trailed = (cx: number, cy: number): boolean => look.trail?.(cx, cy) === true && dry(cx, cy);

  if (trailed(x, y)) {
    const trail = pack.of(look.biome(x, y), 'trail');

    if (trail != null) {
      lays.push({
        terrain: trail,
        near: around(x, y, (cx, cy) => trailed(cx, cy) || look.paved(cx, cy)),
        over: null,
        whole: false,
        step: stepOf('paving'),
      });
    }
  }
  if (look.paved(x, y)) {
    const road = pack.of(look.biome(x, y), 'paving');

    if (road != null) {
      lays.push({
        terrain: road,
        near: around(x, y, (cx, cy) => look.paved(cx, cy)),
        over: ground?.tone ?? null,
        whole: false,
        step: stepOf('paving'),
      });
    }
  }
  const bare = look.bare?.(x, y) === true;
  // the cliff, on the edge tile of the higher ground: the ring picked
  // for what stands at least as high around it. Not where a fall or a
  // road runs through the step, since those are the way down it
  const level = look.level;
  let cliff = false;

  if (level != null && dry(x, y) && look.seam?.(x, y) !== true) {
    const here = level(x, y);
    const near = around(x, y, (cx, cy) => level(cx, cy) >= here);
    const face = pack.of(look.biome(x, y), 'face');
    // A built wall stands upright, and so does a cell over ground more than a level below
    const upright = look.upright?.(x, y) === true || (standing && isTall(level, x, y));
    const covered = look.covered?.(x, y) === true;
    const top = standing && (upright || covered) ? pack.of(look.biome(x, y), 'top') : null;

    // An upright wall's tile is only its top, trimmed on each side that drops away: its faces
    // stand on their own beside it, and nothing of the ground shows under it. A covered cell
    // amid a sloped wall's rock lays its top whole, and its rim keeps the slope
    if (top != null && (upright ? !enclosed(near) || covered : enclosed(near))) {
      cliff = true;
      lays.length = 0;
      lays.push({ terrain: top, near, over: null, whole: true, step: stepOf('cliffs') });
    } else if (face != null && !enclosed(near)) {
      // The side of a wall on the laid-back board shows rock from top to bottom: the
      // grass lip, sand rim or snow cap of the tile belongs to the wall's top edge
      const rock = standing && look.role(x, y) === 'wall';
      // A wall's face is always turned to fall the way the wall does, upright art or not:
      // the quad slopes down its low side, and courses of rock run across that slope
      const spin = standing && (rock || !face.upright) ? downhill(near) : 0;
      const turnedNear = turned(near, spin);

      cliff = true;
      // A wall stands on no ground: the corners of its tile are rounded, and the
      // ground under or painted into them would show as a patch of floor
      if (rock) {
        lays.length = 0;
      }
      // Where two walls meet, inside or outside, the cell is mitred on a diagonal, and each
      // half carries on the face of the wall beside it, turned to fall the way that wall does
      const mitre = rock ? findMitre(near) : null;

      if (mitre == null) {
        lays.push({
          terrain: face,
          // A wall's face is always the tile's bottom row, whatever the diagonals say
          near: rock ? { ...turnedNear, n: true, s: false } : turnedNear,
          over: rock ? null : (ground?.tone ?? null),
          whole: true,
          step: stepOf('cliffs'),
          spin,
          // On the laid-back board the slope is rock alone: its lip lies on the top above it
          rock: standing,
        });
      } else {
        // The first half is laid whole and the second cut over it, so no seam shows on the diagonal
        for (const [index, half] of mitre.entries()) {
          lays.push({
            terrain: face,
            near: half.near,
            over: null,
            whole: true,
            step: stepOf('cliffs'),
            spin: half.spin,
            rock,
            joint: true,
            half: index === 0 ? undefined : half.corner,
          });
        }
      }
    }
  }
  // The lip of a slope beside this top, laid along the edge they share: the slope's own art
  // is rock alone on the laid-back board, and the lip belongs to the top it falls from
  if (standing && level != null && !cliff && dry(x, y) && look.seam?.(x, y) !== true) {
    const here = level(x, y);

    for (const [spin, [dx, dy]] of SIDES.entries()) {
      const bx = x + dx;
      const by = y + dy;

      if (level(bx, by) !== here || !dry(bx, by) || look.seam?.(bx, by) === true) {
        continue;
      }

      const beside = around(bx, by, (cx, cy) => level(cx, cy) >= here);
      const face = pack.of(look.biome(bx, by), 'face');

      if (face != null && !enclosed(beside) && downhill(beside) === spin) {
        lays.push({
          terrain: face,
          near: null,
          over: null,
          whole: true,
          step: stepOf('cliffs'),
          spin,
          lip: true,
        });
      }
    }
  }
  // Bare rock keeps its ground only under a cliff, which the art's gaps show through
  if (bare && !cliff) {
    lays.length = 0;
  }
  // and last the blend where one country meets the next: the ring of the
  // country that sorts lower, in its own ground, laid over this cell so
  // one side fades into the other. Only one side draws it, and never over
  // paving or a cliff: a road crossing a border is one road, and the rock
  // of a cliff is its own edge already. Land blends into land, and an open
  // sea's ring is its own water, so a sea blends into the sea beside it
  const kind = (cx: number, cy: number): 'land' | 'sea' | null => {
    if (dry(cx, cy)) {
      return 'land';
    }
    return isOpenSea(look.biome(cx, cy)) ? 'sea' : null;
  };
  const mine = kind(x, y);

  if (ground != null && mine != null && !bare && !look.paved(x, y) && !trailed(x, y) && !cliff) {
    const beside = new Map<string, Biome>();

    for (const [dx, dy] of ROUND) {
      const other = groundAt(x + dx, y + dy);

      // A sea's ring is water, so dry ground never takes one: an island or a
      // cave floor meeting another sea changes country without a blend
      const watery = mine === 'land' && isOpenSea(look.biome(x + dx, y + dy));

      if (other != null && !watery && other.name < ground.name && kind(x + dx, y + dy) === mine) {
        beside.set(other.name, look.biome(x + dx, y + dy));
      }
    }
    for (const name of [...beside.keys()].toSorted()) {
      const biome = beside.get(name);
      const blend = biome == null ? null : pack.of(biome, 'blend');
      const near = around(
        x,
        y,
        (cx, cy) => kind(cx, cy) !== mine || groundAt(cx, cy)?.name !== name,
      );

      if (blend != null && !enclosed(near)) {
        lays.push({ terrain: blend, near, over: null, whole: false, step: stepOf('blends') });
      }
    }
  }
  return lays;
}

/** The cell, composed and kept. */
export default function terrainCell(
  pack: TerrainTiles,
  look: CellLook,
  x: number,
  y: number,
  upto = STEPS.length - 1,
  turns = 0,
  standing = false,
): HTMLCanvasElement | null {
  const lays: Lay[] = [];
  let shore = false;

  for (const one of layersAt(pack, look, x, y, standing)) {
    if (one.step <= upto) {
      lays.push(one);
      shore ||= one.step === SHORE;
    }
  }
  const mark = look.mark?.(x, y, standing) ?? null;

  if (lays.length === 0) {
    return null;
  }
  // Nothing but a shore cares which way the camera is: a cell without
  // one is the same picture from every side, and keeping one copy of
  // it rather than four is most of what the cache holds
  const spun = shore ? ((turns % 4) + 4) % 4 : 0;
  const turnedLays: Lay[] = [];

  for (const one of lays) {
    turnedLays.push(
      one.near == null || one.step !== SHORE
        ? one
        : { ...one, near: turned(one.near, spun), spin: spun },
    );
  }
  const key = `${spun}|${keyOf(turnedLays)}${mark == null ? '' : `|mark:${mark.key}`}`;
  const known = made.get(key);

  if (known != null) {
    return known;
  }
  const canvas = document.createElement('canvas');

  canvas.width = SIZE;
  canvas.height = SIZE;

  const context = canvas.getContext('2d');

  if (context == null) {
    return null;
  }
  for (const one of turnedLays) {
    let art: HTMLCanvasElement;
    if (one.lip === true) {
      art = one.terrain.lip();
    } else if (one.near == null) {
      art = one.terrain.fill();
    } else if (one.joint === true) {
      art = one.terrain.joint(one.near, one.over);
    } else if (one.rock === true) {
      art = one.terrain.wall(one.near, one.over);
    } else {
      art = one.terrain.tile(one.near, one.over, one.whole);
    }

    // A half of a mitred joint is cut to its triangle: every corner of the cell but the opposite one
    if (one.half != null) {
      const skipped = OPPOSITE[one.half];

      context.save();
      context.beginPath();
      for (const [corner, [cx, cy]] of Object.entries(CORNER_SPOT)) {
        if (corner !== skipped) {
          context.lineTo(cx * SIZE, cy * SIZE);
        }
      }
      context.closePath();
      context.clip();
    }
    // Laid back by the quarter it was picked in, so a shore's rim lands on
    // the side the water actually is and a cliff's face on the low side
    if ((one.spin ?? 0) === 0) {
      context.drawImage(art, 0, 0);
    } else {
      context.save();
      context.translate(SIZE / 2, SIZE / 2);
      context.rotate((-(one.spin ?? 0) * Math.PI) / 2);
      context.drawImage(art, -SIZE / 2, -SIZE / 2);
      context.restore();
    }
    if (one.half != null) {
      context.restore();
    }
  }
  if (mark != null) {
    context.drawImage(mark.art, 0, 0);
    if (mark.cut != null) {
      context.globalCompositeOperation = 'destination-out';
      context.drawImage(mark.cut, 0, 0);
      context.globalCompositeOperation = 'source-over';
    }
  }
  if (made.size >= KEPT) {
    made.clear();
  }
  made.set(key, canvas);
  return canvas;
}
