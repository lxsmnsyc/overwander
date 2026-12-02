import { type Store, createStore } from '../store';

/**
 * The card that covers a dungeon floor while it loads.
 *
 * It is a plain store with timers, so the interface only draws what it
 * says. The card closes over the screen first (`closing`), and only once
 * it is shut does the floor behind it change. It then holds (`holding`)
 * until the floor has drawn and a least time has passed, so it reads,
 * and lets go after a most time even if the floor never reports. It
 * then opens (`opening`) and is gone
 */

export type TransitPhase = 'closing' | 'holding' | 'opening';

/** What the card says */
export interface TransitState {
  phase: TransitPhase;
  /** True on the way into a dungeon, false between floors */
  entering: boolean;
  /** The floor counted from 1 that the card goes to */
  floor: number;
  /** The floor it leaves, counted from 1, or null on entering */
  from: number | null;
}

export interface TransitTimes {
  /** Closing: the card covers the screen */
  cover: number;
  /** The least the card is held, from when it is shut, on entering */
  leastEntering: number;
  /** The least the card is held, from when it is shut, between floors */
  leastStairs: number;
  /** The most it is held waiting for the floor */
  most: number;
  /** Opening: the card goes */
  reveal: number;
}

/** Field Kit's `--motion-base`, a little over a `--motion-scene`, and its exit */
export const TRANSIT_TIMES: TransitTimes = {
  cover: 240,
  leastEntering: 900,
  leastStairs: 700,
  most: 5000,
  reveal: 392,
};

export interface Transit {
  state: Store<TransitState | null>;
  /** Start a card; one already up is replaced */
  begin: (card: Omit<TransitState, 'phase'>) => void;
  /** The floor behind the card has drawn */
  ready: () => void;
  /** Drop the card at once, for a run that closed under it */
  cancel: () => void;
  dispose: () => void;
}

export default function createTransit(times: TransitTimes = TRANSIT_TIMES): Transit {
  const state = createStore<TransitState | null>(null);
  let timers: ReturnType<typeof setTimeout>[] = [];
  let drawn = false;
  let waited = false;
  let ended = false;

  function clear(): void {
    for (const timer of timers) {
      clearTimeout(timer);
    }
    timers = [];
  }

  function later(run: () => void, ms: number): void {
    timers.push(setTimeout(run, ms));
  }

  function open(): void {
    const current = state.get();

    if (current?.phase !== 'holding' || ended) {
      return;
    }
    ended = true;
    state.set({ ...current, phase: 'opening' });
    later(() => {
      state.set(null);
    }, times.reveal);
  }

  /** Open once the floor has drawn and the least time is up */
  function check(): void {
    if (drawn && waited) {
      open();
    }
  }

  return {
    state,
    begin: (card) => {
      clear();
      drawn = false;
      waited = false;
      ended = false;
      state.set({ ...card, phase: 'closing' });
      later(() => {
        const current = state.get();

        if (current == null) {
          return;
        }
        state.set({ ...current, phase: 'holding' });
        later(
          () => {
            waited = true;
            check();
          },
          card.entering ? times.leastEntering : times.leastStairs,
        );
        later(open, times.most);
      }, times.cover);
    },
    ready: () => {
      if (state.get()?.phase === 'holding') {
        drawn = true;
        check();
      }
    },
    cancel: () => {
      clear();
      state.set(null);
    },
    dispose: clear,
  };
}
