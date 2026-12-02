import { For, Show, createSignal } from 'solid-js';
import type { JSX } from '@solidjs/web';
import type { HallOfFameEntry } from '../../../data/overworld/dungeon-elite-four';
import { AWARD_NAMES } from '../../../data/awards';
import {
  FRONTIER_BRAIN_NAMES,
  FRONTIER_BRAIN_TITLES,
  FRONTIER_FACILITY_NAMES,
  FRONTIER_GREETINGS,
  FrontierRule,
  LEGEND_NAMES,
} from '../../../data/overworld/experts';
import {
  type DungeonEntry,
  type FrontierHouse,
  findLairSeat,
  findSummitSeat,
  isSummitEntry,
} from '../../../game/dungeon/entry';
import { describeHouseRule } from '../../../game/overworld/challengers';
import type { Spawn } from '../../../overworld/chunk-snapshot';
import { levelInBand } from '../../../overworld/encounter';
import { FRONTIER_PARTY_LEVELS } from '../../../overworld/stop/levels';
import { m } from '../../../i18n/paraglide/messages.js';
import CatchBox, { type BoxEntry } from '../../catches/CatchBox';
import { getPartnerNpc } from '../../../overworld/npcs/partners';
import { getSpeciesData } from '../../../data/species';
import { bossName } from '../../../data/overworld/syndicate';
import {
  DUNGEON_WINDOW,
  DungeonKind,
  type DungeonRunRecord,
  RUN_PARTY_LIMIT,
  getSharedWindow,
} from '../../../model/dungeon-record';
import type { FloorFoe } from '../../../overworld/dungeon/floor';
import { formatNumber, formatRelative } from '../../../i18n/format';
import { describeItem } from '../../details';
import { defineForm } from '../../forms/form';
import ItemSprite from '../../items/ItemSprite';
import { Button, DialogActions, LIST_PAGE, Note, Status, createPager } from '../../styled';
import { DockNote } from '../../forms/terms';
import type { DungeonTally } from './run';
import StairLeaderboard from './stair-board';
import { nameDungeonKind, nameFoe, sayDungeon } from './words';

/**
 * The dungeon's questions, each an action form: the entrance, a foe's
 * challenge, the guarded stairs, the run's result and leaving it. Each
 * draws its own lines and dock; whoever opens it awaits the answer
 */

/** Why the last open was refused, said over the entrance when it opens again */
export type EntryNotice = 'locked' | 'busy' | 'barred' | null;

/** The line each refusal says */
const NOTICE_LINES = {
  locked: 'entry_locked',
  busy: 'entry_busy',
  barred: 'entry_barred',
} as const;

/** The refusal said over the entrance: a shut Summit says who may climb it */
export function describeRefusal(entry: DungeonEntry, notice: EntryNotice): string | null {
  if (notice == null) {
    return null;
  }
  if (notice === 'barred' && isSummitEntry(entry)) {
    return sayDungeon('entry_barred_summit');
  }
  if (notice === 'barred' && entry.ref.kind === DungeonKind.EndlessStair) {
    return sayDungeon('entry_barred_stair');
  }
  // A Frontier house asks for the crown of its own region, by name
  if (notice === 'barred' && entry.frontier != null) {
    return sayDungeon('entry_barred_frontier', {
      title: AWARD_NAMES[FRONTIER_BRAIN_TITLES[entry.frontier.brain]],
    });
  }
  return sayDungeon(NOTICE_LINES[notice]);
}

/**
 * What a Frontier gate says of its house: who keeps it, their greeting,
 * and the rule every fight inside is fought under. Empty at any other gate
 */
export function describeHouse(house: FrontierHouse | undefined): string[] {
  if (house == null) {
    return [];
  }

  const name = FRONTIER_BRAIN_NAMES[house.brain];
  const lines = [
    sayDungeon('frontier_house', { name, house: FRONTIER_FACILITY_NAMES[house.brain] }),
    sayDungeon('brain_says', { name, line: FRONTIER_GREETINGS[house.brain] }),
  ];
  const rule = describeHouseRule(house.rule);

  if (rule !== '') {
    lines.push(rule);
  }
  // The Factory lends every fight's three, so the party only stands at the door
  if (house.rule === FrontierRule.Rented) {
    lines.push(sayDungeon('frontier_rented'));
  }
  return lines;
}

