import { describe, expect, it } from 'vitest';
import { renderToString } from '@solidjs/web';
import StairLeaderboard, {
  describeOwnBest,
} from '../../../src/components/overworld/dungeon/stair-board';
import type { StairBoard, StairBoardEntry } from '../../../src/data/overworld/dungeon-stair';
import { LIST_PAGE } from '../../../src/components/styled';

/**
 * The Endless Stair's leaderboard in its entrance: the player's own
 * line, the empty board's fallback, and a board longer than a page
 * drawn one page at a time.
 */

function createEntries(count: number): StairBoardEntry[] {
  const entries: StairBoardEntry[] = [];

  for (let at = 0; at < count; at++) {
    entries.push({ nickname: `climber-${at + 1}`, best: 100 - at, rank: at + 1 });
  }
  return entries;
}

describe('the Stair leaderboard', () => {
  it('says the empty board and a player with no best yet', () => {
    const board: StairBoard = { top: [], own: null };
    const drawn = renderToString(() => <StairLeaderboard board={board} />);

    expect(drawn).toContain('Nobody has climbed the Stair yet.');
    expect(drawn).toContain(describeOwnBest(board));
    expect(describeOwnBest(board)).toContain('no best floor yet');
  });

  it('says the player’s own best and rank', () => {
    expect(describeOwnBest({ top: [], own: { best: 12, rank: 4 } })).toBe(
      'Your best: floor 12, rank 4.',
    );
  });

  it('draws one page of a long board, with the pager', () => {
    const board: StairBoard = { top: createEntries(LIST_PAGE + 5), own: null };
    const drawn = renderToString(() => <StairLeaderboard board={board} />);

    expect(drawn).toContain('climber-1<');
    expect(drawn).toContain(`climber-${LIST_PAGE}<`);
    expect(drawn).not.toContain(`climber-${LIST_PAGE + 1}<`);
    expect(drawn).not.toContain('Nobody has climbed');
    // The pager's buttons are the only buttons the board draws
    expect(drawn).toContain('<button');
  });
});
