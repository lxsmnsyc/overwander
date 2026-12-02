import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { generateFloor } from '../../../src/overworld/dungeon/floor';
import {
  PuzzleTheme,
  getPuzzle,
  registerPuzzle,
} from '../../../src/overworld/dungeon/puzzles/index';
import { checkFloor, hasPairedWalls } from '../../../src/overworld/dungeon/solver';
import { isStairCell } from '../../../src/overworld/dungeon/stairs';

describe('the fallback maze', () => {
  it('is returned when the theme cannot be solved, and still passes checkFloor', () => {
    // A stand-in theme built like a plain room that never solves
    const plain = getPuzzle(PuzzleTheme.Plain);
    registerPuzzle({ ...plain, theme: PuzzleTheme.Ice, solve: () => null });
    for (let seed = 0; seed < 20; seed++) {
      const floor = generateFloor({
        seedKey: `fallback:${seed}`,
        floor: seed % 6,
        kind: 1,
        theme: PuzzleTheme.Ice,
        foes: [
          { tier: 'room', label: 'one' },
          { tier: 'room', label: 'two' },
          { tier: seed % 2 === 0 ? 'guard' : 'boss', label: 'end' },
        ],
      });
      expect(floor.rooms).toHaveLength(1);
      expect(floor.puzzles).toHaveLength(0);
      expect(checkFloor(floor).ok).toBe(true);
      expect(hasPairedWalls(floor.tiles, floor.width, floor.height)).toBe(true);
      expect(floor.foes).toHaveLength(3);
      expect(floor.stairs === null).toBe(seed % 2 === 1);
      expect(isStairCell(floor.tiles, floor.width, floor.entry)).toBe(true);
      if (floor.stairs !== null) {
        expect(isStairCell(floor.tiles, floor.width, floor.stairs)).toBe(true);
      }
    }
  });
});

describe('the dungeon folder', () => {
  it('imports no Solid, component, server-only module or clock', () => {
    const root = join(import.meta.dirname, '../../../src/overworld/dungeon');
    const files: string[] = [];
    const pending = [root];
    for (let folder = pending.pop(); folder; folder = pending.pop()) {
      for (const name of readdirSync(folder)) {
        const path = join(folder, name);
        if (statSync(path).isDirectory()) {
          pending.push(path);
        } else {
          files.push(path);
        }
      }
    }
    expect(files.length).toBeGreaterThan(0);
    for (const path of files) {
      const source = readFileSync(path, 'utf8');
      expect(source, path).not.toMatch(/from ['"](solid-js|@solidjs\/[^'"]*)['"]/);
      expect(source, path).not.toMatch(/components\//);
      expect(source, path).not.toMatch(/server-only/);
      expect(source, path).not.toMatch(/Date\.now|new Date\(|performance\.now|Math\.random/);
    }
  });
});
