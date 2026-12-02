import type { Painter } from '../gl/quad-batch';
import { MEDALLION_PIXELS, paintMedallion } from '../gate/emblem';
import {
  HALO_ALPHA,
  HALO_PIXELS,
  HALO_SPAN,
  POOL_REACH,
  RAYS_ALPHA,
  RAYS_PIXELS,
  RAYS_SPAN,
  POOL_ALPHA as SPILL_ALPHA,
  paintHalo,
  paintRays,
} from '../gate/glow';
import {
  GATE_SHADE_TOP,
  GATE_STEP_SHADES,
  GATE_STONE,
  GATE_WELL_DARK,
  GATE_WELL_FLOOR_DARKEN,
  type GateBox,
  type GateParts,
  type GatePlacedCap,
  gateParts,
  getBeamPulse,
  getEmblemBob,
  getGateLight,
  getGateShade,
  getRayTurn,
} from '../gate/parts';
import { type BoardGate, getGateStyle } from '../gate/registry';
import { BRICK, SLAB, type StoneTile } from '../gate/stone';

/**
 * The dungeon gate on the canvas board, for a board with no WebGL scene.
 *
 * It draws the same parts the scene builds (`gateParts`), put through the
 * board's own projection a point at a time, so it stands at every angle the
 * board turns to, laid back or flat. Faces are flat shaded by the scene's
 * own rule: the light comes from the viewer's left shoulder and turns with
 * the camera. The parts are drawn back to front, since a canvas has no depth.
 */

/** Where a point of the gate is drawn: in cells from the middle of its cell, `x` east, `z` south, `y` up */
export type GateProject = (x: number, z: number, y: number) => { x: number; y: number };

export interface GateView {
  /** The board's projection at the gate, in the target's own pixels */
  project: GateProject;
  /** How many of those pixels one cell is across on screen, at the gate */
  cell: number;
  /** How far round the camera has been turned, in radians, as the board takes it */
  yaw: number;
  /** Seen from straight above: the beam is left out and the emblem lies over the gate */
  flat: boolean;
  /** The board's clock, which the beam's pulse steps on */
  clock: number;
}

/** A box on the screen, in the target's pixels */
export interface GateRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** How many pixels of stone one cell is drawn with, as a ground tile is */
const TILE_PIXELS = 16;

/** The shadow under the dais, and the pool the beam lights */
const SHADOW_ALPHA = 0.28;
const SHADOW_SOLID = 0.75;
const POOL_ALPHA = 0.45;
const POOL_SOLID = 0.6;
/** How many sides a round patch on the ground is drawn with */
const ROUND_SIDES = 24;

/** The beam's light at its foot and at its top, before the pulse */
const BEAM_FOOT = 0.75;
const BEAM_HEAD = 0.15;

type Point = readonly [x: number, y: number, z: number];
type Rgb = readonly [r: number, g: number, b: number];

function readRgb(hex: string): Rgb {
  const value = Number.parseInt(hex.slice(1), 16);

  return [(value >> 16) & 0xff, (value >> 8) & 0xff, value & 0xff];
}

/** A colour darkened by `by`, as a `#rrggbb` the canvas takes */
function writeRgb(rgb: Rgb, by: number): string {
  let mixed = 0;

  for (const [index, shift] of [16, 8, 0].entries()) {
    mixed |= Math.min(255, Math.round(rgb[index] * by)) << shift;
  }
  return `#${mixed.toString(16).padStart(6, '0')}`;
}

