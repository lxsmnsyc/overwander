/**
 * The light a lit emblem gives off, painted once and shared by both boards.
 *
 * The board's camera is an orthographic oblique projection, so there is no
 * parallax to tell a disc floating over a gate from one printed on it. The
 * emblem reads as a light source through the light it throws instead: a halo
 * that breathes with the beam, rays turning slowly behind it, and a pool of
 * light on the dais under it. All of it is added to what is already drawn.
 */

/** How wide the halo and the rays are, in emblem widths */
export const HALO_SPAN = 2.9;
export const RAYS_SPAN = 3.8;

/** How many pixels across each is painted. They are smooth, so they scale well */
export const HALO_PIXELS = 96;
export const RAYS_PIXELS = 128;

/** How many rays there are */
const RAY_COUNT = 10;

/** The halo and the rays at their brightest, before the beam's pulse */
export const HALO_ALPHA = 0.7;
export const RAYS_ALPHA = 0.42;

/** How far the pool of light on the dais reaches, in cells, and how bright it is */
export const POOL_REACH = 0.48;
export const POOL_ALPHA = 0.5;

/** Read `#rrggbb` as its three channels */
function readHex(colour: string): [number, number, number] {
  const value = Number.parseInt(colour.slice(1), 16);

  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

function writeRgba(colour: string, alpha: number): string {
  const [red, green, blue] = readHex(colour);

  return `rgba(${red}, ${green}, ${blue}, ${alpha})`;
}

/**
 * The halo: a bloom round the disc, faint behind the disc itself so it never
 * washes the art out, brightest just past its rim and fading to nothing
 */
export function paintHalo(target: CanvasRenderingContext2D, colour: string): void {
  const middle = HALO_PIXELS / 2;
  const bloom = target.createRadialGradient(middle, middle, 0, middle, middle, middle);

  target.clearRect(0, 0, HALO_PIXELS, HALO_PIXELS);
  bloom.addColorStop(0, writeRgba(colour, 0.2));
  bloom.addColorStop(0.3, writeRgba(colour, 0.35));
  bloom.addColorStop(0.4, writeRgba(colour, 0.95));
  bloom.addColorStop(0.55, writeRgba(colour, 0.5));
  bloom.addColorStop(0.78, writeRgba(colour, 0.14));
  bloom.addColorStop(1, writeRgba(colour, 0));
  target.fillStyle = bloom;
  target.fillRect(0, 0, HALO_PIXELS, HALO_PIXELS);
}

/** The rays: wedges of light from the middle, long and short by turns, fading as they go out */
export function paintRays(target: CanvasRenderingContext2D, colour: string): void {
  const middle = RAYS_PIXELS / 2;
  const fade = target.createRadialGradient(middle, middle, 0, middle, middle, middle);

  target.clearRect(0, 0, RAYS_PIXELS, RAYS_PIXELS);
  fade.addColorStop(0, writeRgba(colour, 0));
  fade.addColorStop(0.25, writeRgba(colour, 0.9));
  fade.addColorStop(1, writeRgba(colour, 0));
  target.fillStyle = fade;
  for (let ray = 0; ray < RAY_COUNT; ray += 1) {
    const angle = (ray / RAY_COUNT) * Math.PI * 2;
    const half = ray % 2 === 0 ? 0.13 : 0.07;
    const reach = ray % 2 === 0 ? middle : middle * 0.78;

    target.beginPath();
    target.moveTo(middle, middle);
    target.arc(middle, middle, reach, angle - half, angle + half);
    target.closePath();
    target.fill();
  }
}
