import { Show, createEffect, createSignal, onCleanup, onSettled } from 'solid-js';
import type { JSX } from '@solidjs/web';
import type { Direction as FloorDirection } from '../../../data/overworld/dungeon-floors';
import type { DungeonEntry } from '../../../game/dungeon/entry';
import type { EncounterRecord } from '../../../model/encounter-record';
import type { DungeonStore, DungeonWalk } from '../../../game/dungeon/store';
import createHeldWalk from '../../../game/dungeon/hold';
import createTransit from '../../../game/dungeon/transit';
import type { Floor } from '../../../overworld/dungeon/floor';
import type { ActiveBattle } from '../../../game/session/types';
import type { Store } from '../../../game/store';
import { DungeonKind, RUN_PARTY_LIMIT } from '../../../model/dungeon-record';
import { CAVERN } from '../../../canvas/sky';
import { type Direction, actionOf, forTheGame } from '../../app/keys';
import settings from '../../app/settings';
import createStoreSignal from '../../app/store-signal';
import { PickTeamForm } from '../../forms/pick-team';
import { openForm } from '../../forms/stack';
import sayItems from '../../items/say-items';
import { useToast } from '../../styled';
import FloorCanvas from './FloorCanvas';
import DungeonHud from './Hud';
import DungeonTransition from './Transition';
import { askEngage, askLeave, describeNotice, enterDungeon, showResult, showStairs } from './flows';
import type { PartyMember } from './hud-text';
import readLockedParty from './party';
import type { DungeonBoard, DungeonTally } from './run';

/**
 * A dungeon floor over the board, for as long as a run is open.
 *
 * The world stays mounted under it. The floor fades in over the world
 * when the store has a walk and out again when the run closes, with an
 * opacity transition, so a run closed mid-fade turns back from wherever
 * the fade had got to. The floor takes the keys and presses while it is
 * up: the arrows step on the store's rules at the walking pace, the
 * interact key reaches for the cell ahead, and a press steps toward the
 * cell pressed, or walks to it when it is further than one step
 */

/** A floor direction by key */
const KEY_STEPS: Record<Direction, FloorDirection> = { up: 0, right: 1, down: 2, left: 3 };

export interface DungeonLayerProps {
  store: DungeonStore;
  /** Hand the store's callbacks to this board; returns the detach */
  attach: (board: DungeonBoard) => () => void;
  tally: Store<DungeonTally>;
  charset: string;
  /** Hand a started fight to the battle screen */
  onFight: (battle: ActiveBattle) => void;
  /** The run closed and the player is back on the world */
  onClosed?: () => void;
  /** A cleared lair left a pokemon to catch, once its result has been closed */
  onCatch?: (encounter: EncounterRecord) => void;
  /** Read the locked party for the HUD; the box by default */
  readParty?: (ids: readonly string[]) => Promise<PartyMember[]>;
  /** Bumped when a record changed elsewhere, to read the party again */
  refresh?: number;
}

/** How long the floor takes to fade in or out, a little past the layer's 300 ms transition */
export const DUNGEON_FADE = 320;

/** The way a press at a floor cell points from where the player stands, or null on them */
function findDirectionTo(walk: DungeonWalk, x: number, y: number): FloorDirection | null {
  const width = walk.floor.width;
  const dx = x - (walk.cell % width);
  const dy = y - Math.floor(walk.cell / width);

  if (dx === 0 && dy === 0) {
    return null;
  }
  if (Math.abs(dx) >= Math.abs(dy)) {
    return dx > 0 ? 1 : 3;
  }
  return dy > 0 ? 2 : 0;
}

/** Whether a floor cell is the one right beside the player */
function isBeside(walk: DungeonWalk, x: number, y: number): boolean {
  const width = walk.floor.width;

  return Math.abs(x - (walk.cell % width)) + Math.abs(y - Math.floor(walk.cell / width)) === 1;
}

/**
 * Walk up to a dungeon's entrance: the entry form, then the party
 * picker, then the open. Resolves whether the player is inside
 */
export async function openDungeonEntry(
  entry: DungeonEntry,
  store: Pick<DungeonStore, 'open' | 'resume'>,
): Promise<boolean> {
  return enterDungeon(entry, {
    ask: openForm,
    // A Frontier house takes three a side, one at the Hall
    pickParty: async () =>
      openForm(PickTeamForm, { player: '', max: entry.frontier?.limit ?? RUN_PARTY_LIMIT }),
    store,
    now: () => Date.now(),
  });
}

