import type { CellPlacing } from '../overworld/chunk-view';
import type { MotionView } from '../../game/dungeon/motion';
import type { DungeonWalk } from '../../game/dungeon/store';
import type { FloorBoard } from './board-floor';
import paintOverlay, { type OverlayPlacer } from './draw';

/**
 * The loop of the canvas over a dungeon floor: every frame, since the
 * board under it slides a cell at a time and its light moves with the
 * player, it clears and draws the puzzle tiles and the calling foe's
 * mark where the board says the cells are now. The floor itself is the
 * board's chunk view.
 *
 * The board is measured once a frame (`CellPlacing.measure`) and so is
 * the overlay's own box. Sized in CSS pixels, as the board's points are,
 * and drawn in device pixels through the context's transform, so a phone
 * gets sharp marks and a resize or a turned phone is drawn at once.
 */

export interface FloorOverlayProps {
  walk: DungeonWalk | null;
  board: FloorBoard | null;
  /** What the chunk view hands up, or null until it has */
  placing: CellPlacing | null;
  calling: string | null;
  /** What a step is playing out, for the effects over cells */
  motion?: MotionView | null;
}

export interface FloorOverlay {
  dispose: () => void;
}

export default function createFloorOverlay(
  canvas: HTMLCanvasElement,
  props: FloorOverlayProps,
): FloorOverlay {
  const context = canvas.getContext('2d');
  let live = true;
  let frameId = 0;
  /** Whether the last frame drew anything, so an empty one is cleared once and left */
  let marked = true;

  function tick(now: number): void {
    if (!live) {
      return;
    }
    frameId = requestAnimationFrame(tick);

    const { walk, board, placing } = props;

    if (context == null) {
      return;
    }

    const ratio = globalThis.devicePixelRatio || 1;
    const box = canvas.getBoundingClientRect();
    const wide = Math.max(1, Math.round(box.width * ratio));
    const tall = Math.max(1, Math.round(box.height * ratio));

    if (canvas.width !== wide || canvas.height !== tall) {
      canvas.width = wide;
      canvas.height = tall;
      marked = true;
    }
    if (marked) {
      context.setTransform(1, 0, 0, 1, 0, 0);
      context.clearRect(0, 0, canvas.width, canvas.height);
      marked = false;
    }

    const measured = placing?.measure() ?? null;

    if (walk == null || board == null || measured == null) {
      return;
    }

    // The board answers in client pixels; the overlay draws in its own
    const placer: OverlayPlacer = {
      spotOf: (cell) => {
        const spot = measured.spotOf(cell);

        return { x: spot.x - box.left, y: spot.y - box.top };
      },
      quadOf: (cell) => {
        const corners: { x: number; y: number }[] = [];

        for (const corner of measured.quadOf(cell)) {
          corners.push({ x: corner.x - box.left, y: corner.y - box.top });
        }
        return corners;
      },
      lightAt: measured.lightAt,
    };

    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    marked = paintOverlay(context, {
      walk,
      board,
      placer,
      calling: props.calling,
      clock: now,
      effects: props.motion?.effects,
    });
  }

  frameId = requestAnimationFrame(tick);

  return {
    dispose: () => {
      live = false;
      cancelAnimationFrame(frameId);
    },
  };
}
