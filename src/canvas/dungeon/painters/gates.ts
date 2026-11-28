import { boardView } from '../../overworld/board';
import { FloorTile } from '../../../data/overworld/dungeon-floors';
import { PuzzleTheme } from '../../../overworld/dungeon/puzzles/index';
import { readGateRoom, readGateState } from '../../../overworld/dungeon/puzzles/gates';
import type { PaintedCell, TilePainterSpec } from '../painters';

/**
 * The rotating gates. The `Gate` tile is the post, and its painter
 * draws the whole turnstile from there: the post and each arm reaching
 * across the cell beside it at the gate's turn, read from the walker's
 * state while they are in the room. The cells an arm covers are plain
 * floor that nothing else paints, so the arms are drawn from the post's
 * quad carried over.
 *
 * Each piece is a box: a footprint on the floor and a top lifted off
 * it, with a contact shadow under it and the sides that face the camera
 * drawn darker, lit from the viewer's left as the gate model is. Heights
 * are taken through `boardView().rise`, as the board-modes skill asks:
 * flat on there is none, so a piece is its top with a dark rim and a
 * shadow.
 */

export default function createGatePainters(): TilePainterSpec[] {
  return [{ tile: FloorTile.Gate, paint: paintGate }];
}

interface Point {
  x: number;
  y: number;
}

/** The arms' wood, its darker rim, and the post's stone and brass cap */
const WOOD = '#c8873f';
const WOOD_RIM = '#5a3315';
const STONE = '#b9b2a4';
const STONE_RIM = '#3f3a33';
const BRASS = '#f0c75a';

/** How bright each face is drawn: a top, a side toward the light, one across it, and one away */
const SHADE_TOP = 1;
const SHADE_LIT = 0.9;
const SHADE_SIDE = 0.72;
const SHADE_AWAY = 0.56;

/** An arm's width and reach, and the post's half width, in cells */
const ARM_WIDTH = 1 / 3;
const ARM_REACH = 1.47;
const POST_HALF = 0.22;

/** How tall an arm and the post stand, in cells, before the view's rise is taken */
const ARM_HEIGHT = 0.64;
const POST_HEIGHT = 1.24;

/** The gate standing on a post cell, and its turn now */
function findGate(at: PaintedCell): { arms: number[]; turn: number } | null {
  const { floor, cell } = at;

  for (const [index, puzzle] of floor.puzzles.entries()) {
    if (puzzle.theme !== PuzzleTheme.Gates) {
      continue;
    }

    const { gates } = readGateRoom(puzzle.built);
    const state = readGateState(puzzle.built, at.puzzle?.index === index ? at.puzzle.state : null);

    for (const [gate, placed] of gates.entries()) {
      if (placed.pivot === cell) {
        return { arms: placed.arms, turn: state.turns[gate] ?? 0 };
      }
    }
  }
  return null;
}

/** A colour darkened to a share of its brightness */
function shadeColour(colour: string, share: number): string {
  const value = Number.parseInt(colour.slice(1), 16);
  const red = Math.round(((value >> 16) & 255) * share);
  const green = Math.round(((value >> 8) & 255) * share);
  const blue = Math.round((value & 255) * share);

  return `rgb(${red}, ${green}, ${blue})`;
}

/** Lay points out as a closed path */
function tracePoints(target: CanvasRenderingContext2D, points: readonly Point[]): void {
  target.beginPath();
  for (const [at, point] of points.entries()) {
    if (at === 0) {
      target.moveTo(point.x, point.y);
    } else {
      target.lineTo(point.x, point.y);
    }
  }
  target.closePath();
}

/**
 * A box standing on the floor: its footprint, clockwise on the canvas,
 * lifted `rise` pixels. The contact shadow first, then each side whose
 * face turns toward the camera, shaded by how it meets the light from
 * the viewer's left, then the top with a dark rim
 */
