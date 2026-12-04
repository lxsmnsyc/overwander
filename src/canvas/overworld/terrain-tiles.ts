import type Biome from '../../data/ids/biome';
import { asNumber, asNumberArray, asRecord, asRecordArray, asString } from '../../model/normalize';
import sheetStamp, { stampedFile } from '../sprites/stamps';
import { spriteUrl } from '../sprites/origin';

/**
 * The ground, drawn from one sheet of thirteen tiles a terrain.
 *
 * A terrain is drawn as a 3x3 patch and a 2x2 corner: a fill, four
 * edges, four outer corners and four inner ones. Every one of the 47
 * neighbourhoods is four quarters of those, each quarter picked by the
 * three cells that touch that corner of the tile. A cliff is taken
 * whole instead, because its rim is most of a tile thick and quarters
 * would cut it in half.
 *
 * The artist drew each patch standing in grass. That rim is cut away
 * in the pack and kept beside it as a **skirt**, a grey of how it was
 * shaded, so it can be painted in whatever the terrain actually stands
 * beside: sand against snow reads as sand against snow, not as sand
 * against a green ghost.
 */

/** Where the pack lives. */
/** The pair the pack is drawn from, and the sheet they are stamped as */
const TERRAIN_SHEET = spriteUrl('/sprites/terrain/biome-tiles');
const SHEET = spriteUrl('/sprites/terrain/biome-tiles.png');
const DATA = spriteUrl('/sprites/terrain/biome-tiles.json');

export type TerrainRole =
  | 'ground'
  | 'wall'
  | 'water'
  | 'paving'
  | 'trail'
  | 'face'
  | 'blend'
  | 'deep'
  /** The top of an upright wall: its rim on every side that drops away, with no face under it */
  | 'top';

/** How many pixels square one tile of the pack is. */
export const TERRAIN_TILE = 16;

const ROLES: TerrainRole[] = ['ground', 'wall', 'water', 'paving', 'trail', 'face', 'blend'];

/** A colour to stand a rim in, as hue, saturation and lightness. */
export type Tone = [hue: number, saturation: number, lightness: number];

/** Which of the eight neighbours are the same terrain. */
export interface Around {
  n: boolean;
  s: boolean;
  e: boolean;
  w: boolean;
  nw: boolean;
  ne: boolean;
  sw: boolean;
  se: boolean;
}

type Rect = [x: number, y: number, width: number, height: number];

export interface Piece {
  from: string;
  tone: Tone;
  fill: Rect;
  art: Rect | null;
  corner: Rect | null;
  skirt: Rect | null;
  cornerSkirt: Rect | null;
}

export interface Entry {
  biome: number;
  role: TerrainRole;
  name: string;
  piece: number;
}

/** Every neighbour the same, which is the tile with no edge on it. */
export const SURROUNDED: Around = {
  n: true,
  s: true,
  e: true,
  w: true,
  nw: true,
  ne: true,
  sw: true,
  se: true,
};

/** Where each quarter of a tile is read from, by its corner. */
const QUARTER = {
  nw: { at: [0, 0], fill: [16, 16], side: [16, 0], flank: [0, 16], outer: [0, 0], inner: [16, 16] },
  ne: {
    at: [8, 0],
    fill: [24, 16],
    side: [24, 0],
    flank: [40, 16],
    outer: [40, 0],
    inner: [8, 16],
  },
  sw: {
    at: [0, 8],
    fill: [16, 24],
    side: [16, 40],
    flank: [0, 24],
    outer: [0, 40],
    inner: [16, 8],
  },
  se: {
    at: [8, 8],
    fill: [24, 24],
    side: [24, 40],
    flank: [40, 24],
    outer: [40, 40],
    inner: [8, 8],
  },
} as const;

/** The vertical neighbour, the horizontal one and the diagonal between. */
const SIDES = {
  nw: ['n', 'w', 'nw'],
  ne: ['n', 'e', 'ne'],
  sw: ['s', 'w', 'sw'],
  se: ['s', 'e', 'se'],
} as const;

function asRect(value: unknown): Rect | null {
  const numbers = asNumberArray(value);

  return numbers.length < 4 ? null : [numbers[0], numbers[1], numbers[2], numbers[3]];
}

function asTone(value: unknown): Tone {
  const numbers = asNumberArray(value);

  return numbers.length < 3 ? [0, 0, 0.5] : [numbers[0], numbers[1], numbers[2]];
}

function canvasOf(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');

  canvas.width = width;
  canvas.height = height;
  return canvas;
}

