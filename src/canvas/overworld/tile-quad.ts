import type { ProjectedPoint } from './board';

/**
 * One tile laid on a cell of the tilted board.
 *
 * A cell is not a rectangle once the board is laid back: its two far
 * corners are closer together than its two near ones. A canvas can
 * only draw an image through an affine transform, which gives a
 * parallelogram, so what is drawn is the parallelogram on the cell's
 * far edge and its left side. Across one cell of a sixteen-wide board
 * the difference from the true quad is well under a pixel.
 *
 * The tile is drawn very slightly larger than the cell. Neighbouring
 * cells are each approximated on their own, so cut exactly to size
 * they leave hairlines of the ground showing between them.
 *
 * `turns` is how far round the camera has been walked, in quarters.
 * The art is drawn for one point of view, so the corner the tile hangs
 * from moves with the camera and its own down keeps pointing at the
 * viewer. The tile picked for the cell is turned to match, which is
 * the caller's half of the same job.
 */

/** How far past its cell a tile is drawn, as a fraction of one. */
const OVERLAP = 0.012;

/**
 * A cell's four corners in the tile's own order: the corner the art
 * hangs from, then across, then the far one, then down. `turns` is how
 * far round the camera has been walked, in quarters.
 *
 * Written over anything four long, so whatever is kept per corner is
 * turned with them: the corners themselves, and how deep each one is
 */
export function tileCorners<T>(corners: T[], turns = 0): T[] {
  const step = ((turns % 4) + 4) % 4;

  return [
    corners[(4 - step) % 4],
    corners[(5 - step) % 4],
    corners[(6 - step) % 4],
    corners[(7 - step) % 4],
  ];
}

/**
 * The same four corners grown by `OVERLAP`, which is the quad a tile
 * is actually laid on. Read off the corners themselves rather than off
 * two edges of them, so the far side keeps the narrowing the tilt gives
 * it and the tile lands on the same line the grid is drawn with
 */
export function grownQuad(corners: ProjectedPoint[]): { x: number; y: number }[] {
  const [near, across, far, down] = corners;
  const spot = (u: number, v: number): { x: number; y: number } => ({
    x: (1 - u) * (1 - v) * near.x + u * (1 - v) * across.x + u * v * far.x + (1 - u) * v * down.x,
    y: (1 - u) * (1 - v) * near.y + u * (1 - v) * across.y + u * v * far.y + (1 - u) * v * down.y,
  });
  const low = -OVERLAP;
  const high = 1 + OVERLAP;

  return [spot(low, low), spot(high, low), spot(high, high), spot(low, high)];
}

/**
 * Whether a cell is split along its far right to near left diagonal. A wall's corner
 * cell has one corner apart from the other three, and is split through that corner,
 * so each half is the slope of one of the two walls that meet there. Any other cell
 * is split along the diagonal joining the two corners nearest in height
 */
export function findCornerDiagonal(
  farLeft: number,
  farRight: number,
  nearRight: number,
  nearLeft: number,
): boolean {
  // A far left or near right corner apart from the other three: split through those two
  if (farRight === nearLeft && (farRight === nearRight) !== (farRight === farLeft)) {
    return false;
  }
  // A far right or near left corner apart from the other three: split through those two
  if (farLeft === nearRight && (farLeft === nearLeft) !== (farLeft === farRight)) {
    return true;
  }
  return Math.abs(farRight - nearLeft) < Math.abs(farLeft - nearRight);
}

/** How far a corner may stand off the parallelogram of the other three, in pixels, before the cell is cut in two */
const WARP = 2;

/** How much a triangle's clip is grown about its middle, so the two halves overlap and leave no hairline */
const CLIP_GROWTH = 1.03;

type Point = { x: number; y: number };

/**
 * One half of a cell: the tile's `uv` corners mapped on three screen points
 * by their own affine transform, and clipped to that triangle
 */
