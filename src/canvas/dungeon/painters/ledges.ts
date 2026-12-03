import { FloorTile } from '../../../data/overworld/dungeon-floors';
import type { Direction } from '../../../data/overworld/dungeon-floors';
import type { Floor } from '../../../overworld/dungeon/floor';
import { readLedgeLips } from '../../../overworld/dungeon/puzzles/ledges';
import type { ProjectedPoint } from '../../overworld/board';
import type { PaintedCell, TilePainterSpec } from '../painters';

/**
 * The ledge rooms' lips. A lip is a one-way edge on level ground: the
 * walker hops down over it and cannot climb back. It is drawn as the
 * overworld draws a step between terrace levels, a cliff: a pale lit
 * top, a lit edge, the rock face under the edge in shade, and the
 * ground below it shadowed, with a chevron on the top pointing the way
 * down. The ground stays one level, so the cell is flat; a lip facing
 * south has its face hang over the ground beyond.
 */

const TOP = '#d8ceb0';
const EDGE = '#f3ecd4';
const FACE = '#6b5f50';
const FOOT = '#473f35';
const CHEVRON = '#8a7a5c';
const SHADOW = 'rgba(20, 16, 10, 0.26)';

/** Where along the way down, from the back of the cell to its edge, each part of the lip lies */
const TOP_FROM = 0.12;
const EDGE_FROM = 0.62;
const FACE_FROM = 0.72;
const FOOT_FROM = 0.88;

/** How far the shadow reaches past the edge, in cells */
const SHADOW_REACH = 0.4;

/** How far a south-facing face hangs under the edge, as a share of the cell's height on screen */
const HANG = 0.42;

const LIPS = new WeakMap<Floor, Map<number, Direction>>();

export default function createLedgePainters(): TilePainterSpec[] {
  return [{ tile: FloorTile.Ledge, paint: paintLedgeCell }];
}

function findLips(floor: Floor): Map<number, Direction> {
  let lips = LIPS.get(floor);

  if (lips == null) {
    lips = readLedgeLips(floor);
    LIPS.set(floor, lips);
  }
  return lips;
}

function fillPolygon(
  target: CanvasRenderingContext2D,
  points: ProjectedPoint[],
  colour: string,
): void {
  target.beginPath();
  for (const [at, point] of points.entries()) {
    if (at === 0) {
      target.moveTo(point.x, point.y);
    } else {
      target.lineTo(point.x, point.y);
    }
  }
  target.closePath();
  target.fillStyle = colour;
  target.fill();
}

function paintLedgeCell(target: CanvasRenderingContext2D, at: PaintedCell): void {
  const facing = findLips(at.floor).get(at.cell);

  if (facing == null) {
    return;
  }

  // The cell's corners clockwise from the far left; a point is read by how far across
  // (left to right) and how far down (far to near) the cell it lies
  const [farLeft, farRight, nearRight, nearLeft] = at.corners;
  const height = Math.abs(nearLeft.y - farLeft.y);

  function pointAt(across: number, down: number): ProjectedPoint {
    const topX = farLeft.x + (farRight.x - farLeft.x) * across;
    const topY = farLeft.y + (farRight.y - farLeft.y) * across;
    const bottomX = nearLeft.x + (nearRight.x - nearLeft.x) * across;
    const bottomY = nearLeft.y + (nearRight.y - nearLeft.y) * across;

    return { x: topX + (bottomX - topX) * down, y: topY + (bottomY - topY) * down, scale: 1 };
  }

  // A point by how far it lies toward the edge the lip drops over (`along`, 0 at the back, 1
  // at the edge) and how far across that edge (`side`, 0 to 1)
  function lipPoint(along: number, side: number): ProjectedPoint {
    if (facing === 2) {
      return pointAt(side, along);
    }
    if (facing === 0) {
      return pointAt(1 - side, 1 - along);
    }
    return facing === 1 ? pointAt(along, 1 - side) : pointAt(1 - along, side);
  }

  function band(from: number, to: number): ProjectedPoint[] {
    return [lipPoint(from, 0), lipPoint(to, 0), lipPoint(to, 1), lipPoint(from, 1)];
  }

  target.save();
  // The ground below the edge is shadowed
  fillPolygon(target, band(1, 1 + SHADOW_REACH), SHADOW);
  // A south-facing face hangs over the ground beyond, which the camera sees
  if (facing === 2) {
    const hang = height * HANG;
    const foot = band(1, 1).map((point) => ({ ...point, y: point.y + hang }));

    fillPolygon(target, [...band(1, 1).slice(0, 2), foot[1], foot[0]], FACE);
    fillPolygon(
      target,
      [
        { ...foot[0], y: foot[0].y - hang * 0.35 },
        { ...foot[1], y: foot[1].y - hang * 0.35 },
        foot[1],
        foot[0],
      ],
      FOOT,
    );
  }
  fillPolygon(target, band(TOP_FROM, EDGE_FROM), TOP);
  fillPolygon(target, band(EDGE_FROM, FACE_FROM), EDGE);
  fillPolygon(target, band(FACE_FROM, FOOT_FROM), FACE);
  fillPolygon(target, band(FOOT_FROM, 1), FOOT);

  // A chevron on the top, pointing the way down
  const back = lipPoint(0.3, 0.28);
  const tip = lipPoint(0.52, 0.5);
  const other = lipPoint(0.3, 0.72);

  target.strokeStyle = CHEVRON;
  target.lineWidth = Math.max(2, height * 0.09);
  target.lineCap = 'round';
  target.lineJoin = 'round';
  target.beginPath();
  target.moveTo(back.x, back.y);
  target.lineTo(tip.x, tip.y);
  target.lineTo(other.x, other.y);
  target.stroke();
  target.restore();
}