/** One channel of an hsl colour, the standard conversion. */
function channel(p: number, q: number, t: number): number {
  let at = t;

  if (at < 0) {
    at += 1;
  }
  if (at > 1) {
    at -= 1;
  }
  if (at < 1 / 6) {
    return p + (q - p) * 6 * at;
  }
  if (at < 1 / 2) {
    return q;
  }
  if (at < 2 / 3) {
    return p + (q - p) * (2 / 3 - at) * 6;
  }
  return p;
}

function toRgb([hue, saturation, lightness]: Tone): [number, number, number] {
  const h = (((hue % 360) + 360) % 360) / 360;
  const l = Math.min(1, Math.max(0, lightness));

  if (saturation === 0) {
    const value = Math.round(l * 255);

    return [value, value, value];
  }
  const q = l < 0.5 ? l * (1 + saturation) : l + saturation - l * saturation;
  const p = 2 * l - q;

  return [
    Math.round(channel(p, q, h + 1 / 3) * 255),
    Math.round(channel(p, q, h) * 255),
    Math.round(channel(p, q, h - 1 / 3) * 255),
  ];
}

/**
 * A terrain's art with its rim painted in the ground it stands beside.
 *
 * The skirt is a grey where 128 is the rim's own average: anything
 * lighter or darker was drawn that much lighter or darker, and the
 * offset is carried onto the neighbour's lightness so the shading
 * survives the swap
 */
function stood(
  sheet: ImageData,
  sheetWidth: number,
  art: Rect,
  skirt: Rect | null,
  over: Tone | null,
): HTMLCanvasElement {
  const [ax, ay, width, height] = art;
  const canvas = canvasOf(width, height);
  const context = canvas.getContext('2d');

  if (context == null) {
    return canvas;
  }
  const painted = context.createImageData(width, height);

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const to = (y * width + x) * 4;

      if (skirt != null && over != null) {
        const from = ((skirt[1] + y) * sheetWidth + skirt[0] + x) * 4;

        if (sheet.data[from + 3] > 0) {
          const [r, g, b] = toRgb([over[0], over[1], over[2] + sheet.data[from] / 255 - 0.5]);

          painted.data[to] = r;
          painted.data[to + 1] = g;
          painted.data[to + 2] = b;
          painted.data[to + 3] = 255;
        }
      }
      const from = ((ay + y) * sheetWidth + ax + x) * 4;

      if (sheet.data[from + 3] === 0) {
        continue;
      }
      painted.data[to] = sheet.data[from];
      painted.data[to + 1] = sheet.data[from + 1];
      painted.data[to + 2] = sheet.data[from + 2];
      painted.data[to + 3] = 255;
    }
  }
  context.putImageData(painted, 0, 0);
  return canvas;
}

/** The eight neighbours of a cell, asked of one terrain. */
export function around(x: number, y: number, is: (x: number, y: number) => boolean): Around {
  return {
    n: is(x, y - 1),
    s: is(x, y + 1),
    e: is(x + 1, y),
    w: is(x - 1, y),
    nw: is(x - 1, y - 1),
    ne: is(x + 1, y - 1),
    sw: is(x - 1, y + 1),
    se: is(x + 1, y + 1),
  };
}

/** The eight, clockwise from north. */
const CLOCKWISE: (keyof Around)[] = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw'];

/**
 * The same neighbourhood turned to face the camera.
 *
 * The art is drawn for one point of view: a rim hangs from the same
 * corner of the tile however the board is stood. Walk the camera round
 * a quarter and the cell that reads as north to the art is the one
 * that was west, so the neighbourhood is turned before a tile is
 * chosen for it
 */
export function turned(near: Around, turns: number): Around {
  const step = (((turns % 4) + 4) % 4) * 2;

  if (step === 0) {
    return near;
  }
  const spun = { ...near };

  for (const [at, side] of CLOCKWISE.entries()) {
    spun[side] = near[CLOCKWISE[(at - step + 8) % 8]];
  }
  return spun;
}

/** Whether a cell is walled in by its own kind, with nothing to draw. */
export function enclosed(near: Around): boolean {
  return near.n && near.s && near.e && near.w && near.nw && near.ne && near.sw && near.se;
}

function maskOf(near: Around): number {
  return (
    (near.n ? 1 : 0) |
    (near.e ? 2 : 0) |
    (near.s ? 4 : 0) |
    (near.w ? 8 : 0) |
    (near.nw ? 16 : 0) |
    (near.ne ? 32 : 0) |
    (near.sw ? 64 : 0) |
    (near.se ? 128 : 0)
  );
}