function drawHalf(
  context: CanvasRenderingContext2D,
  sheet: CanvasImageSource,
  spot: Point,
  tile: number,
  points: [Point, Point, Point],
  uv: [Point, Point, Point],
): void {
  const [p0, p1, p2] = points;
  const [t0, t1, t2] = uv;
  const du1x = t1.x - t0.x;
  const du1y = t1.y - t0.y;
  const du2x = t2.x - t0.x;
  const du2y = t2.y - t0.y;
  const ds1x = p1.x - p0.x;
  const ds1y = p1.y - p0.y;
  const ds2x = p2.x - p0.x;
  const ds2y = p2.y - p0.y;
  const det = du1x * du2y - du1y * du2x;
  const a = (ds1x * du2y - ds2x * du1y) / det;
  const c = (ds2x * du1x - ds1x * du2x) / det;
  const b = (ds1y * du2y - ds2y * du1y) / det;
  const d = (ds2y * du1x - ds1y * du2x) / det;
  const e = p0.x - a * t0.x - c * t0.y;
  const f = p0.y - b * t0.x - d * t0.y;
  const middleX = (p0.x + p1.x + p2.x) / 3;
  const middleY = (p0.y + p1.y + p2.y) / 3;

  context.save();
  context.beginPath();
  for (const [index, point] of points.entries()) {
    const x = middleX + (point.x - middleX) * CLIP_GROWTH;
    const y = middleY + (point.y - middleY) * CLIP_GROWTH;

    if (index === 0) {
      context.moveTo(x, y);
    } else {
      context.lineTo(x, y);
    }
  }
  context.closePath();
  context.clip();
  context.transform(a, b, c, d, e, f);
  context.drawImage(
    sheet,
    spot.x,
    spot.y,
    tile,
    tile,
    -OVERLAP,
    -OVERLAP,
    1 + OVERLAP * 2,
    1 + OVERLAP * 2,
  );
  context.restore();
}

export default function drawTileQuad(
  context: CanvasRenderingContext2D,
  sheet: CanvasImageSource,
  spot: { x: number; y: number },
  tile: number,
  corners: ProjectedPoint[],
  turns = 0,
  through = false,
): void {
  const [far, right, last, left] = tileCorners(corners, turns);
  const offX = last.x - (right.x + left.x - far.x);
  const offY = last.y - (right.y + left.y - far.y);

  // A corner sunk or lifted by itself (a wall's corner cell) leaves the fourth corner
  // off the parallelogram, so the cell is drawn as the two triangles it is made of.
  // `through` splits it along the far to last diagonal, as a wall's corner cell is
  if (Math.hypot(offX, offY) > WARP && through) {
    drawHalf(
      context,
      sheet,
      spot,
      tile,
      [far, right, last],
      [
        { x: 0, y: 0 },
        { x: 1, y: 0 },
        { x: 1, y: 1 },
      ],
    );
    drawHalf(
      context,
      sheet,
      spot,
      tile,
      [far, last, left],
      [
        { x: 0, y: 0 },
        { x: 1, y: 1 },
        { x: 0, y: 1 },
      ],
    );
    return;
  }
  if (Math.hypot(offX, offY) > WARP) {
    drawHalf(
      context,
      sheet,
      spot,
      tile,
      [far, right, left],
      [
        { x: 0, y: 0 },
        { x: 1, y: 0 },
        { x: 0, y: 1 },
      ],
    );
    drawHalf(
      context,
      sheet,
      spot,
      tile,
      [right, last, left],
      [
        { x: 1, y: 0 },
        { x: 1, y: 1 },
        { x: 0, y: 1 },
      ],
    );
    return;
  }
  context.save();
  context.transform(right.x - far.x, right.y - far.y, left.x - far.x, left.y - far.y, far.x, far.y);
  context.drawImage(
    sheet,
    spot.x,
    spot.y,
    tile,
    tile,
    -OVERLAP,
    -OVERLAP,
    1 + OVERLAP * 2,
    1 + OVERLAP * 2,
  );
  context.restore();
}