/** Who waits at the top of a Summit, by name, or null at any other gate */
export function nameSummitSeat(entry: DungeonEntry, now: number): string | null {
  const legend = findSummitSeat(entry, now);

  return legend == null ? null : LEGEND_NAMES[legend];
}

/** Who waits at the end of a lair, by name, or null at any other gate */
export function nameLairSeat(entry: DungeonEntry, now: number): string | null {
  const legend = findLairSeat(entry, now);

  return legend == null ? null : getSpeciesData(legend).name;
}

/**
 * What the partner at a Companion Trail gate says, with their name, or
 * null at any other gate. A partner who has given their gift greets an
 * old friend instead of promising it
 */
export function describePartner(entry: DungeonEntry): { name: string; line: string } | null {
  if (entry.partner == null) {
    return null;
  }

  const npc = getPartnerNpc(entry.partner);

  return {
    name: sayDungeon(npc.name),
    line: sayDungeon(entry.gifted === true ? npc.again : npc.greet),
  };
}

/** The line naming a partner's gift on the result, or null when the run was given none */
export function describeGift(tally: DungeonTally): string | null {
  if (tally.gift == null) {
    return null;
  }

  const name = sayDungeon(getPartnerNpc(tally.gift.partner).name);
  const { gift } = tally.gift;

  // An egg goes to the nursery rather than the bag, so the line says where
  if ('egg' in gift) {
    return sayDungeon('result_gift_egg', { name, species: getSpeciesData(gift.egg).name });
  }
  return sayDungeon('result_gift_item', { name, item: describeItem(gift.item) });
}

export interface EntryInput {
  entry: DungeonEntry;
  notice: EntryNotice;
  /** The clock the window is read against */
  now: number;
}

/**
 * What the entrance is asked for: a fresh run on the kind's start floor,
 * a fresh run from floor 1 (`'start'`), or back into the open one
 */
export type EntryAnswer = 'open' | 'start' | 'resume';

/** When a cleared gate opens again: the turn of the window the clear counted in */
export function findReopening(entry: DungeonEntry, now: number): number {
  const window = entry.run?.ref.windowAt ?? getSharedWindow(now);

  return window + DUNGEON_WINDOW;
}

/** The line the entrance says for its state */
export function describeEntry(input: EntryInput): string {
  const { entry } = input;

  if (entry.state === 'resume') {
    return sayDungeon('entry_resume', { floor: (entry.run?.floor ?? 0) + 1 });
  }
  if (entry.state === 'cleared') {
    return sayDungeon('entry_cleared', {
      when: formatRelative(findReopening(entry, input.now), input.now),
    });
  }
  return sayDungeon('entry_open', { max: entry.frontier?.limit ?? RUN_PARTY_LIMIT });
}

/**
 * The League gate's Hall of Fame: who cleared the tower this window,
 * first clear first, paged like any list
 */
function HallOfFame(props: { fame: HallOfFameEntry[] }): JSX.Element {
  const names = createPager(() => props.fame, LIST_PAGE);

  return (
    <Show when={props.fame.length > 0} fallback={<Note>{sayDungeon('fame_empty')}</Note>}>
      <p class="m-0 text-sm font-bold">{sayDungeon('fame_title')}</p>
      <ol class="m-0 flex list-none flex-col gap-1 p-0">
        <For each={names.shown()}>{(entry) => <li class="text-sm">{entry.nickname}</li>}</For>
      </ol>
      {names.controls()}
    </Show>
  );
}