/**
 * Rows at the top of a cliff ring's bottom tile that belong to the plateau's
 * lip: the fill's scalloped edge reaches row 5 in every biome's ring, and
 * the rock's own rows run from 6 to the bottom
 */
const WALL_LIP = 6;

/** The columns of a joint tile drawn over from beside them: 4 wide, from column 2 onto column 6 */
const JOINT_FROM = 2;
const JOINT_AT = 6;
const JOINT_WIDTH = 4;

/** One terrain of one biome, as the board draws it. */
export class Terrain {
  readonly name: string;
  readonly role: TerrainRole;
  readonly tone: Tone;

  private readonly piece: Piece;
  private readonly sheet: ImageData;
  private readonly sheetWidth: number;
  /**
   * Whether the art has a way up that it keeps: a cliff of it is never turned to fall
   * the way its step does, since a pillar or a course of blocks turned on its side is wrong
   */
  readonly upright: boolean;

  private readonly built = new Map<string, HTMLCanvasElement>();
  private readonly tiles = new Map<string, HTMLCanvasElement>();

  constructor(entry: Entry, piece: Piece, sheet: ImageData, sheetWidth: number, upright = false) {
    this.upright = upright;
    this.name = entry.name;
    this.role = entry.role;
    this.tone = piece.tone;
    this.piece = piece;
    this.sheet = sheet;
    this.sheetWidth = sheetWidth;
  }

  /** The plain material, with no edge on it. */
  fill(): HTMLCanvasElement {
    return this.standing('fill', null);
  }

  /** Whether this terrain was drawn with edges at all. */
  get drawn(): boolean {
    return this.piece.art != null;
  }

  private standing(what: 'fill' | 'art' | 'corner', over: Tone | null): HTMLCanvasElement {
    const key = `${what}|${over == null ? '' : over.join(',')}`;
    const known = this.built.get(key);

    if (known != null) {
      return known;
    }
    let rect = this.piece.fill;
    let skirt: Rect | null = null;

    if (what === 'art') {
      rect = this.piece.art ?? this.piece.fill;
      skirt = this.piece.skirt;
    } else if (what === 'corner') {
      rect = this.piece.corner ?? this.piece.fill;
      skirt = this.piece.cornerSkirt;
    }
    const made = stood(this.sheet, this.sheetWidth, rect, skirt, over);

    this.built.set(key, made);
    return made;
  }

  /**
   * The face of the cliff, for a wall standing between two levels.
   *
   * The bottom edge of the block is it: the side of the rock as it is
   * drawn where the ground below can be seen, which is what a board
   * laid back under the camera shows of a step up
   */
  face(over: Tone | null): HTMLCanvasElement {
    const key = `face|${over == null ? '' : over.join(',')}`;
    const known = this.tiles.get(key);

    if (known != null) {
      return known;
    }
    const made = canvasOf(16, 16);
    const context = made.getContext('2d');

    if (context == null || this.piece.art == null) {
      return this.fill();
    }
    context.drawImage(this.standing('art', over), 16, 32, 16, 16, 0, 0, 16, 16);
    this.tiles.set(key, made);
    return made;
  }

  /**
   * The side of a wall: the bottom row's tile with its top rows, where the
   * plateau's lip is drawn, cut away, and the rock rows below stretched down
   * over them. A wall's face is rock from its top to the ground, and the lip
   * is drawn on the wall's top edge alone
   */
  wall(near: Around, over: Tone | null): HTMLCanvasElement {
    const key = `wall|${maskOf(near)}|${over == null ? '' : over.join(',')}`;
    const known = this.tiles.get(key);

    if (known != null) {
      return known;
    }
    const whole = this.tile(near, over, true);
    const made = canvasOf(16, 16);
    const context = made.getContext('2d');

    if (context == null || this.piece.art == null) {
      return whole;
    }
    context.imageSmoothingEnabled = false;
    // The rounded corners of the tile are transparent: the rock's own fill is behind them
    context.drawImage(this.fill(), 0, 0);
    context.drawImage(whole, 0, WALL_LIP, 16, 16 - WALL_LIP, 0, 0, 16, 16);
    this.tiles.set(key, made);
    return made;
  }

