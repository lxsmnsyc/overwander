import type AleaRNG from '../../core/alea';
import { LEAF_MIN, LEAF_STOP, PLAIN_ROOM, PUZZLE_ROOM } from '../../data/overworld/dungeon-floors';
import type { FloorRoom, Rect } from './floor';

/** A room's size in cells: [min width, max width, min height, max height]. */
export type RoomSize = readonly [minW: number, maxW: number, minH: number, maxH: number];

/** A room as the layout placed it: its blocks, and its cells once a row or column may be trimmed. */
export interface PlacedRoom {
  blocks: Rect;
  cells: Rect;
}

export function rollInt(rng: AleaRNG, min: number, max: number): number {
  return min + Math.floor(rng.random() * (max - min + 1));
}

export function shuffle<T>(rng: AleaRNG, list: T[]): T[] {
  for (let at = list.length - 1; at > 0; at--) {
    const swap = Math.floor(rng.random() * (at + 1));
    const kept = list[at];
    list[at] = list[swap];
    list[swap] = kept;
  }
  return list;
}

/** Splits the floor's rectangle of blocks by a binary partition into leaves, each to hold at most one room. */
export function partitionFloor(rng: AleaRNG, width: number, height: number): Rect[] {
  return splitLeaves(rng, [{ x: 0, y: 0, w: width, h: height }]);
}

/** A floor's leaves with some kept whole for large rooms, and those leaves' indices. */
export interface ReservedPartition {
  leaves: Rect[];
  reserved: number[];
}

/**
 * Splits the floor into leaves after taking out `count` leaves, each big
 * enough for a room of `size` and a block of rock round it, so a theme's
 * large rooms have their space before the partition cuts the floor small.
 * Each leaf is cut from the largest piece left that holds it: the piece is
 * cut into the column the leaf stands in, the strips above and below it in
 * that column, and the strips beside the column. The pieces left are then
 * split as `partitionFloor` splits the floor. Null when the floor cannot
 * hold that many rooms.
 */
export function partitionAround(
  rng: AleaRNG,
  width: number,
  height: number,
  size: RoomSize,
  count = 1,
): ReservedPartition | null {
  // Each leaf holds the largest room in whole blocks and a block of rock each side
  const w = Math.ceil(size[1] / 2) + 2;
  const h = Math.ceil(size[3] / 2) + 2;
  const pieces: Rect[] = [{ x: 0, y: 0, w: width, h: height }];
  const kept: Rect[] = [];
  for (let taken = 0; taken < count; taken++) {
    // The largest piece with a place for the leaf
    let best = -1;
    for (let index = 0; index < pieces.length; index++) {
      const piece = pieces[index];
      const fits = listStarts(piece.w, w).length > 0 && listStarts(piece.h, h).length > 0;
      if (fits && (best < 0 || piece.w * piece.h > pieces[best].w * pieces[best].h)) {
        best = index;
      }
    }
    if (best < 0) {
      return null;
    }
    const [piece] = pieces.splice(best, 1);
    const xs = listStarts(piece.w, w);
    const ys = listStarts(piece.h, h);
    const x = piece.x + xs[Math.floor(rng.random() * xs.length)];
    const y = piece.y + ys[Math.floor(rng.random() * ys.length)];

    // The column the leaf stands in is cut above and below it; the piece beside the column is left whole
    const right = piece.x + piece.w;
    const bottom = piece.y + piece.h;
    if (x > piece.x) {
      pieces.push({ x: piece.x, y: piece.y, w: x - piece.x, h: piece.h });
    }
    if (x + w < right) {
      pieces.push({ x: x + w, y: piece.y, w: right - x - w, h: piece.h });
    }
    if (y > piece.y) {
      pieces.push({ x, y: piece.y, w, h: y - piece.y });
    }
    if (y + h < bottom) {
      pieces.push({ x, y: y + h, w, h: bottom - y - h });
    }
    kept.push({ x, y, w, h });
  }
  const leaves = splitLeaves(rng, pieces);
  const reserved: number[] = [];
  for (const leaf of kept) {
    reserved.push(leaves.length);
    leaves.push(leaf);
  }
  return { leaves, reserved };
}

/**
 * Where a span of `size` blocks may start along a side of `total`, so what
 * is left on either side is nothing or at least LEAF_MIN.
 */
function listStarts(total: number, size: number): number[] {
  const starts: number[] = [];
  for (let start = 0; start <= total - size; start++) {
    const after = total - size - start;
    if ((start === 0 || start >= LEAF_MIN) && (after === 0 || after >= LEAF_MIN)) {
      starts.push(start);
    }
  }
  return starts;
}

