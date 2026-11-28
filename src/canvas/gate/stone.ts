/**
 * The gate's stone, cut from the root sheet (`art/root/image.png`) and kept
 * here as pixels, so a board with a gate needs no sheet of its own and a
 * board without one loads nothing.
 *
 * Each is one tile that repeats both ways: a letter per pixel, read through
 * its palette.
 */
export interface StoneTile {
  width: number;
  height: number;
  palette: Record<string, string>;
  rows: readonly string[];
}

/** The brick courses on every side, cut at (1584, 465), 16 by 16 */
export const BRICK: StoneTile = {
  width: 16,
  height: 16,
  palette: { a: '#c9c9bf', b: '#aeb2a9' },
  rows: [
    'aaabaaaaaaabaaaa',
    'aaabaaaaaaabaaaa',
    'bbbbbbbbbbbbbbbb',
    'baaaaaaabaaaaaaa',
    'baaaaaaabaaaaaaa',
    'baaaaaaabaaaaaaa',
    'bbbbbbbbbbbbbbbb',
    'aaabaaaaaaabaaaa',
    'aaabaaaaaaabaaaa',
    'aaabaaaaaaabaaaa',
    'bbbbbbbbbbbbbbbb',
    'baaaaaaabaaaaaaa',
    'baaaaaaabaaaaaaa',
    'baaaaaaabaaaaaaa',
    'bbbbbbbbbbbbbbbb',
    'aaabaaaaaaabaaaa',
  ],
};

/** The pale slabs on every top, cut at (1496, 562), 16 by 8 */
export const SLAB: StoneTile = {
  width: 16,
  height: 8,
  palette: { b: '#eff0e6', c: '#d9dacc', d: '#c9c9bf' },
  rows: [
    'bbcdcbbbbbcdcbbb',
    'bbbdbbbbbbbdbbbb',
    'bbbdbbbbbbbdbbbb',
    'bbbdbbbbbbbdbbbb',
    'bbbdbbbbbbbdbbbb',
    'bbbdbbbbbbbdbbbb',
    'bbbdbbbbbbbdbbbb',
    'bbbdbbbbbbbdbbbb',
  ],
};

/** A tile as RGBA bytes, top row first */
export function readStoneTile(tile: StoneTile): Uint8Array {
  const bytes = new Uint8Array(tile.width * tile.height * 4);

  for (const [row, line] of tile.rows.entries()) {
    for (let column = 0; column < line.length; column += 1) {
      const value = Number.parseInt((tile.palette[line.charAt(column)] ?? '#ff00ff').slice(1), 16);
      const at = (row * tile.width + column) * 4;

      bytes[at] = (value >> 16) & 0xff;
      bytes[at + 1] = (value >> 8) & 0xff;
      bytes[at + 2] = value & 0xff;
      bytes[at + 3] = 0xff;
    }
  }
  return bytes;
}
