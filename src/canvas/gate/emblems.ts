import { mixColour } from './parts';
import type { GateEmblem } from './registry';

/**
 * The gate emblems and the padlock, as outline icons.
 *
 * They are drawn the way the interface's own icons are
 * (`src/components/icons.tsx`): path data on a 24 unit square, stroked with
 * round caps and joins at one weight, so the emblems and the padlock
 * read as one set with each other and with the rest of the game. Both
 * boards paint them through `paintMedallion`, from this module, so the
 * WebGL scene and the canvas fallback show the same thing.
 *
 * Each is stroked in white on the trim the medallion's disc is filled with,
 * over a shadow of the same stroke in the trim's dark, so it reads against a
 * light trim such as the League's gold. A cleared gate's form is the same
 * paths in greys.
 */

/** The square the path data is written on, as the interface's icons are */
export const EMBLEM_VIEW = 24;

/** The stroke weight of every emblem, in the 24 unit square: one weight for the set */
export const EMBLEM_STROKE = 2;

/** The icons by name: one per style, and the padlock a locked gate shows */
export type EmblemIcon = 'league' | 'lair' | 'summit' | 'trail' | 'stair' | 'frontier' | 'padlock';

/** Each icon's path data, in the 24 unit square */
export const EMBLEM_PATHS: Record<EmblemIcon, readonly string[]> = {
  // A crown: three points over a band, for the League gate
  league: ['M4.5 16.5 3 7.5l4.875 3.75L12 4.5l4.125 6.75L21 7.5l-1.5 9h-15Z', 'M4.5 20.25h15'],
  // A ball in outline: ring, band and button, for a legendary lair
  lair: [
    'M20.25 12a8.25 8.25 0 1 1-16.5 0 8.25 8.25 0 0 1 16.5 0Z',
    'M3.75 12h5.25m6 0h5.25',
    'M14.25 12a2.25 2.25 0 1 1-4.5 0 2.25 2.25 0 0 1 4.5 0Z',
  ],
  // A mountain peak with a flag on its top, for the Summit. Proposed, awaiting the maintainer's approval
  summit: ['M2.25 20.25 9 9.75l3.375 5.25 2.625-3.75 6.75 9H2.25Z', 'M9 9.75V3l4.5 1.875L9 6.75'],
  // Two people side by side, for the Companion Trail. Proposed, awaiting the maintainer's approval
  trail: [
    'M15 19.128a9.38 9.38 0 0 0 2.625.372 9.337 9.337 0 0 0 4.121-.952 4.125 4.125 0 0 0-7.533-2.493M15 19.128v-.003c0-1.113-.285-2.16-.786-3.07M15 19.128v.106A12.318 12.318 0 0 1 8.624 21c-2.331 0-4.512-.645-6.374-1.766l-.001-.109a6.375 6.375 0 0 1 11.964-3.07M12 6.375a3.375 3.375 0 1 1-6.75 0 3.375 3.375 0 0 1 6.75 0Zm8.25 2.25a2.625 2.625 0 1 1-5.25 0 2.625 2.625 0 0 1 5.25 0Z',
  ],
  // Stairs climbing to the right with an arrow off the top, for the Endless Stair. Proposed, awaiting the maintainer's approval
  stair: ['M3 20.25h4.5v-4.5H12v-4.5h4.5V6.75H21', 'M15.75 3h5.25v5.25'],
  // A star, the interface's own, for the Battle Frontier. Proposed, awaiting the maintainer's approval
  frontier: [
    'M11.48 3.499a.562.562 0 0 1 1.04 0l2.125 5.111a.563.563 0 0 0 .475.345l5.518.442c.499.04.701.663.321.988l-4.204 3.602a.563.563 0 0 0-.182.557l1.285 5.385a.562.562 0 0 1-.84.61l-4.725-2.885a.562.562 0 0 0-.586 0L6.982 20.54a.562.562 0 0 1-.84-.61l1.285-5.386a.562.562 0 0 0-.182-.557l-4.204-3.602a.562.562 0 0 1 .321-.988l5.518-.442a.563.563 0 0 0 .475-.345L11.48 3.5Z',
  ],
  // The interface's own lock
  padlock: [
    'M16.5 10.5V6.75a4.5 4.5 0 1 0-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 0 0 2.25-2.25v-6.75a2.25 2.25 0 0 0-2.25-2.25H6.75a2.25 2.25 0 0 0-2.25 2.25v6.75a2.25 2.25 0 0 0 2.25 2.25Z',
  ],
};

/** The stroke on a disc of the trim */
const INK = '#ffffff';

/** The stroke and its shadow once the gate is cleared, on the grey disc */
const GREY_INK = '#e4e4e4';
const GREY_SHADOW = '#3c3c3c';

/** How far the shadow falls below the stroke, in the 24 unit square */
const SHADOW_DROP = 1;

/** Stroke one set of paths, already placed and scaled to the 24 unit square */
function strokePaths(
  target: CanvasRenderingContext2D,
  paths: readonly string[],
  ink: string,
): void {
  target.strokeStyle = ink;
  for (const path of paths) {
    target.stroke(new Path2D(path));
  }
}

/**
 * Paint one icon in the middle of a square `size` pixels across: its shadow
 * in `shadow`, then the stroke in `ink`
 */
export function paintEmblemIcon(
  target: CanvasRenderingContext2D,
  icon: EmblemIcon,
  size: number,
  ink: string,
  shadow: string,
): void {
  const paths = EMBLEM_PATHS[icon];

  target.save();
  target.scale(size / EMBLEM_VIEW, size / EMBLEM_VIEW);
  target.lineWidth = EMBLEM_STROKE;
  target.lineCap = 'round';
  target.lineJoin = 'round';

  // The shadow a little below, then the stroke over it
  target.translate(0, SHADOW_DROP);
  strokePaths(target, paths, shadow);
  target.translate(0, -SHADOW_DROP);
  strokePaths(target, paths, ink);
  target.restore();
}

/** The colours an icon is stroked in on a disc of `trim`, or on the grey disc once cleared */
export function getEmblemInks(trim: string, grey: boolean): { ink: string; shadow: string } {
  if (grey) {
    return { ink: GREY_INK, shadow: GREY_SHADOW };
  }
  return { ink: INK, shadow: mixColour(trim, '#000000', 0.55) };
}

/** The painter a style registers for its icon: white on its trim, grey once cleared */
export function createIconEmblem(icon: Exclude<EmblemIcon, 'padlock'>): GateEmblem {
  return (target, size, trim, grey) => {
    const { ink, shadow } = getEmblemInks(trim, grey);

    paintEmblemIcon(target, icon, size, ink, shadow);
  };
}