export default function DungeonLayer(props: DungeonLayerProps): JSX.Element {
  const toast = useToast();
  const walk = createStoreSignal(props.store.walk);
  const busy = createStoreSignal(props.store.busy);
  const motion = createStoreSignal(props.store.motion);
  /** The walk last shown, so the floor fades out over where the player stood */
  const [kept, setKept] = createSignal<DungeonWalk | null>(null);
  const transit = createTransit();
  const card = createStoreSignal(transit.state);
  /** The walk shown until the card has closed over a change of floor, so the old floor stays under it */
  const [held, setHeld] = createSignal<DungeonWalk | null>(null);
  /** The floor, its number and the walk last seen, to tell a new floor from a step on the same one */
  let lastFloor: Floor | null = null;
  let lastNumber = 0;
  let lastWalk: DungeonWalk | null = null;
  /**
   * Whether this layer mounted with a run already open: the board comes
   * back from a fight on the same floor, which is no way in and has no card
   */
  let returning = props.store.walk.get() != null;
  /** The foe whose challenge is up */
  const [calling, setCalling] = createSignal<string | null>(null);
  /** Let go of any held arrow, set once the keys are listened to */
  let stopKeys = (): void => undefined;
  /** Walk to a floor cell, set once the keys are listened to */
  let headFor = (_cell: number): void => undefined;

  onSettled(() =>
    props.attach({
      engage: async (foe, spotted, rental) => {
        stopKeys();
        setCalling(foe.id);
        try {
          return await askEngage(openForm, foe, spotted, rental);
        } finally {
          setCalling(null);
        }
      },
      fight: (battle) => {
        props.onFight(battle);
      },
      found: (items) => {
        sayItems(toast, items);
      },
      notify: (notice) => {
        const said = describeNotice(notice);

        if ('stairs' in said) {
          stopKeys();
          showStairs(openForm).catch(() => undefined);
          return;
        }
        toast.push({ title: said.title, message: said.toast, tone: said.tone });
      },
      closed: (run) => {
        stopKeys();
        props.onClosed?.();
        const waiting = run.prize?.encounter;

        showResult(openForm, run, props.tally.get())
          .then(() => {
            if (waiting != null) {
              props.onCatch?.(waiting);
            }
          })
          .catch(() => undefined);
      },
    }),
  );

  // Kept through the fade out and then let go, so no floor is drawn under nothing
  createEffect(walk, (now) => {
    if (now != null) {
      setKept(now);
      return undefined;
    }

    const letGo = setTimeout(() => {
      if (props.store.walk.get() == null) {
        setKept(null);
      }
    }, DUNGEON_FADE);

    return () => {
      clearTimeout(letGo);
    };
  });

  // A card covers each new floor: entering and every change of floor
  createEffect(walk, (now) => {
    if (now == null) {
      lastFloor = null;
      lastWalk = null;
      transit.cancel();
      return;
    }
    if (returning) {
      returning = false;
      lastFloor = now.floor;
      lastNumber = now.run.floor + 1;
      lastWalk = now;
      return;
    }
    if (now.floor !== lastFloor) {
      const from = lastFloor == null ? null : lastNumber;

      setHeld(lastWalk);
      lastFloor = now.floor;
      lastNumber = now.run.floor + 1;
      stopKeys();
      transit.begin({ entering: from == null, floor: now.run.floor + 1, from });
    }
    lastWalk = now;
  });

  onCleanup(() => {
    transit.dispose();
  });

  /** The card is still closing, so the floor behind it is the old one, or none on entering */
  const covering = (): boolean => card()?.phase === 'closing';
  const shownKind = (): DungeonKind => (walk() ?? kept())?.run.ref.kind ?? DungeonKind.EliteFour;
  const shown = (): DungeonWalk | null => (covering() ? held() : (walk() ?? kept()));

  const leave = (): void => {
    stopKeys();
    askLeave(openForm, props.store).catch(() => undefined);
  };

  /** One step, or reach first when the step is toward what the player already faces */
  const head = (direction: FloorDirection): void => {
    const current = props.store.walk.get();

    if (current?.facing === direction) {
      props.store.reach();
    }
    props.store.step(direction);
  };

  // The keys, for as long as a floor is up. A held arrow steps again at
  // the walking pace rather than at the machine's own key repeat
  onSettled(() => {
    const walking = createHeldWalk(props.store);

    const down = (event: KeyboardEvent): void => {
      if (props.store.walk.get() == null || transit.state.get() != null || !forTheGame(event)) {
        return;
      }

      const action = actionOf(event, settings().keys);

      if (action == null || action === 'menu') {
        return;
      }
      event.preventDefault();
      // The machine's own repeat is the pace's to answer, not a new press
      if (event.repeat) {
        return;
      }
      if (action === 'interact') {
        props.store.reach();
        return;
      }
      walking.press(KEY_STEPS[action]);
    };

    const up = (event: KeyboardEvent): void => {
      const action = actionOf(event, settings().keys);

      if (action != null && action !== 'menu' && action !== 'interact') {
        walking.release(KEY_STEPS[action]);
      }
    };

    stopKeys = walking.stop;
    headFor = walking.headFor;
    globalThis.addEventListener('keydown', down);
    globalThis.addEventListener('keyup', up);
    globalThis.addEventListener('blur', walking.stop);
    return () => {
      walking.stop();
      globalThis.removeEventListener('keydown', down);
      globalThis.removeEventListener('keyup', up);
      globalThis.removeEventListener('blur', walking.stop);
    };
  });

  return (
    <>
      <div
        class={`motion-crossfade absolute inset-0 transition-opacity duration-300
        ${walk() == null ? 'pointer-events-none' : ''}`}
        style={{
          opacity: walk() == null || (covering() && card()?.entering === true) ? 0 : 1,
          'background-color': CAVERN.colour,
        }}
        aria-hidden={walk() == null ? 'true' : undefined}
      >
        <Show when={shown()}>
          {(current) => (
            <>
              <FloorCanvas
                walk={current()}
                motion={motion()}
                charset={props.charset}
                calling={calling()}
                onDrawn={transit.ready}
                onPress={(x, y) => {
                  const direction = findDirectionTo(current(), x, y);

                  if (direction == null) {
                    return;
                  }
                  // A cell beside the player is a step (or a reach); a far one is walked to
                  if (isBeside(current(), x, y)) {
                    head(direction);
                  } else {
                    stopKeys();
                    headFor(y * current().floor.width + x);
                  }
                }}
              />
              <DungeonHud
                walk={current()}
                busy={busy()}
                readParty={props.readParty ?? readLockedParty}
                refresh={props.refresh ?? 0}
                onLeave={leave}
              />
            </>
          )}
        </Show>
      </div>
      <Show when={card()}>
        {(state) => <DungeonTransition state={state()} kind={shownKind()} />}
      </Show>
    </>
  );
}
