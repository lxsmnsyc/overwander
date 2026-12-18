import { stepEffectTime } from '../../canvas/effect-clock';
import { quantizeImage } from '../../canvas/pixel-look';

/**
 * The frame logic of a DOM sprite's aura and sparkle canvases. Each is
 * painted one canvas pixel per sheet pixel and shown pixelated, so its
 * texels are the sprite's own pixels, and it repaints only when the
 * sprite clock steps.
 */

/** The canvas size for a box in sheet pixels: one canvas pixel per sheet pixel, at least one */
export function getAuraCanvasSize(area: { width: number; height: number }): {
  width: number;
  height: number;
} {
  return {
    width: Math.max(1, Math.ceil(area.width)),
    height: Math.max(1, Math.ceil(area.height)),
  };
}

/** What an aura canvas last painted: the step it showed and the size it was */
export interface AuraFrame {
  step: number | null;
  width: number;
  height: number;
}

export function createAuraFrame(): AuraFrame {
  return { step: null, width: 0, height: 0 };
}

/**
 * The stepped time to paint at, or null when the canvas already shows
 * it: the time has not reached the next sprite-clock step and the canvas
 * has kept its size
 */
export function takeAuraStep(
  frame: AuraFrame,
  played: number,
  size: { width: number; height: number },
): number | null {
  const step = stepEffectTime(played);

  if (step === frame.step && size.width === frame.width && size.height === frame.height) {
    return null;
  }
  frame.step = step;
  frame.width = size.width;
  frame.height = size.height;
  return step;
}

/** Cut what was painted on a canvas to the look, in place */
export function cutToLook(context: CanvasRenderingContext2D, width: number, height: number): void {
  const image = context.getImageData(0, 0, width, height);

  quantizeImage(image);
  context.putImageData(image, 0, 0);
}
