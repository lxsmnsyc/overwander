import { describe, expect, it } from 'vitest';
import { FloorTile } from '../../../src/data/overworld/dungeon-floors';
import { getPainter, hasPainter, paintUnknownTile } from '../../../src/canvas/dungeon/painters';

const FILES = import.meta.glob<{ default?: () => { tile: FloorTile }[] }>(
  '../../../src/canvas/dungeon/painters/*.ts',
  {
    eager: true,
  },
);

describe('the tile painters', () => {
  it('registers every painter file with a factory and skips a helper file without one', () => {
    let factories = 0;
    let helpers = 0;

    for (const [path, file] of Object.entries(FILES)) {
      if (typeof file.default !== 'function') {
        helpers++;
        continue;
      }
      factories++;
      for (const spec of file.default()) {
        expect(hasPainter(spec.tile), path).toBe(true);
        // A registered tile is never drawn as the magenta unknown tile
        expect(getPainter(spec.tile), path).not.toBe(paintUnknownTile);
      }
    }
    // The stair and flight marks are helpers, and the painters after them still register
    expect(helpers).toBeGreaterThan(0);
    expect(factories).toBeGreaterThan(5);
  });

  it('paints the ledge tile, which comes after the helper files in the folder', () => {
    expect(hasPainter(FloorTile.Ledge)).toBe(true);
    expect(getPainter(FloorTile.Ledge)).not.toBe(paintUnknownTile);
  });
});
