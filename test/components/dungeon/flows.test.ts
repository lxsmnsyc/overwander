import { AWARD_NAMES } from '../../../src/data/awards';
import Awards from '../../../src/data/ids/awards';
import { Items } from '../../../src/data/ids/items';
import { flush } from 'solid-js';
import { type Mock, afterEach, describe, expect, it, vi } from 'vitest';
import type * as LocaleModule from '../../../src/i18n/locale';
import type { DungeonEntry } from '../../../src/game/dungeon/entry';
import { createFloorWalk } from '../../../src/game/dungeon/rules';
import type { DungeonStore, DungeonWalk } from '../../../src/game/dungeon/store';
import { rollSummitLegend } from '../../../src/data/overworld/dungeon-summit';
import { LEGEND_NAMES } from '../../../src/data/overworld/experts';
import {
  DUNGEON_WINDOW,
  DungeonKind,
  type DungeonRunRecord,
} from '../../../src/model/dungeon-record';
import type { ActionForm } from '../../../src/components/forms/form';
import { dropFrame, frames, openForm, topFrame } from '../../../src/components/forms/stack';
import {
  type AskForm,
  askEngage,
  askLeave,
  describeNotice,
  enterDungeon,
} from '../../../src/components/overworld/dungeon/flows';
import {
  DungeonEngageForm,
  DungeonEntryForm,
  DungeonLeaveForm,
  DungeonResultForm,
  DungeonStairsForm,
  type EntryInput,
  describeEntry,
  describeRefusal,
  nameResult,
  nameSummitSeat,
  readTally,
} from '../../../src/components/overworld/dungeon/forms';
import { countFoesLeft, describeHud } from '../../../src/components/overworld/dungeon/hud-text';
import { sayDungeon } from '../../../src/components/overworld/dungeon/words';
import { corridorFixture } from '../../dungeon/fixture-floors';

/**
 * The dungeon's forms and what happens between them and the store,
 * answered by a script instead of a player: nothing is drawn
 */

const active = vi.hoisted(() => ({ locale: 'en' }));

vi.mock('../../../src/i18n/locale', async (original) => ({
  ...(await original<typeof LocaleModule>()),
  currentLocale: () => active.locale,
}));

afterEach(() => {
  active.locale = 'en';
});

const REF = { kind: DungeonKind.Lair, key: '1:2:0:0,0:5', cell: 5, windowAt: 0 };

function createRun(change: Partial<DungeonRunRecord> = {}): DungeonRunRecord {
  return {
    id: 'run',
    ref: REF,
    floor: 0,
    status: 'active',
    party: ['a', 'b'],
    partner: null,
    seedKey: 'seed',
    startedAt: 0,
    updatedAt: 0,
    beaten: [],
    ...change,
  };
}

function createWalk(change: Partial<DungeonWalk> = {}): DungeonWalk {
  return {
    ...createFloorWalk(corridorFixture()),
    run: createRun(),
    beaten: new Set(),
    claimed: new Set(),
    engaged: new Set(),
    fighting: null,
    fieldMoves: new Set(),
    ...change,
  };
}

interface Asked {
  form: unknown;
  input: unknown;
}

/** An `ask` that hands back scripted answers in order, writing down what it was asked */
function createScript(answers: unknown[]): { ask: AskForm; asked: Asked[] } {
  const asked: Asked[] = [];
  const queue = [...answers];
  const ask = async <I, R>(form: ActionForm<I, R>, input: I): Promise<R | null> => {
    asked.push({ form, input });
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    return Promise.resolve((queue.shift() ?? null) as R | null);
  };

  return { ask, asked };
}

function createStore(opens: ('cleared' | 'locked' | 'busy' | 'failed' | null)[]): {
  open: Mock<DungeonStore['open']>;
  resume: Mock<DungeonStore['resume']>;
} {
  const queue = [...opens];

  return {
    open: vi.fn<DungeonStore['open']>(async () => Promise.resolve(queue.shift() ?? null)),
    resume: vi.fn<DungeonStore['resume']>(async () => Promise.resolve(true)),
  };
}

