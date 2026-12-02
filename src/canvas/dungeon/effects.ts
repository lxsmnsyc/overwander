import { BOARD_CELLS } from '../overworld/board';
import type { MotionEffect } from '../../game/dungeon/motion';
import type { FloorBoard } from './board-floor';
import type { OverlayPlacer } from './draw';

/**
 * The short effects a puzzle floor plays over its cells, drawn on the
 * overlay: a warp pad's flash, thin ice cracking and giving way in dust,
 * and a barrier rising or lowering. Each is timed on the wall clock by
 * the motion that planned it, so a frame only asks how far along it is
 */

interface Point {
  x: number;
  y: number;
}

/** A cell's four corners, clockwise from the far left, as the overlay is handed them */
type Quad = Point[];

/** How far through an effect `now` is, from 0 to 1, or null before it starts or after it ends */
function readProgress(effect: MotionEffect, now: number): number | null {
  if (now < effect.from || now >= effect.until) {
    return null;
  }
  return (now - effect.from) / (effect.until - effect.from);
}

function readMiddle(quad: Quad): Point {
  let x = 0;
  let y = 0;

  for (const corner of quad) {
    x += corner.x / quad.length;
    y += corner.y / quad.length;
  }
  return { x, y };
}

/** The width of a cell along its near edge, which is what a cell is worth in pixels */
function readSpan(quad: Quad): number {
  return Math.hypot(quad[2].x - quad[3].x, quad[2].y - quad[3].y);
}

function traceQuad(target: CanvasRenderingContext2D, quad: Quad, lift = 0): void {
  target.beginPath();
  for (const [at, corner] of quad.entries()) {
    if (at === 0) {
      target.moveTo(corner.x, corner.y - lift);
    } else {
      target.lineTo(corner.x, corner.y - lift);
    }
  }
  target.closePath();
}

/** A pad's flash: the cell lit, a ring spreading from it and a beam of light climbing off it */
function paintFlash(target: CanvasRenderingContext2D, quad: Quad, progress: number): void {
  const middle = readMiddle(quad);
  const span = readSpan(quad);
  // Quick to the top and then fading out
  const glow = Math.sin(Math.PI * Math.min(1, progress * 1.3)) * (1 - progress * 0.5);

  traceQuad(target, quad);
  target.fillStyle = `rgba(226, 214, 255, ${(glow * 0.85).toFixed(3)})`;
  target.fill();

  const beam = span * (0.4 + progress * 2.2);
  const width = span * 0.34 * (1 - progress);
  const fade = target.createLinearGradient(0, middle.y, 0, middle.y - beam);

  fade.addColorStop(0, `rgba(240, 232, 255, ${(glow * 0.9).toFixed(3)})`);
  fade.addColorStop(1, 'rgba(240, 232, 255, 0)');
  target.fillStyle = fade;
  target.fillRect(middle.x - width, middle.y - beam, width * 2, beam);

  target.beginPath();
  target.ellipse(
    middle.x,
    middle.y,
    span * (0.2 + progress * 0.5),
    span * (0.2 + progress * 0.5) * 0.5,
    0,
    0,
    Math.PI * 2,
  );
  target.strokeStyle = `rgba(255, 255, 255, ${((1 - progress) * 0.9).toFixed(3)})`;
  target.lineWidth = Math.max(1, span * 0.05);
  target.stroke();
}