function paintBox(
  target: CanvasRenderingContext2D,
  foot: readonly Point[],
  rise: number,
  colour: string,
  rim: string,
  rimWidth: number,
): void {
  const top: Point[] = [];

  for (const point of foot) {
    top.push({ x: point.x, y: point.y - rise });
  }

  // A soft shadow under the box, pushed a little down and right, away from the light
  const push = Math.max(1.5, rimWidth * 1.2);
  const shadow: Point[] = [];

  for (const point of foot) {
    shadow.push({ x: point.x + push, y: point.y + push });
  }
  tracePoints(target, shadow);
  target.fillStyle = 'rgba(10, 8, 6, 0.42)';
  target.fill();

  // The sides facing the camera, so lower on the canvas than the box's middle
  if (rise > 0.5) {
    let middleX = 0;
    let middleY = 0;

    for (const point of foot) {
      middleX += point.x / foot.length;
      middleY += point.y / foot.length;
    }
    for (let at = 0; at < foot.length; at++) {
      const one = foot[at];
      const two = foot[(at + 1) % foot.length];
      const edgeX = (one.x + two.x) / 2 - middleX;
      const edgeY = (one.y + two.y) / 2 - middleY;

      if (edgeY <= 0) {
        continue;
      }

      // The side faces the light when it faces left, away when it faces right
      const facing = edgeX / Math.max(1e-6, Math.hypot(edgeX, edgeY));
      let shade = SHADE_SIDE;

      if (facing < -0.3) {
        shade = SHADE_LIT;
      } else if (facing > 0.3) {
        shade = SHADE_AWAY;
      }
      tracePoints(target, [one, two, { x: two.x, y: two.y - rise }, { x: one.x, y: one.y - rise }]);
      target.fillStyle = shadeColour(colour, shade);
      target.fill();
      target.strokeStyle = rim;
      target.lineWidth = rimWidth * 0.6;
      target.stroke();
    }
  }

  // The top, with its rim
  tracePoints(target, top);
  target.fillStyle = shadeColour(colour, SHADE_TOP);
  target.fill();
  target.strokeStyle = rim;
  target.lineWidth = rimWidth;
  target.stroke();
}

/** The post and its arms */
function paintGate(target: CanvasRenderingContext2D, at: PaintedCell): void {
  const gate = findGate(at);

  if (gate == null) {
    return;
  }

  // One cell's step east and south on the canvas, from the quad's own edges
  const [far, right, near, left] = at.corners;
  const east = {
    x: (right.x - far.x + near.x - left.x) / 2,
    y: (right.y - far.y + near.y - left.y) / 2,
  };
  const south = {
    x: (left.x - far.x + near.x - right.x) / 2,
    y: (left.y - far.y + near.y - right.y) / 2,
  };
  const middle = {
    x: (far.x + right.x + near.x + left.x) / 4,
    y: (far.y + right.y + near.y + left.y) / 4,
  };
  const size = Math.hypot(near.x - left.x, near.y - left.y);
  // How much of a height the view keeps: none flat on, where nothing stands up
  const rise = boardView().rise;
  const squash = boardView().squash;
  const steps: Point[] = [{ x: -south.x, y: -south.y }, east, south, { x: -east.x, y: -east.y }];
  const place = (along: Point, across: Point, reach: number, side: number): Point => ({
    x: middle.x + along.x * reach + across.x * side,
    y: middle.y + along.y * reach + across.y * side,
  });
  const rimWidth = Math.max(1.5, size * 0.05);

  // Each arm's footprint: from the post's side to the far edge of the cell it covers
  const pieces: { y: number; paint: () => void }[] = [];

  for (const arm of gate.arms) {
    const direction = (arm + gate.turn) & 3;
    const along = steps[direction];
    const across = steps[(direction + 1) & 3];
    const half = ARM_WIDTH / 2;
    const foot = [
      place(along, across, POST_HALF, -half),
      place(along, across, ARM_REACH, -half),
      place(along, across, ARM_REACH, half),
      place(along, across, POST_HALF, half),
    ];

    pieces.push({
      y: middle.y + along.y * (ARM_REACH / 2),
      paint: () => {
        paintBox(target, foot, size * ARM_HEIGHT * rise, WOOD, WOOD_RIM, rimWidth);
      },
    });
  }

  // The post, with a brass cap on its top
  const post = [
    place(steps[0], steps[1], POST_HALF, -POST_HALF),
    place(steps[0], steps[1], POST_HALF, POST_HALF),
    place(steps[0], steps[1], -POST_HALF, POST_HALF),
    place(steps[0], steps[1], -POST_HALF, -POST_HALF),
  ];
  const postRise = size * POST_HEIGHT * rise;

  pieces.push({
    y: middle.y,
    paint: () => {
      paintBox(target, post, postRise, STONE, STONE_RIM, rimWidth);
      target.beginPath();
      target.ellipse(
        middle.x,
        middle.y - postRise,
        size * POST_HALF * 0.7,
        size * POST_HALF * 0.7 * squash,
        0,
        0,
        Math.PI * 2,
      );
      target.fillStyle = BRASS;
      target.fill();
      target.strokeStyle = STONE_RIM;
      target.lineWidth = rimWidth * 0.6;
      target.stroke();
    },
  });

  // Far pieces first, so the near ones stand in front of them
  pieces.sort((one, two) => one.y - two.y);
  target.save();
  target.lineJoin = 'round';
  for (const piece of pieces) {
    piece.paint();
  }
  target.restore();
}