/** What the entrance form was opened with */
function readEntryInput(asked: Asked): EntryInput {
  const { input } = asked;

  if (typeof input !== 'object' || input == null || !('entry' in input)) {
    throw new Error('not the entrance form');
  }
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  return input as EntryInput;
}

/** No party chosen: the player walked away from the picker */
async function pickNobody(): Promise<string[] | null> {
  return Promise.resolve(null);
}

/** Choose this party */
function pickParty(party: string[]): () => Promise<string[] | null> {
  return async () => Promise.resolve(party);
}

const OPEN: DungeonEntry = { ref: REF, run: null, state: 'open' };

describe('walking up to an entrance', () => {
  it('goes back into an open run', async () => {
    const { ask } = createScript(['resume']);
    const store = createStore([]);
    const entry: DungeonEntry = { ref: REF, run: createRun({ floor: 2 }), state: 'resume' };

    await expect(
      enterDungeon(entry, { ask, pickParty: pickNobody, store, now: () => 0 }),
    ).resolves.toBe(true);
    expect(store.resume).toHaveBeenCalledWith(REF);
    expect(store.open).not.toHaveBeenCalled();
  });

  it('says a locked party over the entrance and lets the player choose again', async () => {
    const { ask, asked } = createScript(['open', 'open']);
    const store = createStore(['locked', null]);
    const parties = [['a'], ['b', 'c']];

    await expect(
      enterDungeon(OPEN, {
        ask,
        pickParty: async () => Promise.resolve(parties.shift() ?? null),
        store,
        now: () => 0,
      }),
    ).resolves.toBe(true);
    expect(asked).toHaveLength(2);
    expect(asked[0].form).toBe(DungeonEntryForm);
    expect(readEntryInput(asked[0]).notice).toBeNull();
    expect(readEntryInput(asked[1]).notice).toBe('locked');
    expect(store.open).toHaveBeenLastCalledWith(REF, ['b', 'c'], undefined, undefined);
  });

  it('shuts the entrance when the server says the gate is cleared', async () => {
    const { ask, asked } = createScript(['open']);
    const store = createStore(['cleared']);

    await expect(
      enterDungeon(OPEN, { ask, pickParty: pickParty(['a']), store, now: () => 0 }),
    ).resolves.toBe(false);
    expect(readEntryInput(asked[1]).entry.state).toBe('cleared');
  });

  it('stays outside when the open itself fails', async () => {
    const { ask, asked } = createScript(['open']);
    const store = createStore(['failed']);

    await expect(
      enterDungeon(OPEN, { ask, pickParty: pickParty(['a']), store, now: () => 0 }),
    ).resolves.toBe(false);
    // No second asking: the failure was already said, and the player is still at the gate
    expect(asked).toHaveLength(1);
  });

  it('opens from floor 1 when a League gate is asked for its start', async () => {
    const { ask } = createScript(['start']);
    const store = createStore([null]);
    const league: DungeonEntry = {
      ref: { ...REF, kind: DungeonKind.EliteFour },
      run: null,
      state: 'open',
      start: 3,
    };

    await expect(
      enterDungeon(league, { ask, pickParty: pickParty(['a']), store, now: () => 0 }),
    ).resolves.toBe(true);
    expect(store.open).toHaveBeenLastCalledWith(league.ref, ['a'], undefined, 'start');
  });

  it('comes back to the entrance from a picker walked away from', async () => {
    const { ask, asked } = createScript(['open']);
    const store = createStore([]);

    await expect(
      enterDungeon(OPEN, { ask, pickParty: pickNobody, store, now: () => 0 }),
    ).resolves.toBe(false);
    expect(asked).toHaveLength(2);
    expect(store.open).not.toHaveBeenCalled();
  });

  it('describes the window: open, resumed on its floor, or cleared until the next turn', () => {
    const now = Date.UTC(2026, 10, 28, 10, 0);

    expect(describeEntry({ entry: OPEN, notice: null, now })).toContain('6');
    expect(
      describeEntry({
        entry: { ref: REF, run: createRun({ floor: 2 }), state: 'resume' },
        notice: null,
        now,
      }),
    ).toBe('Your run is still open on floor 3.');
    // The window turned at 09:00 UTC, so the next opens at 12:00: in two hours
    expect(
      describeEntry({
        entry: {
          ref: REF,
          run: createRun({
            status: 'cleared',
            ref: { ...REF, windowAt: Date.UTC(2026, 10, 28, 9) },
          }),
          state: 'cleared',
        },
        notice: null,
        now,
      }),
    ).toContain('in 2 hours');
  });
});