/** Cracks spreading across a tile from its middle, which darkens as it weakens */
function paintCrack(target: CanvasRenderingContext2D, quad: Quad, progress: number): void {
  const middle = readMiddle(quad);
  const span = readSpan(quad);

  traceQuad(target, quad);
  target.fillStyle = `rgba(20, 16, 24, ${(progress * 0.35).toFixed(3)})`;
  target.fill();
  target.strokeStyle = 'rgba(14, 10, 18, 0.9)';
  target.lineWidth = Math.max(1, span * 0.045);
  target.lineCap = 'round';
  target.lineJoin = 'round';

  // Each crack runs out toward a corner in two jags, further as the tile goes
  for (const [at, corner] of quad.entries()) {
    const reach = Math.min(1, progress * 1.4 - at * 0.05);

    if (reach <= 0) {
      continue;
    }

    const bend = at % 2 === 0 ? 0.12 : -0.12;
    const jagX = middle.x + (corner.x - middle.x) * 0.5 + (corner.y - middle.y) * bend;
    const jagY = middle.y + (corner.y - middle.y) * 0.5 - (corner.x - middle.x) * bend;

    target.beginPath();
    target.moveTo(middle.x, middle.y);
    target.lineTo(
      middle.x + (jagX - middle.x) * Math.min(1, reach * 2),
      middle.y + (jagY - middle.y) * Math.min(1, reach * 2),
    );
    if (reach > 0.5) {
      const rest = (reach - 0.5) * 2;

      target.lineTo(jagX + (corner.x - jagX) * rest, jagY + (corner.y - jagY) * rest);
    }
    target.stroke();
  }
}

/** The puff of dust a tile gives up as it falls in */
function paintDust(target: CanvasRenderingContext2D, quad: Quad, progress: number): void {
  const middle = readMiddle(quad);
  const span = readSpan(quad);

  for (let puff = 0; puff < 5; puff++) {
    const turn = (puff / 5) * Math.PI * 2 + 0.6;
    const out = span * (0.12 + progress * 0.4);

    target.beginPath();
    target.arc(
      middle.x + Math.cos(turn) * out,
      middle.y + Math.sin(turn) * out * 0.5 - progress * span * 0.25,
      span * (0.1 + progress * 0.14),
      0,
      Math.PI * 2,
    );
    target.fillStyle = `rgba(150, 142, 130, ${((1 - progress) * 0.55).toFixed(3)})`;
    target.fill();
  }
}

/** A barrier on its way up or down: a block of stone with its face and top at `height` cells */
function paintBarrier(target: CanvasRenderingContext2D, quad: Quad, height: number): void {
  const rise = readSpan(quad) * height;

  if (rise < 1) {
    return;
  }

  // The near face, then the top
  target.beginPath();
  target.moveTo(quad[3].x, quad[3].y);
  target.lineTo(quad[2].x, quad[2].y);
  target.lineTo(quad[2].x, quad[2].y - rise);
  target.lineTo(quad[3].x, quad[3].y - rise);
  target.closePath();
  target.fillStyle = '#56627a';
  target.fill();
  traceQuad(target, quad, rise);
  target.fillStyle = '#8a97b0';
  target.fill();
  target.strokeStyle = 'rgba(20, 24, 36, 0.8)';
  target.lineWidth = 1;
  target.stroke();
}

/** Draw every effect that is playing now. Answers whether any was drawn */
export default function paintEffects(
  target: CanvasRenderingContext2D,
  effects: readonly MotionEffect[],
  frame: { board: FloorBoard; placer: OverlayPlacer; width: number; now: number },
): boolean {
  const { board, placer, width, now } = frame;
  const originX = board.origin[0] - board.place;
  const originY = board.origin[1];
  let drawn = false;

  for (const effect of effects) {
    const progress = readProgress(effect, now);

    if (progress == null) {
      continue;
    }
    for (const cell of effect.cells) {
      const x = (cell % width) - originX;
      const y = Math.floor(cell / width) - originY;

      if (x < 0 || y < 0 || x >= BOARD_CELLS || y >= BOARD_CELLS) {
        continue;
      }

      const quad = placer.quadOf(y * BOARD_CELLS + x);

      target.save();
      if (effect.kind === 'flash') {
        paintFlash(target, quad, progress);
      } else if (effect.kind === 'crack') {
        paintCrack(target, quad, progress);
      } else if (effect.kind === 'dust') {
        paintDust(target, quad, progress);
      } else {
        // A barrier rises from the ground or sinks back into it
        paintBarrier(target, quad, effect.kind === 'raise' ? progress : 1 - progress);
      }
      target.restore();
      drawn = true;
    }
  }
  return drawn;
}