  /**
   * The plateau's lip alone: the top rows of the ring's bottom tile, drawn along the south
   * edge of an empty cell. On the laid-back board a step's slope is rock alone (`wall`), and
   * the lip is laid on the top it belongs to, the cell above the slope
   */
  lip(): HTMLCanvasElement {
    const known = this.tiles.get('lip');

    if (known != null) {
      return known;
    }
    const made = canvasOf(16, 16);
    const context = made.getContext('2d');

    if (context == null || this.piece.art == null) {
      return made;
    }
    const edge = this.tile(
      { n: true, s: false, e: true, w: true, nw: true, ne: true, sw: false, se: false },
      null,
      true,
    );

    context.imageSmoothingEnabled = false;
    context.drawImage(edge, 0, 0, 16, WALL_LIP, 0, 16 - WALL_LIP, 16, WALL_LIP);
    this.tiles.set('lip', made);
    return made;
  }

  /**
   * Where two walls meet: the wall's face with its middle columns drawn over
   * from the columns beside them. The face's own marks (an arrow slit, a
   * pillar, a trim) stand in the middle of a tile, and in a corner cell, cut
   * across by the crease of its sunken corner, they read as a notch
   */
  joint(near: Around, over: Tone | null): HTMLCanvasElement {
    const key = `joint|${maskOf(near)}|${over == null ? '' : over.join(',')}`;
    const known = this.tiles.get(key);

    if (known != null) {
      return known;
    }
    const whole = this.wall(near, over);
    const made = canvasOf(16, 16);
    const context = made.getContext('2d');

    if (context == null || this.piece.art == null) {
      return whole;
    }
    context.imageSmoothingEnabled = false;
    context.drawImage(whole, 0, 0);
    context.drawImage(whole, JOINT_FROM, 0, JOINT_WIDTH, 16, JOINT_AT, 0, JOINT_WIDTH, 16);
    this.tiles.set(key, made);
    return made;
  }

  /**
   * The tile this neighbourhood asks for, standing in `over`.
   *
   * `whole` takes one of the thirteen rather than four quarters of
   * them, which is what a cliff needs: its rim is most of a tile thick
   */
  tile(near: Around, over: Tone | null, whole = false): HTMLCanvasElement {
    const key = `${maskOf(near)}|${whole ? 'w' : 'q'}|${over == null ? '' : over.join(',')}`;
    const known = this.tiles.get(key);

    if (known != null) {
      return known;
    }
    const made = canvasOf(16, 16);
    const context = made.getContext('2d');

    if (context == null || this.piece.art == null) {
      return this.fill();
    }
    const art = this.standing('art', over);
    const inner = this.piece.corner == null ? null : this.standing('corner', over);

    if (whole || (inner != null && near.n && near.s && near.e && near.w)) {
      const spot = wholeAt(near, inner != null, whole);
      const from = spot.inner && inner != null ? inner : art;

      context.drawImage(from, spot.column * 16, spot.row * 16, 16, 16, 0, 0, 16, 16);
      this.tiles.set(key, made);
      return made;
    }
    for (const corner of ['nw', 'ne', 'sw', 'se'] as const) {
      const place = QUARTER[corner];
      const [up, across, diagonal] = SIDES[corner];
      let from = art;
      let at: readonly [number, number] = place.fill;

      if (!near[up] && !near[across]) {
        at = place.outer;
      } else if (!near[up]) {
        at = place.side;
      } else if (!near[across]) {
        at = place.flank;
      } else if (!near[diagonal] && inner != null) {
        from = inner;
        at = place.inner;
      }
      context.drawImage(from, at[0], at[1], 8, 8, place.at[0], place.at[1], 8, 8);
    }
    this.tiles.set(key, made);
    return made;
  }
}

/**
 * One of the thirteen, taken whole: which column and row of the block
 * this neighbourhood asks for, or of the corner piece where the sides
 * are all its own and a diagonal is not
 */
function wholeAt(
  near: Around,
  hasInner: boolean,
  only: boolean,
): { inner: boolean; column: number; row: number } {
  let column = 0;
  let row = 0;

  if (near.w) {
    column = near.e ? 1 : 2;
  }
  if (near.n) {
    row = near.s ? 1 : 2;
  }
  if (hasInner && column === 1 && row === 1) {
    const short: ('nw' | 'ne' | 'sw' | 'se')[] = [];

    for (const one of ['nw', 'ne', 'sw', 'se'] as const) {
      if (!near[one]) {
        short.push(one);
      }
    }

    if (short.length > 0 && (short.length === 1 || !only)) {
      const one = short[0];

      return {
        inner: true,
        column: one === 'nw' || one === 'sw' ? 1 : 0,
        row: one === 'nw' || one === 'ne' ? 1 : 0,
      };
    }
  }
  return { inner: false, column, row };
}

/**
 * Where terrains that are not in the sheet come from: the dungeon looks
 * draw their own, under ids from `SKIN_BASE` up, once one is asked for
 */
export type TerrainSource = (biome: number, role: TerrainRole) => Terrain | null;