describe('the challenge, the stairs and leaving', () => {
  it('takes the fight only on a yes', async () => {
    const foe = corridorFixture().foes[0];

    await expect(askEngage(createScript([true]).ask, foe, true)).resolves.toBe(true);

    const declined = createScript([]);

    await expect(askEngage(declined.ask, foe, false)).resolves.toBe(false);
    expect(declined.asked[0]).toEqual({ form: DungeonEngageForm, input: { foe, spotted: false } });
  });

  it('names the foe by the part it plays and says how it met the player', () => {
    const foe = corridorFixture().foes[0];

    expect(DungeonEngageForm.title({ foe, spotted: true })).toBe('A trainer');
    expect(DungeonEngageForm.prompt({ foe: { ...foe, tier: 'guard' }, spotted: true })).toContain(
      'spotted',
    );
  });

  it('has no way out of a challenge but the fight', () => {
    const foe = corridorFixture().foes[0];

    // The host hands a frame's insistence to the dialog, which ignores Escape and the overlay
    expect(DungeonEngageForm.insistent).toBe(true);

    openForm(DungeonEngageForm, { foe, spotted: true }).catch(() => undefined);
    flush();

    const frame = topFrame(frames());

    expect(frame?.insistent?.()).toBe(true);
    dropFrame(frame?.id ?? -1);
  });

  it('leaves only once the player says so', async () => {
    const store = { leave: vi.fn<DungeonStore['leave']>(async () => Promise.resolve()) };

    await expect(askLeave(createScript([null]).ask, store)).resolves.toBe(false);
    expect(store.leave).not.toHaveBeenCalled();

    const sure = createScript([true]);

    await expect(askLeave(sure.ask, store)).resolves.toBe(true);
    expect(sure.asked[0].form).toBe(DungeonLeaveForm);
    expect(store.leave).toHaveBeenCalledOnce();
  });

  it('words a stash already had as a plain fact, and a guarded climb as the stairs dialog', () => {
    expect(describeNotice({ kind: 'taken', stash: 's' })).toEqual({
      toast: 'This stash is already empty this window.',
      tone: 'neutral',
    });
    expect(describeNotice({ kind: 'guarded' })).toEqual({ stairs: true });
    expect(describeNotice({ kind: 'refused', action: 'stairs' })).toMatchObject({ tone: 'ember' });
    expect(DungeonStairsForm.prompt(null)).toContain('guard');
  });

  it('words the Endless Stair’s heal, which no partner gives, and its milestones', () => {
    expect(describeNotice({ kind: 'healed', partner: null })).toEqual({
      toast: 'A light fills the landing. Your whole party is healed.',
      tone: 'neutral',
    });

    const said = describeNotice({
      kind: 'milestone',
      floor: 8,
      prize: { gold: 20000, gift: { item: Items.BottleCap } },
    });

    expect(said).toMatchObject({ tone: 'neutral' });
    expect('toast' in said ? said.toast : '').toContain('Floor 8 for the first time');
  });

  it('words an award as the single fights did: its name over the line', () => {
    expect(describeNotice({ kind: 'award', award: Awards.LoreleiDefeated })).toEqual({
      title: AWARD_NAMES[Awards.LoreleiDefeated],
      toast: 'Yours, for good.',
      tone: 'leaf',
    });
  });
});