/** Splits each pending rectangle by a binary partition until its leaves are small enough. */
function splitLeaves(rng: AleaRNG, pending: Rect[]): Rect[] {
  const leaves: Rect[] = [];

  for (let leaf = pending.pop(); leaf; leaf = pending.pop()) {
    // A small enough leaf may stop early, so some leaves stay big enough for a puzzle room
    const acrossX = leaf.w >= LEAF_MIN * 2;
    const acrossY = leaf.h >= LEAF_MIN * 2;
    const small = leaf.w <= LEAF_STOP && leaf.h <= LEAF_STOP;
    if ((!acrossX && !acrossY) || (small && rng.random() < 0.35)) {
      leaves.push(leaf);
      continue;
    }

    // Cut across the longer side, at a point that leaves both halves at least LEAF_MIN
    const vertical =
      acrossX && (!acrossY || leaf.w > leaf.h || (leaf.w === leaf.h && rng.random() < 0.5));
    if (vertical) {
      const cut = rollInt(rng, LEAF_MIN, leaf.w - LEAF_MIN);
      pending.push({ x: leaf.x, y: leaf.y, w: cut, h: leaf.h });
      pending.push({ x: leaf.x + cut, y: leaf.y, w: leaf.w - cut, h: leaf.h });
    } else {
      const cut = rollInt(rng, LEAF_MIN, leaf.h - LEAF_MIN);
      pending.push({ x: leaf.x, y: leaf.y, w: leaf.w, h: cut });
      pending.push({ x: leaf.x, y: leaf.y + cut, w: leaf.w, h: leaf.h - cut });
    }
  }
  return leaves;
}

/** For each leaf, the leaves that share a stretch of its edge. */
export function findNeighbours(leaves: Rect[]): number[][] {
  const neighbours: number[][] = [];
  for (const _ of leaves) {
    neighbours.push([]);
  }
  for (let a = 0; a < leaves.length; a++) {
    for (let b = a + 1; b < leaves.length; b++) {
      const one = leaves[a];
      const two = leaves[b];
      const overlapY = Math.min(one.y + one.h, two.y + two.h) - Math.max(one.y, two.y);
      const overlapX = Math.min(one.x + one.w, two.x + two.w) - Math.max(one.x, two.x);
      const sideBySide = (one.x + one.w === two.x || two.x + two.w === one.x) && overlapY > 0;
      const stacked = (one.y + one.h === two.y || two.y + two.h === one.y) && overlapX > 0;
      if (sideBySide || stacked) {
        neighbours[a].push(b);
        neighbours[b].push(a);
      }
    }
  }
  return neighbours;
}

/** Whether a leaf has room for the smallest puzzle room of `size` and a block of rock round it. */
export function canHoldPuzzle(leaf: Rect, size: RoomSize = PUZZLE_ROOM): boolean {
  return (leaf.w - 2) * 2 >= size[0] && (leaf.h - 2) * 2 >= size[2];
}

/**
 * Places a room inside its leaf, a block of rock clear of every edge. With `fine`, an odd size
 * trims one line of cells off a side; without it, the room is whole blocks. A puzzle room
 * takes `puzzleSize`, its theme's size range.
 */
export function placeRoom(
  rng: AleaRNG,
  leaf: Rect,
  role: FloorRoom['role'],
  fine: boolean,
  puzzleSize: RoomSize = PUZZLE_ROOM,
  anchor?: { x: number; y: number },
): PlacedRoom {
  let sizes = role === 'puzzle' ? puzzleSize : PLAIN_ROOM;
  // A room anchored toward its neighbours is also drawn larger, up to four cells past its largest size
  if (anchor) {
    sizes = [sizes[1] + 3, sizes[1] + 8, sizes[3] + 3, sizes[3] + 8];
  }
  const [w, trimX] = rollSide(rng, sizes[0], sizes[1], leaf.w - 2, fine);
  const [h, trimY] = rollSide(rng, sizes[2], sizes[3], leaf.h - 2, fine);
  const bw = (w + trimX) / 2;
  const bh = (h + trimY) / 2;
  const slackX = leaf.w - 2 - bw;
  const slackY = leaf.h - 2 - bh;
  let x = leaf.x + 1 + Math.floor(rng.random() * (slackX + 1));
  let y = leaf.y + 1 + Math.floor(rng.random() * (slackY + 1));
  // With an anchor the room stands on the side of its leaf nearest that point (blocks), so rooms drawn toward one point stand close
  if (anchor) {
    x = leaf.x + 1 + (anchor.x * 2 > leaf.x * 2 + leaf.w ? slackX : 0);
    y = leaf.y + 1 + (anchor.y * 2 > leaf.y * 2 + leaf.h ? slackY : 0);
  }
  const blocks = { x, y, w: bw, h: bh };

  // A trimmed line comes off either side at random
  const shiftX = trimX > 0 && rng.random() < 0.5 ? 1 : 0;
  const shiftY = trimY > 0 && rng.random() < 0.5 ? 1 : 0;
  const cells = { x: blocks.x * 2 + shiftX, y: blocks.y * 2 + shiftY, w, h };
  return { blocks, cells };
}

/** One side of a room in cells and how many cells were trimmed off its blocks. */
function rollSide(
  rng: AleaRNG,
  min: number,
  max: number,
  blocks: number,
  fine: boolean,
): [number, number] {
  const most = Math.min(max, blocks * 2);
  const size = rollInt(rng, Math.min(min, most), most);
  if (fine && size % 2 === 1) {
    return [size, 1];
  }

  // Whole blocks round up, unless that passes the largest size
  const whole = Math.ceil(size / 2) * 2 > most ? Math.floor(most / 2) * 2 : Math.ceil(size / 2) * 2;
  return [whole, 0];
}