/** The first id a drawn terrain answers to, past every country */
export const SKIN_BASE = 1000;

const sources: TerrainSource[] = [];

/**
 * A drawn terrain's id as the biome the board's ground is asked in. Biome is
 * a closed enum of the world's countries; a drawn id is never one of them and
 * is only ever handed to a pack, which tells the two apart by `SKIN_BASE`
 */
export function asTerrainId(id: number): Biome {
  return id;
}

/** Add a source of drawn terrains, which every pack asks once its own sheet has none */
export function addTerrainSource(source: TerrainSource): void {
  sources.push(source);
}

/** Every biome's terrains, loaded once. */
export class TerrainTiles {
  private readonly terrains = new Map<string, Terrain>();
  private readonly absent = new Set<string>();

  constructor(entries: Entry[], pieces: Piece[], sheet: ImageData, width: number) {
    for (const entry of entries) {
      if (entry.piece < 0 || entry.piece >= pieces.length) {
        continue;
      }
      const piece = pieces[entry.piece];

      this.terrains.set(`${entry.biome}|${entry.role}`, new Terrain(entry, piece, sheet, width));
    }
  }

  /** What a biome draws for one role, or null where it draws nothing. */
  of(biome: Biome, role: TerrainRole): Terrain | null {
    const id: number = biome;
    const key = `${biome}|${role}`;
    const known = this.terrains.get(key);

    if (known != null || id < SKIN_BASE || this.absent.has(key)) {
      return known ?? null;
    }
    // A drawn terrain, made once and kept with the sheet's own
    for (const source of sources) {
      const drawn = source(biome, role);

      if (drawn != null) {
        this.terrains.set(key, drawn);
        return drawn;
      }
    }
    this.absent.add(key);
    return null;
  }
}

async function pictureOf(source: string): Promise<HTMLImageElement> {
  const image = new Image();

  // Cross-origin, since the sprites answer from their own host. The
  // pack is drawn into a canvas and read back below, which a tainted
  // canvas refuses
  image.crossOrigin = 'anonymous';
  image.src = source;
  await image.decode();
  return image;
}

/**
 * The pack being read, or read: one read for every board that asks,
 * so a board mounted again is not a second download and decode. A read
 * that fails is forgotten, so the next board asks again
 */
let reading: Promise<TerrainTiles> | null = null;

/** Load the pack, once, and read it into memory for the board. */
export default async function loadTerrainTiles(): Promise<TerrainTiles> {
  if (reading == null) {
    const read = readTerrainTiles();

    reading = read;
    read.catch(() => {
      if (reading === read) {
        reading = null;
      }
    });
  }
  return reading;
}

/** Download the pack and read it into memory */
async function readTerrainTiles(): Promise<TerrainTiles> {
  const stamp = await sheetStamp(TERRAIN_SHEET);
  const [image, response] = await Promise.all([
    pictureOf(stampedFile(SHEET, stamp)),
    fetch(stampedFile(DATA, stamp)),
  ]);
  const root = asRecord(await response.json());
  const canvas = canvasOf(image.width, image.height);
  const context = canvas.getContext('2d', { willReadFrequently: true });

  if (context == null) {
    throw new Error('no canvas to read the terrain pack with');
  }
  context.drawImage(image, 0, 0);

  const sheet = context.getImageData(0, 0, image.width, image.height);
  const pieces: Piece[] = [];

  for (const one of asRecordArray(root.pieces)) {
    pieces.push({
      from: asString(one.from),
      tone: asTone(one.tone),
      fill: asRect(one.fill) ?? [0, 0, 16, 16],
      art: asRect(one.art),
      corner: asRect(one.corner),
      skirt: asRect(one.skirt),
      cornerSkirt: asRect(one.cornerSkirt),
    });
  }

  const entries: Entry[] = [];

  for (const one of asRecordArray(root.terrains)) {
    let role: TerrainRole = 'ground';

    for (const known of ROLES) {
      if (known === one.role) {
        role = known;
        break;
      }
    }
    entries.push({
      biome: asNumber(one.biome),
      role,
      name: asString(one.name),
      piece: asNumber(one.piece),
    });
  }

  // The deep water is listed apart, since only the countries with a pool
  // wide enough to darken carry one
  for (const one of root.deep == null ? [] : asRecordArray(root.deep)) {
    entries.push({
      biome: asNumber(one.biome),
      role: 'deep',
      name: asString(one.name),
      piece: asNumber(one.piece),
    });
  }

  return new TerrainTiles(entries, pieces, sheet, image.width);
}
