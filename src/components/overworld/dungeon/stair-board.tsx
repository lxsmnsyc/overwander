import { For, Show } from 'solid-js';
import type { JSX } from '@solidjs/web';
import type { StairBoard } from '../../../data/overworld/dungeon-stair';
import { formatNumber } from '../../../i18n/format';
import { LIST_PAGE, Note, createPager } from '../../styled';
import { sayDungeon } from './words';

/**
 * The Endless Stair's leaderboard in its entrance: the player's own
 * best and rank, then the best floors of everybody, highest first,
 * paged like any list
 */

/** The player's own line: their best floor and rank, or that they have not climbed yet */
export function describeOwnBest(board: StairBoard): string {
  if (board.own == null) {
    return sayDungeon('stair_own_none');
  }
  return sayDungeon('stair_own', {
    floor: formatNumber(board.own.best),
    rank: formatNumber(board.own.rank),
  });
}

export default function StairLeaderboard(props: { board: StairBoard }): JSX.Element {
  const rows = createPager(() => props.board.top, LIST_PAGE);

  return (
    <>
      <Note>{sayDungeon('stair_rules')}</Note>
      <Note>{describeOwnBest(props.board)}</Note>
      <p class="m-0 text-sm font-bold">{sayDungeon('stair_board_title')}</p>
      <Show
        when={props.board.top.length > 0}
        fallback={<Note>{sayDungeon('stair_board_empty')}</Note>}
      >
        <ol class="m-0 flex list-none flex-col gap-1 p-0">
          <For each={rows.shown()}>
            {(entry) => (
              <li class="flex items-baseline gap-2 text-sm">
                <span class="w-8 shrink-0 text-right tabular-nums">{formatNumber(entry.rank)}</span>
                <span class="min-w-0 flex-1 truncate">{entry.nickname}</span>
                <span class="shrink-0 tabular-nums">
                  {sayDungeon('stair_board_floor', { floor: formatNumber(entry.best) })}
                </span>
              </li>
            )}
          </For>
        </ol>
        {rows.controls()}
      </Show>
    </>
  );
}
