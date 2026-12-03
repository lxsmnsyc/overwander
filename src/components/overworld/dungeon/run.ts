import { settleDungeonFight } from '../../../auth/dungeon';
import type { Species } from '../../../data/ids/species';
import type { ItemStack } from '../../../data/overworld/item-pool';
import createDungeonStore, {
  type DungeonDeps,
  type DungeonNotice,
  type DungeonStore,
  type DungeonWalk,
} from '../../../game/dungeon/store';
import type { ActiveBattle } from '../../../game/session/types';
import { createStore } from '../../../game/store';
import type {
  DungeonClearAnswer,
  DungeonClearPrize,
  DungeonFightResult,
  DungeonRunRecord,
} from '../../../model/dungeon-record';
import type { FightRental } from '../../../game/dungeon/entry';
import { findKeyPartner } from '../../../overworld/npcs/partners';
import type { TrailGift, TrailPartner } from '../../../data/overworld/dungeon-trail';
import type { FloorDoorKind, FloorFoe } from '../../../overworld/dungeon/floor';
import { readPartyBlocks } from './party';

/**
 * The one dungeon store the game holds, and what the run has paid so far.
 *
 * It lives outside the board on purpose. A battle takes the page and
 * unmounts the board, and the walk has to be standing where it was when
 * the board comes back: the fight's foe is still marked as fighting,
 * and `fought` is what settles it. The store's callbacks go to whichever
 * board is mounted (`attachDungeonBoard`); with none mounted, a prompt
 * is declined and a notice dropped.
 */

/** What the mounted board does for the store */
export type DungeonBoard = Omit<DungeonDeps, 'fieldMoves'>;

/** What a run has paid, for the result dialog */
export interface DungeonTally {
  run: string | null;
  gold: number;
  items: ItemStack[];
  /** The highest floor stood on, 0 the first */
  floor: number;
  /** What a Companion Trail partner handed over at the exit, on the first clear */
  gift?: { partner: TrailPartner; gift: TrailGift };
  /** What a lair's clear left to catch, on the clear that left it */
  waiting?: Species;
}

const EMPTY_TALLY: DungeonTally = { run: null, gold: 0, items: [], floor: 0 };

/**
 * The field-move blocks each run's party can clear, read once from the
 * locked party and kept for every floor of the run, until the run ends
 */
const CLEARED = new Map<string, Promise<ReadonlySet<FloorDoorKind>>>();

/** The blocks a run's party clears; a read that fails is asked again on the next floor */
async function readClearing(run: DungeonRunRecord): Promise<ReadonlySet<FloorDoorKind>> {
  let read = CLEARED.get(run.id);

  if (read == null) {
    read = readPartyBlocks(run.party);
    CLEARED.set(run.id, read);
    // A read that failed is not kept, so the next floor asks again; the floor stays shut meanwhile
    read.catch(() => {
      CLEARED.delete(run.id);
    });
  }
  return read;
}

let board: DungeonBoard | null = null;

/**
 * A run that closed while no board was mounted (a fight lost on the
 * battle screen ends the run there), kept so the next board to mount
 * still says how it ended
 */
let unsaid: DungeonClearAnswer | null = null;

/**
 * Notices given while no board was mounted (the heal after a fight),
 * said by the next board, and only for the run they were given in
 */
let unheard: { run: string; notice: DungeonNotice }[] = [];

/** Say a notice on the mounted board, or keep it for the next one */
function sayNotice(run: string, notice: DungeonNotice): void {
  if (board == null) {
    unheard.push({ run, notice });
    return;
  }
  board.notify(notice);
}

/** Drop the kept notices of every run but this one, or all of them */
function dropUnheard(keep: string | null): void {
  const kept: { run: string; notice: DungeonNotice }[] = [];

  for (const held of unheard) {
    if (held.run === keep) {
      kept.push(held);
    }
  }
  unheard = kept;
}

export const dungeonTally = createStore<DungeonTally>(EMPTY_TALLY);

/** Count a run's paid items, starting a fresh tally for a new run */
function addToTally(run: DungeonRunRecord, gold: number, items: ItemStack[]): void {
  const current = dungeonTally.get();
  const base = current.run === run.id ? current : { ...EMPTY_TALLY, run: run.id };

  dungeonTally.set({
    ...base,
    run: run.id,
    gold: base.gold + gold,
    items: [...base.items, ...items],
    floor: Math.max(base.floor, run.floor),
  });
}

/** Count what an Endless Stair milestone paid toward the run's result: its gold and its cap */
export function tallyMilestone(run: DungeonRunRecord, prize: DungeonClearPrize): void {
  const gift = prize.gift;

  addToTally(
    run,
    prize.gold,
    gift != null && 'item' in gift ? [{ item: gift.item, amount: 1 }] : [],
  );
}

