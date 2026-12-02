import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import createTransit, { TRANSIT_TIMES } from '../../../src/game/dungeon/transit';

/** The card closes, holds for a least time and the floor, then opens and goes */

const CARD = { entering: true, floor: 1, from: null };

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('dungeon transit', () => {
  it('closes, then holds, and opens once the floor has drawn and the least time is up', () => {
    const transit = createTransit();

    transit.begin(CARD);
    expect(transit.state.get()?.phase).toBe('closing');
    // A floor drawn behind a card that has not shut is not counted
    transit.ready();
    vi.advanceTimersByTime(TRANSIT_TIMES.cover);
    expect(transit.state.get()?.phase).toBe('holding');
    vi.advanceTimersByTime(TRANSIT_TIMES.leastEntering);
    expect(transit.state.get()?.phase).toBe('holding');
    transit.ready();
    expect(transit.state.get()?.phase).toBe('opening');
    vi.advanceTimersByTime(TRANSIT_TIMES.reveal);
    expect(transit.state.get()).toBeNull();
  });

  it('holds the card for the least time even when the floor drew at once', () => {
    const transit = createTransit();

    transit.begin({ entering: false, floor: 4, from: 3 });
    vi.advanceTimersByTime(TRANSIT_TIMES.cover);
    transit.ready();
    vi.advanceTimersByTime(TRANSIT_TIMES.leastStairs - 1);
    expect(transit.state.get()?.phase).toBe('holding');
    vi.advanceTimersByTime(1);
    expect(transit.state.get()?.phase).toBe('opening');
  });

  it('lets go after the most time if the floor never reports', () => {
    const transit = createTransit();

    transit.begin(CARD);
    vi.advanceTimersByTime(TRANSIT_TIMES.cover + TRANSIT_TIMES.most);
    expect(transit.state.get()?.phase).toBe('opening');
  });

  it('starts over when a new card replaces one, and drops on cancel', () => {
    const transit = createTransit();

    transit.begin(CARD);
    vi.advanceTimersByTime(TRANSIT_TIMES.cover + 100);
    transit.begin({ entering: false, floor: 2, from: 1 });
    expect(transit.state.get()).toMatchObject({ phase: 'closing', floor: 2, from: 1 });
    transit.cancel();
    expect(transit.state.get()).toBeNull();
    vi.advanceTimersByTime(10_000);
    expect(transit.state.get()).toBeNull();
  });
});