/** A colour with an alpha, for the light and the shadow */
function writeRgba(rgb: Rgb, alpha: number): string {
  return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${alpha})`;
}

function createCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');

  canvas.width = width;
  canvas.height = height;
  return canvas;
}

/** One stone tile in one tint, painted once and kept */
const tinted = new Map<string, HTMLCanvasElement>();

function getTintedTile(tile: StoneTile, tint: Rgb): HTMLCanvasElement {
  const key = `${tile === BRICK ? 'brick' : 'slab'}|${tint.join(',')}`;
  const known = tinted.get(key);

  if (known != null) {
    return known;
  }

  // Each pixel of the tile times the tint, as the scene multiplies its texture by the face's colour
  const canvas = createCanvas(tile.width, tile.height);
  const paint = canvas.getContext('2d');

  if (paint != null) {
    for (const [row, line] of tile.rows.entries()) {
      for (let column = 0; column < line.length; column += 1) {
        const own = readRgb(tile.palette[line.charAt(column)] ?? '#ff00ff');

        paint.fillStyle = writeRgb(
          [(own[0] * tint[0]) / 255, (own[1] * tint[1]) / 255, (own[2] * tint[2]) / 255],
          1,
        );
        paint.fillRect(column, row, 1, 1);
      }
    }
  }
  tinted.set(key, canvas);
  return canvas;
}

/** The medallion of each style and state, painted once */
const medallions = new Map<string, HTMLCanvasElement>();

function getMedallion(gate: BoardGate, parts: GateParts): HTMLCanvasElement {
  const key = `${gate.style}|${gate.state}`;
  const known = medallions.get(key);

  if (known != null) {
    return known;
  }
  const canvas = createCanvas(MEDALLION_PIXELS, MEDALLION_PIXELS);
  const paint = canvas.getContext('2d');
  const look = getGateStyle(gate.style);

  if (paint != null) {
    paintMedallion(paint, parts.emblem, look.emblem, look.trim);
  }
  medallions.set(key, canvas);
  return canvas;
}

/** A side of a box: its corners bottom left round to top left as seen from outside, and its normal */
interface Side {
  corners: Point[];
  normal: Point;
  width: number;
}

/**
 * The four sides of a box. A box written inside out, its ends swapped, is
 * the stairwell: each side then stands on the far wall and faces inward
 */
function getSides(box: GateBox): Side[] {
  const { x0, x1, y0, y1, z0, z1 } = box;

  return [
    {
      corners: [
        [x0, y0, z1],
        [x1, y0, z1],
        [x1, y1, z1],
        [x0, y1, z1],
      ],
      normal: [0, 0, 1],
      width: x1 - x0,
    },
    {
      corners: [
        [x1, y0, z1],
        [x1, y0, z0],
        [x1, y1, z0],
        [x1, y1, z1],
      ],
      normal: [1, 0, 0],
      width: z1 - z0,
    },
    {
      corners: [
        [x1, y0, z0],
        [x0, y0, z0],
        [x0, y1, z0],
        [x1, y1, z0],
      ],
      normal: [0, 0, -1],
      width: x1 - x0,
    },
    {
      corners: [
        [x0, y0, z0],
        [x0, y0, z1],
        [x0, y1, z1],
        [x0, y1, z0],
      ],
      normal: [-1, 0, 0],
      width: z1 - z0,
    },
  ];
}

/** How the parts are drawn: the target, the view, and the light worked out once */
interface Pen {
  target: CanvasRenderingContext2D;
  view: GateView;
  toward: [number, number];
  stone: Rgb;
}

function projectAll(pen: Pen, corners: readonly Point[]): { x: number; y: number }[] {
  const points: { x: number; y: number }[] = [];

  for (const [x, y, z] of corners) {
    points.push(pen.view.project(x, z, y));
  }
  return points;
}

/** Twice the signed area on the screen: below zero, a face written as `getSides` writes it faces the viewer */
function getWinding(points: readonly { x: number; y: number }[]): number {
  let sum = 0;

  for (const [index, one] of points.entries()) {
    const two = points[(index + 1) % points.length];

    sum += one.x * two.y - two.x * one.y;
  }
  return sum;
}

function tracePolygon(
  target: CanvasRenderingContext2D,
  points: readonly { x: number; y: number }[],
): void {
  for (const [index, point] of points.entries()) {
    if (index === 0) {
      target.moveTo(point.x, point.y);
    } else {
      target.lineTo(point.x, point.y);
    }
  }
  target.closePath();
}

/** Fill a polygon with a plain colour */
function fillPlain(pen: Pen, points: readonly { x: number; y: number }[], colour: string): void {
  pen.target.fillStyle = colour;
  pen.target.beginPath();
  tracePolygon(pen.target, points);
  pen.target.fill();
}

/**
 * Fill a polygon with a stone tile laid on it. `origin`, `across` and `down`
 * say where the tile's own pixel 0 lands and which way one cell of its
 * columns and rows runs on the screen
 */
function fillStone(
  pen: Pen,
  points: readonly { x: number; y: number }[],
  tile: StoneTile,
  tint: Rgb,
  origin: { x: number; y: number },
  across: { x: number; y: number },
  down: { x: number; y: number },
  rows: number,
): void {
  const pattern = pen.target.createPattern(getTintedTile(tile, tint), 'repeat');

  if (pattern == null) {
    fillPlain(pen, points, writeRgb(tint, 1));
    return;
  }
  pattern.setTransform({
    a: across.x / tile.width,
    b: across.y / tile.width,
    c: down.x / rows,
    d: down.y / rows,
    e: origin.x,
    f: origin.y,
  });
  pen.target.fillStyle = pattern;
  pen.target.beginPath();
  tracePolygon(pen.target, points);
  pen.target.fill();
}

function getTint(pen: Pen, hex: string, by: number): Rgb {
  const base = hex === GATE_STONE ? pen.stone : readRgb(hex);

  return [base[0] * by, base[1] * by, base[2] * by];
}

/** The sides of a box the viewer sees, brick when `textured`, plain otherwise */
function drawSides(pen: Pen, box: GateBox, hex: string, darken: number, textured: boolean): void {
  if (pen.view.flat) {
    return;
  }
  for (const side of getSides(box)) {
    const points = projectAll(pen, side.corners);

    if (getWinding(points) >= 0 || side.width === 0) {
      continue;
    }
    const tint = getTint(
      pen,
      hex,
      darken * getGateShade(side.normal, pen.toward[0], pen.toward[1]),
    );

    if (!textured) {
      fillPlain(pen, points, writeRgb(tint, 1));
      continue;
    }

    // The courses run along the side from its own start, and up from the ground
    const [low, along, , up] = points;
    const height = box.y1 - box.y0;
    const across = { x: (along.x - low.x) / side.width, y: (along.y - low.y) / side.width };
    const rise = { x: (up.x - low.x) / height, y: (up.y - low.y) / height };

    fillStone(
      pen,
      points,
      BRICK,
      tint,
      { x: low.x - rise.x * box.y0, y: low.y - rise.y * box.y0 },
      across,
      rise,
      TILE_PIXELS,
    );
  }
}

/** A flat rectangle at height `y`, its corners round from the north west */
function getFlat(rect: { x0: number; x1: number; z0: number; z1: number }, y: number): Point[] {
  return [
    [rect.x0, y, rect.z0],
    [rect.x1, y, rect.z0],
    [rect.x1, y, rect.z1],
    [rect.x0, y, rect.z1],
  ];
}

/** A top in slab, with a hole cut through it where `hole` is given */
function drawTop(
  pen: Pen,
  rect: { x0: number; x1: number; z0: number; z1: number },
  y: number,
  darken: number,
  hole: { x0: number; x1: number; z0: number; z1: number } | null,
): void {
  const outer = projectAll(pen, getFlat(rect, y));
  const [north, east, , west] = outer;
  const wide = rect.x1 - rect.x0;
  const deep = rect.z1 - rect.z0;
  const across = { x: (east.x - north.x) / wide, y: (east.y - north.y) / wide };
  const down = { x: (west.x - north.x) / deep, y: (west.y - north.y) / deep };
  const pattern = pen.target.createPattern(
    getTintedTile(SLAB, getTint(pen, GATE_STONE, darken * GATE_SHADE_TOP)),
    'repeat',
  );

  // The slab is half as tall as it is wide, so two of it run down a cell
  const target = pen.target;

  if (pattern == null) {
    target.fillStyle = writeRgb(getTint(pen, GATE_STONE, darken), 1);
  } else {
    pattern.setTransform({
      a: across.x / SLAB.width,
      b: across.y / SLAB.width,
      c: down.x / (SLAB.height * 2),
      d: down.y / (SLAB.height * 2),
      e: north.x - across.x * rect.x0 - down.x * rect.z0,
      f: north.y - across.y * rect.x0 - down.y * rect.z0,
    });
    target.fillStyle = pattern;
  }
  target.beginPath();
  tracePolygon(target, outer);
  if (hole != null) {
    tracePolygon(target, projectAll(pen, getFlat(hole, y)));
  }
  target.fill('evenodd');
}

/** A ring of plain colour round the top of a box, `rim` wide */
function drawRim(pen: Pen, box: GateBox, rim: number, hex: string): void {
  const target = pen.target;
  const inner = { x0: box.x0 + rim, x1: box.x1 - rim, z0: box.z0 + rim, z1: box.z1 - rim };

  target.fillStyle = writeRgb(getTint(pen, hex, GATE_SHADE_TOP), 1);
  target.beginPath();
  tracePolygon(target, projectAll(pen, getFlat(box, box.y1)));
  tracePolygon(target, projectAll(pen, getFlat(inner, box.y1)));
  target.fill('evenodd');
}

/** A round patch lying on the ground at height `y`: solid to `solid` of the way out, half as strong past it */
function drawRound(
  pen: Pen,
  y: number,
  radius: number,
  solid: number,
  colour: Rgb,
  alpha: number,
): void {
  const target = pen.target;

  function getCircle(reach: number): { x: number; y: number }[] {
    const corners: Point[] = [];

    for (let side = 0; side < ROUND_SIDES; side += 1) {
      const angle = (side / ROUND_SIDES) * Math.PI * 2;

      corners.push([Math.cos(angle) * reach, y, Math.sin(angle) * reach]);
    }
    return projectAll(pen, corners);
  }
  const middle = getCircle(radius * solid);

  // The fading ring round the edge, then the solid middle inside it
  target.fillStyle = writeRgba(colour, alpha / 2);
  target.beginPath();
  tracePolygon(target, getCircle(radius));
  tracePolygon(target, middle);
  target.fill('evenodd');
  fillPlain(pen, middle, writeRgba(colour, alpha));
}

/** The stairwell: dark walls and floor inside the hole, and the steps going down */
function drawStairwell(pen: Pen, parts: GateParts): void {
  const well = parts.stairwell;
  const target = pen.target;

  // Nothing inside is seen past the hole's own edge
  target.save();
  target.beginPath();
  tracePolygon(target, projectAll(pen, getFlat(well, well.top)));
  target.clip();

  // The walls, written inside out so each faces inward, and the floor
  drawSides(
    pen,
    { x0: well.x1, x1: well.x0, y0: well.bottom, y1: well.top, z0: well.z1, z1: well.z0 },
    GATE_WELL_DARK,
    1,
    false,
  );
  fillPlain(
    pen,
    projectAll(pen, getFlat(well, well.bottom)),
    writeRgb(getTint(pen, GATE_WELL_DARK, GATE_WELL_FLOOR_DARKEN), 1),
  );

  // The steps, the farthest first
  const ordered = [...well.steps.entries()].sort(
    ([, one], [, two]) => getDepth(pen, one) - getDepth(pen, two),
  );

  for (const [index, step] of ordered) {
    const darken = GATE_STEP_SHADES[index] ?? GATE_STEP_SHADES[GATE_STEP_SHADES.length - 1];

    drawSides(pen, step, GATE_STONE, darken, true);
    drawTop(pen, step, step.y1, darken, null);
  }
  target.restore();
}

/** How near the camera a box's foot is: how far down the screen its middle on the ground is drawn */
function getDepth(pen: Pen, box: GateBox): number {
  return pen.view.project((box.x0 + box.x1) / 2, (box.z0 + box.z1) / 2, 0).y;
}

/** A cap's faces, the solid of revolution its rings describe */
function drawCap(pen: Pen, placed: GatePlacedCap): void {
  const { sides, turn, rings } = placed.cap;
  const colour = readRgb(placed.colour);

  function getRingPoint(height: number, radius: number, side: number): Point {
    const angle = turn + (side / sides) * Math.PI * 2;

    return [
      placed.x + Math.cos(angle) * radius,
      placed.y + height,
      placed.z + Math.sin(angle) * radius,
    ];
  }

  // Band by band, each face written in the order `getSides` writes a side, so the same winding culls it
  for (let band = 0; band + 1 < rings.length; band += 1) {
    const [lowY, lowR] = rings[band];
    const [highY, highR] = rings[band + 1];

    for (let side = 0; side < sides; side += 1) {
      const a = getRingPoint(lowY, lowR, side);
      const b = getRingPoint(lowY, lowR, side + 1);
      const c = getRingPoint(highY, highR, side + 1);
      const d = getRingPoint(highY, highR, side);
      let corners = [b, a, d, c];

      if (highR === 0) {
        corners = [b, a, c];
      } else if (lowR === 0) {
        corners = [a, d, c];
      }

      const points = projectAll(pen, corners);

      if (getWinding(points) >= 0) {
        continue;
      }

      // Out through the middle of its side, tipped up by its slope
      const angle = turn + ((side + 0.5) / sides) * Math.PI * 2;
      const slope = Math.atan2(lowR - highR, highY - lowY);
      const shade = getGateShade(
        [Math.cos(angle) * Math.cos(slope), Math.sin(slope), Math.sin(angle) * Math.cos(slope)],
        pen.toward[0],
        pen.toward[1],
      );

      fillPlain(pen, points, writeRgb(colour, shade));
    }
  }
}

/** The beam: a trapezoid turned to face the camera, breathing on the sprite clock */
function drawBeam(pen: Pen, parts: GateParts): void {
  const beam = parts.beam;

  if (beam == null || pen.view.flat) {
    return;
  }
  const pulse = getBeamPulse(pen.view.clock);
  const foot = pen.view.project(0, 0, beam.bottom);
  const head = pen.view.project(0, 0, beam.top);
  const footHalf = (beam.bottomWidth / 2) * pen.view.cell;
  const headHalf = (beam.topWidth / 2) * pen.view.cell;
  const colour = readRgb(beam.colour);
  const target = pen.target;
  const glow = target.createLinearGradient(foot.x, foot.y, head.x, head.y);

  glow.addColorStop(0, writeRgba(colour, BEAM_FOOT * pulse));
  glow.addColorStop(1, writeRgba(colour, BEAM_HEAD * pulse));
  target.save();
  target.globalCompositeOperation = 'lighter';
  target.fillStyle = glow;
  target.beginPath();
  tracePolygon(target, [
    { x: foot.x - footHalf, y: foot.y },
    { x: foot.x + footHalf, y: foot.y },
    { x: head.x + headHalf, y: head.y },
    { x: head.x - headHalf, y: head.y },
  ]);
  target.fill();
  target.restore();
}

/** The pool the beam lights on the stairwell's mouth */
function drawPool(pen: Pen, parts: GateParts): void {
  const beam = parts.beam;

  if (beam == null) {
    return;
  }
  pen.target.save();
  pen.target.globalCompositeOperation = 'lighter';
  drawRound(
    pen,
    parts.stairwell.top + 0.004,
    beam.pool,
    POOL_SOLID,
    readRgb(beam.colour),
    POOL_ALPHA * getBeamPulse(pen.view.clock),
  );
  pen.target.restore();
}

/** The light a lit emblem lets fall on the dais */
function drawSpill(pen: Pen, parts: GateParts): void {
  const glow = parts.emblem.glow;

  if (glow == null || pen.view.flat) {
    return;
  }
  const top = parts.dais[1].y1 + 0.006;
  const pulse = getBeamPulse(pen.view.clock);

  pen.target.save();
  pen.target.globalCompositeOperation = 'lighter';
  drawRound(pen, top, POOL_REACH, 0.15, readRgb(glow), SPILL_ALPHA * pulse);
  pen.target.restore();
}

/** The box the emblem's medallion is drawn in, square to the screen at its full size */
export function getEmblemRect(
  gate: BoardGate,
  view: GateView,
  parts: GateParts = gateParts(gate.style, gate.state),
): GateRect {
  const emblem = parts.emblem;
  // A lit emblem floats on the beam's pulse; seen from above it lies still
  const bob = emblem.glow == null || view.flat ? 0 : getEmblemBob(view.clock);
  const middle = view.project(emblem.x, emblem.z, emblem.y + bob);
  const size = emblem.size * view.cell;

  return { left: middle.x - size / 2, top: middle.y - size / 2, width: size, height: size };
}

/** Paint one gate into `target`, back to front, in the view's own pixels */
export function paintGate(
  target: CanvasRenderingContext2D,
  gate: BoardGate,
  view: GateView,
  parts: GateParts = gateParts(gate.style, gate.state),
): void {
  const pen: Pen = { target, view, toward: getGateLight(view.yaw), stone: readRgb(GATE_STONE) };
  const smoothing = target.imageSmoothingEnabled;

  target.save();
  target.imageSmoothingEnabled = false;

  // The shadow on the ground under it all
  drawRound(pen, 0, parts.shadow, SHADOW_SOLID, [0, 0, 0], SHADOW_ALPHA);

  // The dais, the lower step and then the upper with its band of trim and rim
  const [lower, upper] = parts.dais;
  const [band] = parts.bands;
  const well = parts.stairwell;

  drawSides(pen, lower, GATE_STONE, 1, true);
  drawTop(pen, lower, lower.y1, 1, well);
  drawSides(pen, upper, GATE_STONE, 1, true);
  drawSides(pen, band.box, parts.trim, 1, false);
  drawTop(pen, upper, upper.y1, 1, well);
  drawRim(pen, band.box, band.rim, parts.trim);

  // Down the stairwell, and the light pooled on its mouth
  drawStairwell(pen, parts);
  drawPool(pen, parts);
  drawSpill(pen, parts);

  // The frame, back to front: each pillar with its cap, each lintel with
  // its band, and the beam in the middle of them. A lintel is drawn
  // between the pillars' inner faces, so no two boxes cross
  const frame: { depth: number; draw: () => void }[] = [];
  const inner = parts.pillars[0].x1;

  for (const [index, pillar] of parts.pillars.entries()) {
    frame.push({
      depth: getDepth(pen, pillar),
      draw: () => {
        drawSides(pen, pillar, GATE_STONE, 1, true);
        drawTop(pen, pillar, pillar.y1, 1, null);
        drawCap(pen, parts.caps[index]);
      },
    });
  }
  for (const [index, lintel] of parts.lintel.entries()) {
    const trim = parts.bands[index + 1].box;
    const shortX = lintel.x1 - lintel.x0 > lintel.z1 - lintel.z0;
    const beam = shortX
      ? { ...lintel, x0: inner, x1: -inner }
      : { ...lintel, z0: inner, z1: -inner };
    const banded = shortX ? { ...trim, x0: inner, x1: -inner } : { ...trim, z0: inner, z1: -inner };

    frame.push({
      depth: getDepth(pen, beam),
      draw: () => {
        drawSides(pen, beam, GATE_STONE, 1, true);
        drawSides(pen, banded, parts.trim, 1, false);
        drawTop(pen, beam, beam.y1, 1, null);
      },
    });
  }
  frame.push({
    depth: view.project(0, 0, 0).y,
    draw: () => {
      drawBeam(pen, parts);
    },
  });
  frame.sort((one, two) => one.depth - two.depth);
  for (const piece of frame) {
    piece.draw();
  }

  // The emblem over it all, square to the screen
  const rect = getEmblemRect(gate, view, parts);

  target.drawImage(getMedallion(gate, parts), rect.left, rect.top, rect.width, rect.height);
  target.restore();
  target.imageSmoothingEnabled = smoothing;
}

/** The box round everything a gate paints, in the view's own pixels */
export function measureGate(
  gate: BoardGate,
  view: GateView,
  parts: GateParts = gateParts(gate.style, gate.state),
): GateRect {
  const reach = Math.max(parts.shadow, parts.dais[0].x1);
  let top = 0;

  // The tallest cap stands on the pillars' tops
  for (const cap of parts.caps) {
    for (const [height] of cap.cap.rings) {
      top = Math.max(top, cap.y + height);
    }
  }

  // Every corner of the column the gate stands in, and the emblem's square
  const corners: { x: number; y: number }[] = [];

  for (const x of [-reach, reach]) {
    for (const z of [-reach, reach]) {
      corners.push(view.project(x, z, 0), view.project(x, z, top));
    }
  }
  const emblem = getEmblemRect(gate, view, parts);

  corners.push(
    { x: emblem.left, y: emblem.top },
    { x: emblem.left + emblem.width, y: emblem.top + emblem.height },
  );

  let left = Infinity;
  let right = -Infinity;
  let high = Infinity;
  let low = -Infinity;

  for (const corner of corners) {
    left = Math.min(left, corner.x);
    right = Math.max(right, corner.x);
    high = Math.min(high, corner.y);
    low = Math.max(low, corner.y);
  }
  return { left, top: high, width: right - left, height: low - high };
}

/** The quad batch has no added light, only screen, which lifts a bright ground less, so its light is drawn stronger */
const SCREEN_BOOST = 1.8;

/** The painted halo and rays of each light, kept */
const lights = new Map<string, HTMLCanvasElement>();

function getLight(kind: 'halo' | 'rays', colour: string): HTMLCanvasElement {
  const key = `${kind}|${colour}`;
  const known = lights.get(key);

  if (known != null) {
    return known;
  }
  const size = kind === 'halo' ? HALO_PIXELS : RAYS_PIXELS;
  const canvas = createCanvas(size, size);
  const paint = canvas.getContext('2d');

  if (paint != null) {
    if (kind === 'halo') {
      paintHalo(paint, colour);
    } else {
      paintRays(paint, colour);
    }
  }
  lights.set(key, canvas);
  return canvas;
}

/**
 * The light a lit emblem throws, added over the board: rays turning behind
 * it and a halo round it. Drawn after the night's
 * wash, so it stands out of the dark as a light does
 */
export function drawGateLight(
  context: CanvasRenderingContext2D,
  batch: Painter | null,
  stamped: StampedGate,
): void {
  const { glow, emblem, clock, alpha } = stamped;

  if (glow == null) {
    return;
  }
  const pulse = getBeamPulse(clock);
  const middleX = emblem.left + emblem.width / 2;
  const middleY = emblem.top + emblem.height / 2;
  const layers: { kind: 'halo' | 'rays'; span: number; strength: number; turn: number }[] = [
    { kind: 'rays', span: RAYS_SPAN, strength: RAYS_ALPHA, turn: getRayTurn(clock) },
    { kind: 'halo', span: HALO_SPAN, strength: HALO_ALPHA, turn: 0 },
  ];
  for (const layer of layers) {
    const picture = getLight(layer.kind, glow);
    const half = (emblem.width * layer.span) / 2;
    const strength = layer.strength * pulse * alpha;

    if (batch == null) {
      context.save();
      context.globalCompositeOperation = 'lighter';
      context.globalAlpha = strength;
      context.translate(middleX, middleY);
      context.rotate(layer.turn);
      context.drawImage(picture, -half, -half, half * 2, half * 2);
      context.restore();
      continue;
    }
    const corners: { x: number; y: number }[] = [];
    const cos = Math.cos(layer.turn);
    const sin = Math.sin(layer.turn);

    for (const [x, y] of [
      [-half, -half],
      [half, -half],
      [half, half],
      [-half, half],
    ]) {
      corners.push({ x: middleX + x * cos - y * sin, y: middleY + x * sin + y * cos });
    }
    batch.quad(
      picture,
      { x: 0, y: 0, width: picture.width, height: picture.height },
      corners,
      Math.min(1, strength * SCREEN_BOOST),
      undefined,
      'smooth',
      'screen',
    );
  }
}

/** A gate stamped this frame, for lifting its emblem over the night */
export interface StampedGate {
  /** The board cell it stands on */
  index: number;
  gate: BoardGate;
  /** Where its medallion was drawn, the medallion itself, and how solid the gate was drawn */
  emblem: GateRect;
  medallion: HTMLCanvasElement;
  alpha: number;
  /** The light it throws, or null while it is dark, and the clock it was drawn at */
  glow: string | null;
  clock: number;
}

/** How far past the gate's own box its picture is cut, in CSS pixels, so no edge is clipped */
const STAMP_MARGIN = 2;

/** How finely a gate's place is told apart before its picture is painted again, in CSS pixels */
const STAMP_GRAIN = 4;

/** A gate's own picture, and what it was last painted for */
interface Picture {
  canvas: HTMLCanvasElement;
  key: string;
}

export interface GateStamps {
  /**
   * Draw one gate at `alpha`, painting its picture again only when what it
   * shows has changed. Answers what was drawn
   */
  stamp: (
    context: CanvasRenderingContext2D,
    batch: Painter | null,
    index: number,
    gate: BoardGate,
    view: GateView,
    alpha: number,
    ratio: number,
  ) => StampedGate;
  /** Let go of the pictures of every gate not in `kept` */
  forget: (kept: ReadonlySet<number>) => void;
}

/**
 * The canvas board's gates. Each gate is painted into a picture of its
 * own, then drawn onto the board whole at the gate's fade, so a fading
 * gate does not show its own back faces through its front. With a quad
 * batch the picture goes to the batch, so it keeps its place in the
 * order everything else is drawn in
 */
export function createGateStamps(): GateStamps {
  const pictures = new Map<number, Picture>();

  function stamp(
    context: CanvasRenderingContext2D,
    batch: Painter | null,
    index: number,
    gate: BoardGate,
    view: GateView,
    alpha: number,
    ratio: number,
  ): StampedGate {
    const parts = gateParts(gate.style, gate.state);
    const box = measureGate(gate, view, parts);
    const left = Math.floor(box.left - STAMP_MARGIN);
    const top = Math.floor(box.top - STAMP_MARGIN);
    const width = Math.ceil(box.width + STAMP_MARGIN * 2);
    const height = Math.ceil(box.height + STAMP_MARGIN * 2);
    const pixelsWide = Math.max(1, Math.ceil(width * ratio));
    const pixelsHigh = Math.max(1, Math.ceil(height * ratio));

    // What the picture shows: the gate, the turn, the size, the density,
    // where it falls inside its own pixels, and the beam's step while it has one
    const emblem = getEmblemRect(gate, view, parts);
    const key = [
      gate.style,
      gate.state,
      view.yaw,
      view.flat,
      Math.round(view.cell * STAMP_GRAIN),
      ratio,
      Math.round((box.left - left) * STAMP_GRAIN),
      Math.round((box.top - top) * STAMP_GRAIN),
      Math.round(box.width * STAMP_GRAIN),
      Math.round(box.height * STAMP_GRAIN),
      Math.round((emblem.left - left) * STAMP_GRAIN),
      parts.beam == null ? 0 : getBeamPulse(view.clock),
    ].join('|');

    // The gate's own picture, grown to fit and never shrunk
    let picture = pictures.get(index);

    if (picture == null) {
      picture = { canvas: createCanvas(pixelsWide, pixelsHigh), key: '' };
      pictures.set(index, picture);
    }
    const canvas = picture.canvas;

    if (canvas.width < pixelsWide || canvas.height < pixelsHigh) {
      canvas.width = Math.max(canvas.width, pixelsWide);
      canvas.height = Math.max(canvas.height, pixelsHigh);
      picture.key = '';
    }

    // Painted again only when it would look different
    const repaint = picture.key !== key;

    if (repaint) {
      const paint = canvas.getContext('2d');

      if (paint != null) {
        paint.setTransform(1, 0, 0, 1, 0, 0);
        paint.clearRect(0, 0, canvas.width, canvas.height);
        paint.setTransform(ratio, 0, 0, ratio, -left * ratio, -top * ratio);
        paintGate(paint, gate, view, parts);
      }
      picture.key = key;
    }

    // Onto the board: through the batch where there is one, straight onto the canvas otherwise
    if (batch == null) {
      context.save();
      context.globalAlpha = alpha;
      context.drawImage(canvas, 0, 0, pixelsWide, pixelsHigh, left, top, width, height);
      context.restore();
    } else {
      if (repaint) {
        batch.invalidate(canvas);
      }
      batch.quad(
        canvas,
        { x: 0, y: 0, width: pixelsWide, height: pixelsHigh },
        [
          { x: left, y: top },
          { x: left + width, y: top },
          { x: left + width, y: top + height },
          { x: left, y: top + height },
        ],
        alpha,
      );
    }
    return {
      index,
      gate,
      emblem,
      medallion: getMedallion(gate, parts),
      alpha,
      glow: parts.emblem.glow,
      clock: view.clock,
    };
  }

  function forget(kept: ReadonlySet<number>): void {
    for (const index of pictures.keys()) {
      if (!kept.has(index)) {
        pictures.delete(index);
      }
    }
  }

  return { stamp, forget };
}