describe('the result', () => {
  it('heads a run by how it ended', () => {
    expect(nameResult(createRun({ status: 'cleared' }))).toBe('Cleared');
    expect(nameResult(createRun({ status: 'failed' }))).toBe('Run over');
    expect(nameResult(createRun({ status: 'left' }))).toBe('Left the run');
  });

  it("counts only this run's gold and finds", () => {
    const run = createRun({ id: 'mine', floor: 2 });
    const tally = { run: 'mine', gold: 120, items: [], floor: 2 };

    expect(readTally({ run, tally })).toBe(tally);
    expect(readTally({ run, tally: { ...tally, run: 'other' } })).toEqual({
      run: 'mine',
      gold: 0,
      items: [],
      floor: 2,
    });
    expect(DungeonResultForm.prompt({ run, tally })).toBe('Reached floor 3.');
  });
});

describe('the HUD', () => {
  it('counts the foes still standing', () => {
    const walk = createWalk();

    expect(countFoesLeft(walk)).toBe(1);
    expect(countFoesLeft(createWalk({ beaten: new Set([walk.floor.foes[0].id]) }))).toBe(0);
  });

  it('reads in English, Japanese and Spanish', () => {
    const walk = createWalk({ run: createRun({ floor: 1 }) });
    const cleared = createWalk({
      run: createRun({ floor: 1 }),
      beaten: new Set([walk.floor.foes[0].id]),
    });

    expect(describeHud(walk)).toEqual({ title: 'Lair', floor: 'Floor 2', foes: 'Foes left: 1' });
    expect(describeHud(cleared).foes).toBe('Floor clear');

    active.locale = 'ja';
    expect(describeHud(walk)).toEqual({
      title: 'すみか',
      floor: '2かい',
      foes: 'のこりの あいて: 1',
    });

    active.locale = 'es';
    expect(describeHud(walk)).toEqual({
      title: 'Madriguera',
      floor: 'Planta 2',
      foes: 'Rivales restantes: 1',
    });
    expect(describeHud(cleared).foes).toBe('Planta despejada');
  });

  it('words the League start choice in English, Japanese and Spanish', () => {
    const lines: string[] = [];

    for (const locale of ['en', 'ja', 'es']) {
      active.locale = locale;
      lines.push(sayDungeon('entry_landing'), sayDungeon('entry_from_start'));
    }
    expect(lines).toEqual([
      'Start at the landing',
      'Start from floor 1',
      'おどりばから はじめる',
      '1かいから はじめる',
      'Empezar en el rellano',
      'Empezar desde la planta 1',
    ]);
  });

  it('says who waits at a Summit and who may climb it, in English, Japanese and Spanish', () => {
    const summit: DungeonEntry = {
      ref: { ...REF, kind: DungeonKind.Summit },
      run: null,
      state: 'open',
    };
    const lair: DungeonEntry = { ref: REF, run: null, state: 'open' };
    const now = 5 * DUNGEON_WINDOW;
    const legend = LEGEND_NAMES[rollSummitLegend(`${REF.key}:${now}`)];

    expect(nameSummitSeat(lair, now)).toBeNull();
    expect(nameSummitSeat(summit, now)).toBe(legend);
    // An open run reads its own window's seat, whatever the clock says
    expect(nameSummitSeat({ ...summit, run: createRun({ seedKey: `${REF.key}:0` }) }, now)).toBe(
      LEGEND_NAMES[rollSummitLegend(`${REF.key}:0`)],
    );
    expect(describeRefusal(lair, 'barred')).toBe(sayDungeon('entry_barred'));
    expect(describeRefusal(summit, null)).toBeNull();

    const lines: string[] = [];

    for (const locale of ['en', 'ja', 'es']) {
      active.locale = locale;
      lines.push(describeRefusal(summit, 'barred') ?? '', sayDungeon('summit_seat', { name: 'N' }));
    }
    expect(lines).toEqual([
      'Only a Champion may climb.',
      'N waits at the top this window.',
      'チャンピオンだけが のぼれる。',
      'この じかんたいは Nが いただきで まっている。',
      'Solo un Campeón puede subir.',
      'N espera en la cima en este turno.',
    ]);
  });
});
