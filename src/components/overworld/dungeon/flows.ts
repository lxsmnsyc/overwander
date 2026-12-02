import type { DungeonEntry, FightRental } from '../../../game/dungeon/entry';
import type { DungeonNotice, DungeonStore } from '../../../game/dungeon/store';
import type { DungeonClearPrize, DungeonRunRecord } from '../../../model/dungeon-record';
import { getPartnerNpc } from '../../../overworld/npcs/partners';
import type { FloorDoorKind, FloorFoe } from '../../../overworld/dungeon/floor';
import { AWARD_NAMES } from '../../../data/awards';
import describeFailure from '../../../i18n/refusals';
import { m } from '../../../i18n/paraglide/messages.js';
import { formatNumber } from '../../../i18n/format';
import { describeItem } from '../../details';
import type { ActionForm } from '../../forms/form';
import {
  DungeonEngageForm,
  DungeonEntryForm,
  DungeonLeaveForm,
  DungeonResultForm,
  DungeonStairsForm,
  type EntryAnswer,
  type EntryNotice,
} from './forms';
import type { DungeonTally } from './run';
import { type DungeonLine, sayDungeon } from './words';

/**
 * What happens between the dungeon's forms and its store, written
 * against an `ask` that opens a form, so a test can answer the forms
 * without drawing them. The board hands `openForm` in
 */

export type AskForm = <I, R>(form: ActionForm<I, R>, input: I) => Promise<R | null>;

export interface EntryDeps {
  ask: AskForm;
  /** Choose the party; null when the player walks away from the picker */
  pickParty: () => Promise<string[] | null>;
  store: Pick<DungeonStore, 'open' | 'resume'>;
  now: () => number;
}

/**
 * Walk up to an entrance: go back into the open run, or choose a party
 * and open a fresh one. A refusal opens the entrance again with the
 * reason said over it, and a gate the server says is cleared opens again
 * saying so. A call that fails leaves them outside. Resolves whether
 * the player is now inside
 */
export async function enterDungeon(entry: DungeonEntry, deps: EntryDeps): Promise<boolean> {
  let at = entry;
  let notice: EntryNotice = null;

  for (;;) {
    const answer: EntryAnswer | null = await deps.ask(DungeonEntryForm, {
      entry: at,
      notice,
      now: deps.now(),
    });

    if (answer == null) {
      return false;
    }
    if (answer === 'resume') {
      return deps.store.resume(at.ref);
    }

    const party = await deps.pickParty();

    // Back at the entrance, which is where walking away from the picker leaves them
    if (party == null || party.length === 0) {
      notice = null;
      continue;
    }

    // Floor 1 when asked for, else the floor the kind starts the player on,
    // with the partner who met them at a trail gate
    const refused = await deps.store.open(
      at.ref,
      party,
      at.partner,
      answer === 'start' ? 'start' : undefined,
    );

    if (refused == null) {
      return true;
    }
    // The call itself failed and the store has said so: still outside
    if (refused === 'failed') {
      return false;
    }
    if (refused === 'cleared') {
      at = { ...at, state: 'cleared' };
      notice = null;
    } else {
      notice = refused;
    }
  }
}

/**
 * Put a foe's challenge to the player, with the Factory's table where
 * the house lends the party. Resolves whether the fight is taken, or the
 * places taken off the table
 */
export async function askEngage(
  ask: AskForm,
  foe: FloorFoe,
  spotted: boolean,
  rental: FightRental | null = null,
): Promise<boolean | number[]> {
  const answer = await ask(
    DungeonEngageForm,
    rental == null ? { foe, spotted } : { foe, spotted, rental },
  );

  return answer ?? false;
}

/** Ask before leaving; leaves only on a yes */
export async function askLeave(ask: AskForm, store: Pick<DungeonStore, 'leave'>): Promise<boolean> {
  if ((await ask(DungeonLeaveForm, null)) !== true) {
    return false;
  }
  await store.leave();
  return true;
}

/** Say how the run ended and what it paid */
export async function showResult(
  ask: AskForm,
  run: DungeonRunRecord,
  tally: DungeonTally,
): Promise<void> {
  await ask(DungeonResultForm, { run, tally });
}

/** What the board says for a notice: a toast line, or the stairs' own dialog */
export type NoticeSaid =
  | { toast: string; tone: 'neutral' | 'ember' | 'leaf'; title?: string }
  | { stairs: true };

/** What a shut door says, by its kind; a kind that is no field-move block or lock reads as refused */
const BLOCKED_LINES: Record<FloorDoorKind, DungeonLine> = {
  cut: 'blocked_cut',
  smash: 'blocked_smash',
  surf: 'blocked_surf',
  lock: 'blocked_lock',
  key: 'refused',
  switch: 'refused',
  barrier: 'refused',
  seal: 'refused',
};

/**
 * A store notice in words. A stash had before reads as a plain fact,
 * not a failure: it was had this window, by this player in an earlier
 * run or by somebody else a moment ago, and either way it is spent
 */
export function describeNotice(notice: DungeonNotice): NoticeSaid {
  if (notice.kind === 'guarded') {
    return { stairs: true };
  }
  if (notice.kind === 'healed') {
    const line = notice.partner == null ? 'stair_heal' : getPartnerNpc(notice.partner).heal;

    return { toast: sayDungeon(line), tone: 'neutral' };
  }
  if (notice.kind === 'milestone') {
    return { toast: describeMilestone(notice.floor, notice.prize), tone: 'neutral' };
  }
  // An award hung by a win or a clear, said as the single fights said it
  if (notice.kind === 'award') {
    return { title: AWARD_NAMES[notice.award], toast: m.toast_award_won(), tone: 'leaf' };
  }
  if (notice.kind === 'taken') {
    return { toast: sayDungeon('stash_taken'), tone: 'neutral' };
  }
  if (notice.kind === 'key_taken') {
    return { toast: sayDungeon('key_taken'), tone: 'leaf' };
  }
  if (notice.kind === 'blocked') {
    const line = BLOCKED_LINES[notice.door];

    return { toast: sayDungeon(line), tone: 'neutral' };
  }
  if (notice.kind === 'fell') {
    const line = notice.restarted
      ? sayDungeon('fell_restart')
      : sayDungeon('fell_down', { floor: notice.floor + 1 });

    return { toast: line, tone: 'ember' };
  }
  if (notice.kind === 'failed') {
    return { toast: describeFailure(notice.error), tone: 'ember' };
  }
  return { toast: sayDungeon('refused'), tone: 'ember' };
}

/** What an Endless Stair milestone paid, in a line: the floor, the cap and the gold */
export function describeMilestone(floor: number, prize: DungeonClearPrize): string {
  const gift = prize.gift;

  return sayDungeon('stair_milestone', {
    floor,
    item: gift != null && 'item' in gift ? describeItem(gift.item) : '',
    gold: formatNumber(prize.gold),
  });
}

/** The stairs' dialog, for a guarded climb */
export async function showStairs(ask: AskForm): Promise<void> {
  await ask(DungeonStairsForm, null);
}