export const DungeonEntryForm = defineForm<EntryInput, EntryAnswer>({
  title: (input) => nameDungeonKind(input.entry.ref.kind),
  prompt: (input) => describeEntry(input),
  view: (props) => (
    <>
      <Status tone="alert" message={describeRefusal(props.input.entry, props.input.notice)} />
      <For each={describeHouse(props.input.entry.frontier)}>{(line) => <Note>{line}</Note>}</For>
      <Show when={nameSummitSeat(props.input.entry, props.input.now)}>
        {(legend) => <Note>{sayDungeon('summit_seat', { name: legend() })}</Note>}
      </Show>
      <Show when={nameLairSeat(props.input.entry, props.input.now)}>
        {(legend) => <Note>{sayDungeon('lair_legend', { name: legend() })}</Note>}
      </Show>
      <Show when={props.input.entry.syndicate}>
        {(syndicate) => <Note>{sayDungeon('hideout_boss', { name: bossName(syndicate()) })}</Note>}
      </Show>
      <Show when={describePartner(props.input.entry)}>
        {(partner) => (
          <Note>{sayDungeon('partner_says', { name: partner().name, line: partner().line })}</Note>
        )}
      </Show>
      <Show when={props.input.entry.fame}>{(fame) => <HallOfFame fame={fame()} />}</Show>
      <Show when={props.input.entry.stair}>{(board) => <StairLeaderboard board={board()} />}</Show>
      <DialogActions>
        <Show when={props.input.entry.state === 'resume'}>
          <Button
            tone="primary"
            onClick={() => {
              props.submit('resume');
            }}
          >
            {sayDungeon('entry_go_in')}
          </Button>
        </Show>
        <Show when={props.input.entry.state === 'open' && props.input.entry.start == null}>
          <Button
            tone="primary"
            onClick={() => {
              props.submit('open');
            }}
          >
            {sayDungeon('entry_choose')}
          </Button>
        </Show>
        <Show when={props.input.entry.state === 'open' && props.input.entry.start != null}>
          <Button
            onClick={() => {
              props.submit('start');
            }}
          >
            {sayDungeon('entry_from_start')}
          </Button>
          <Button
            tone="primary"
            onClick={() => {
              props.submit('open');
            }}
          >
            {sayDungeon('entry_landing')}
          </Button>
        </Show>
        <Button onClick={props.cancel}>{props.leave}</Button>
      </DialogActions>
    </>
  ),
});

export interface EngageInput {
  foe: FloorFoe;
  /** Whether the foe saw the player, rather than being walked into or faced */
  spotted: boolean;
  /**
   * What the Factory lays out for this fight, where the house lends the
   * party; the picks are places in this list. Left out everywhere else
   */
  rental?: { offer: Spawn[]; size: number };
}

/**
 * The Factory's table as squares. They are not catches and have no
 * records: a square needs a species, a level and a name to be read out by
 */
function listCrate(offer: Spawn[], taken: readonly number[]): BoxEntry[] {
  const squares: BoxEntry[] = [];

  for (const [at, [species, , traitValue]] of offer.entries()) {
    const level = levelInBand(traitValue, FRONTIER_PARTY_LEVELS);

    squares.push({
      id: `${at}`,
      species,
      shiny: false,
      female: false,
      egg: false,
      progress: 0,
      fainted: false,
      mark: taken.includes(at) ? ('picked' as const) : undefined,
      level,
      label: m.ow_lineup_square({ species: getSpeciesData(species).name, level }),
    });
  }
  return squares;
}

/** Take a place off the table, or put it back; the hand holds at most `size` */
function togglePick(held: readonly number[], at: number, size: number): number[] {
  const kept: number[] = [];

  for (const one of held) {
    if (one !== at) {
      kept.push(one);
    }
  }
  if (kept.length < held.length) {
    return kept;
  }
  return held.length >= size ? [...held] : [...held, at];
}

/**
 * A foe's challenge. Answers true to fight with the run's party, or the
 * places taken off the Factory's table where the house lends the party
 */
