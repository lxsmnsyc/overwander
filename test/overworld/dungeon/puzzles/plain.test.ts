import { describe, expect, it } from 'vitest';
import { PuzzleTheme, getPuzzle } from '../../../../src/overworld/dungeon/puzzles/index';
import expectPuzzleContract from './contract';

describe('the plain puzzle theme', () => {
  it('is registered by the glob over puzzles/*.ts', () => {
    expect(getPuzzle(PuzzleTheme.Plain).theme).toBe(PuzzleTheme.Plain);
  });

  it('keeps the puzzle contract', () => {
    expectPuzzleContract(getPuzzle(PuzzleTheme.Plain));
  });
});