export const dungeonRun: DungeonStore = createDungeonStore({
  fieldMoves: readClearing,
  engage: async (foe: FloorFoe, spotted: boolean, rental: FightRental | null) =>
    board?.engage(foe, spotted, rental) ?? false,
  fight: (battle: ActiveBattle) => {
    board?.fight(battle);
  },
  found: (items: ItemStack[]) => {
    const run = dungeonRun.walk.get()?.run;

    if (run != null) {
      addToTally(run, 0, items);
    }
    board?.found(items);
  },
  notify: (notice) => {
    // An Endless Stair milestone's cap and gold count toward the result
    if (notice.kind === 'milestone') {
      const run = dungeonRun.walk.get()?.run;

      if (run != null) {
        tallyMilestone(run, notice.prize);
      }
    }
    board?.notify(notice);
  },
  closed: (run: DungeonClearAnswer) => {
    // A run that ended says nothing more on a later board
    dropUnheard(null);
    addToTally(run, run.prize?.gold ?? 0, []);
    // The partner's gift, named on the result
    const gift = run.prize?.gift;
    const partner = gift == null ? null : findKeyPartner(run.ref.key);

    if (gift != null && partner != null) {
      dungeonTally.set({ ...dungeonTally.get(), gift: { partner, gift } });
    }
    // A lair's legendary, waiting to be caught once the result is closed
    const waiting = run.prize?.encounter?.species;

    if (waiting != null) {
      dungeonTally.set({ ...dungeonTally.get(), waiting });
    }
    // A title, a legend's mark or a symbol the clear hung, said before the result
    const award = run.prize?.award;

    if (award != null) {
      sayNotice(run.id, { kind: 'award', award });
    }
    if (board == null) {
      unsaid = run;
      return;
    }
    board.closed(run);
  },
});

// A development build lets the console walk into a run `pnpm dungeon:open` wrote:
// `await __dungeon.resume(ref)`. A production build drops this branch
if (import.meta.env.DEV) {
  Object.assign(globalThis, { __dungeon: { resume: dungeonRun.resume, store: dungeonRun } });
}

// Every floor stood on counts toward the floor the result names
dungeonRun.walk.subscribe((walk) => {
  const current = dungeonTally.get();

  // A run that ended or was left keeps no read of its party
  for (const id of CLEARED.keys()) {
    if (walk?.run.id !== id) {
      CLEARED.delete(id);
    }
  }

  // Notices kept for another run are not this one's to say
  if (walk != null) {
    dropUnheard(walk.run.id);
  }

  if (walk != null && (current.run !== walk.run.id || current.floor < walk.run.floor)) {
    addToTally(walk.run, 0, []);
  }
});

/**
 * Whether a board mounting now starts with the world put away under a
 * floor: it does while a run is open, as on coming back from a fight
 */
export function readCovered(walk: DungeonWalk | null): boolean {
  return walk != null;
}

/** Hand the store's callbacks to a mounted board; returns the detach */
export function attachDungeonBoard(next: DungeonBoard): () => void {
  board = next;

  // A close nobody was there to hear, said now
  const pending = unsaid;

  unsaid = null;
  // And the notices nobody heard, before it
  const notices = unheard;

  unheard = [];
  for (const held of notices) {
    next.notify(held.notice);
  }
  if (pending != null) {
    next.closed(pending);
  }
  return () => {
    if (board === next) {
      board = null;
    }
  };
}

/**
 * Settle a fight with the walk: count its gold and prize, then let the
 * store mark the foe beaten, close a lost run or clear the last boss.
 * The battle screen calls this with `settleDungeonFight`'s answer
 */
export function settleDungeonWalk(result: DungeonFightResult): void {
  addToTally(result.run, result.gold, result.prize?.items ?? []);

  // The trail's partner, or the Endless Stair, healed the party after this win: said where it happened
  if (result.healed === true) {
    sayNotice(result.run.id, { kind: 'healed', partner: findKeyPartner(result.run.ref.key) });
  }
  // A League member's mark, said where it was won
  if (result.award != null) {
    sayNotice(result.run.id, { kind: 'award', award: result.award });
  }
  dungeonRun.fought(result);
}

/** The settles already sent, by battle, so the reward and the way out share one */
const SETTLING = new Map<string, Promise<DungeonFightResult | null>>();

/**
 * Settle a dungeon fight the battle screen is done with, however it
 * ended: a win, a loss, or walking out of it, which the server counts
 * as a loss. Sent once per battle, whichever of the reward and the
 * leaving asks first. A settle that fails lets the walk go, so the
 * floor is never held on a fight nobody can settle
 */
export async function settleDungeonBattle(
  dungeon: { run: string; foe: string },
  battle: string,
): Promise<DungeonFightResult | null> {
  const sent = SETTLING.get(battle);

  if (sent != null) {
    return sent;
  }

  const settling = settleDungeonFight(dungeon.run, dungeon.foe, battle).then(
    (result) => {
      settleDungeonWalk(result);
      return result;
    },
    () => {
      SETTLING.delete(battle);
      dungeonRun.release(dungeon.foe);
      return null;
    },
  );

  SETTLING.set(battle, settling);
  return settling;
}