export const DungeonEngageForm = defineForm<EngageInput, true | number[]>({
  title: (input) => nameFoe(input.foe),
  prompt: (input) => sayDungeon(input.spotted ? 'engage_spotted' : 'engage_faced'),
  // No way out by design: a foe that has spotted the player (or that the
  // player walked into) is fought, so Escape and the overlay do nothing
  // and the dock holds the one button
  insistent: true,
  view: (props) => {
    const [taken, setTaken] = createSignal<number[]>([]);
    const size = (): number => props.input.rental?.size ?? 0;

    return (
      <>
        <Show when={props.input.rental}>
          {(rental) => (
            <div class="flex flex-col gap-2">
              <p class="m-0 text-sm font-bold">{sayDungeon('engage_rent', { size: size() })}</p>
              <CatchBox
                entries={listCrate(rental().offer, taken())}
                capacity={rental().offer.length}
                columns={3}
                tone="gold"
                onOpen={(id) => {
                  setTaken((held) => togglePick(held, Number(id), size()));
                }}
              />
            </div>
          )}
        </Show>
        <DialogActions
          note={
            props.input.rental == null ? undefined : (
              <DockNote>{m.counter_note_picked({ count: taken().length, max: size() })}</DockNote>
            )
          }
        >
          <Button
            tone="primary"
            disabled={props.input.rental != null && taken().length !== size()}
            onClick={() => {
              props.submit(props.input.rental == null ? true : [...taken()]);
            }}
          >
            {sayDungeon('engage_fight')}
          </Button>
        </DialogActions>
      </>
    );
  },
});

/** The stairs, shut while their guard stands. One way out, back onto the floor */
export const DungeonStairsForm = defineForm<null, never>({
  title: () => sayDungeon('stairs_title'),
  prompt: () => sayDungeon('stairs_guarded'),
  view: (props) => (
    <DialogActions>
      <Button onClick={props.cancel}>{sayDungeon('stairs_ok')}</Button>
    </DialogActions>
  ),
});

export interface ResultInput {
  run: DungeonRunRecord;
  tally: DungeonTally;
}

/** The heading a closed run is given, by how it ended */
export function nameResult(run: DungeonRunRecord): string {
  if (run.status === 'cleared') {
    return sayDungeon('result_cleared');
  }
  return sayDungeon(run.status === 'failed' ? 'result_failed' : 'result_left');
}

/** What the run paid, counted for this run only */
export function readTally(input: ResultInput): DungeonTally {
  return input.tally.run === input.run.id
    ? input.tally
    : { run: input.run.id, gold: 0, items: [], floor: input.run.floor };
}

export const DungeonResultForm = defineForm<ResultInput, never>({
  title: (input) => nameResult(input.run),
  prompt: (input) => sayDungeon('result_floor', { floor: readTally(input).floor + 1 }),
  view: (props) => {
    const tally = (): DungeonTally => readTally(props.input);
    // A long run finds a lot, so the finds are paged like any list
    const finds = createPager(() => tally().items, LIST_PAGE);

    return (
      <>
        <Status
          message={
            tally().gold > 0
              ? sayDungeon('result_gold', { gold: formatNumber(tally().gold) })
              : null
          }
        />
        <Show when={describeGift(tally())}>{(line) => <Note>{line()}</Note>}</Show>
        <Show when={tally().waiting}>
          {(species) => (
            <Note>{sayDungeon('result_catch', { species: getSpeciesData(species()).name })}</Note>
          )}
        </Show>
        <Show
          when={tally().items.length > 0}
          fallback={<Note>{sayDungeon('result_nothing')}</Note>}
        >
          <p class="m-0 text-sm font-bold">{sayDungeon('result_found')}</p>
          <ul class="m-0 flex list-none flex-col gap-1 p-0">
            <For each={finds.shown()}>
              {(stack) => (
                <li class="flex items-center gap-2 text-sm">
                  <ItemSprite item={stack.item} size={24} label="" />
                  <span>
                    {describeItem(stack.item)} ×{stack.amount}
                  </span>
                </li>
              )}
            </For>
          </ul>
          {finds.controls()}
        </Show>
        <DialogActions>
          <Button onClick={props.cancel}>{sayDungeon('result_done')}</Button>
        </DialogActions>
      </>
    );
  },
});

export const DungeonLeaveForm = defineForm<null, true>({
  title: () => sayDungeon('leave_title'),
  prompt: () => sayDungeon('leave_prompt'),
  view: (props): JSX.Element => (
    <DialogActions>
      <Button
        tone="danger"
        onClick={() => {
          props.submit(true);
        }}
      >
        {sayDungeon('leave_confirm')}
      </Button>
      <Button onClick={props.cancel}>{props.leave}</Button>
    </DialogActions>
  ),
});
