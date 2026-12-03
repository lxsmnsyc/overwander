import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Direction } from '../../../src/data/overworld/dungeon-floors';
import createFloorWalking from '../../../src/game/dungeon/walking';
import createMotionPlayer, {
  CARRY_PACE,
  type Motion,
  PUSH_PACE,
  readMotion,
} from '../../../src/game/dungeon/motion';
import {
  type FloorOpenings,
  type FloorWalk,
  createFloorWalk,
  stepFloor,
} from '../../../src/game/dungeon/rules';
import createDungeonStore from '../../../src/game/dungeon/store';
import type { Store, WritableStore } from '../../../src/game/store';
import { DungeonKind, type DungeonRunRecord } from '../../../src/model/dungeon-record';
import { type Floor, generateFloor } from '../../../src/overworld/dungeon/floor';
import { registerRunFloor } from '../../../src/overworld/dungeon/run-floor';
import { PuzzleTheme } from '../../../src/overworld/dungeon/puzzles/index';

/** Whether a store can be set, which every store `createStore` makes can */
function isWritable<T>(store: Store<T>): store is WritableStore<T> {
  return 'set' in store;
}

const WAYS: Direction[] = [0, 1, 2, 3];
const FLOOR_KEYS: ('up' | 'right' | 'down' | 'left')[] = ['up', 'right', 'down', 'left'];
const NOTHING_OPEN: FloorOpenings = { beaten: new Set(), fieldMoves: new Set() };

function drawFloor(theme: PuzzleTheme, seed: number, depth = 2): Floor {
  return generateFloor({
    seedKey: `motion-${theme}-${seed}`,
    floor: depth,
    kind: DungeonKind.Lair,
    theme,
    foes: [],
  });
}

/** A walker standing on a room's start, inside the room */
function standInRoom(floor: Floor, index: number): FloorWalk {
  const { start } = floor.puzzles[index].built;

  return {
    ...createFloorWalk(floor),
    cell: start.player,
    puzzle: { index, state: start },
  };
}

interface Found {
  before: FloorWalk;
  after: FloorWalk;
  way: Direction;
  motion: Motion;
}

/** The first step from the states a room's start reaches that plays as a motion of `pose` with `beats` or more */
function findMotion(theme: PuzzleTheme, pose: Motion['pose'], beats: number): Found | null {
  for (let seed = 0; seed < 24; seed++) {
    const floor = drawFloor(theme, seed, seed % 3);

    for (const [index, puzzle] of floor.puzzles.entries()) {
      if (puzzle.theme !== theme) {
        continue;
      }

      const seen = new Set<string>();
      let frontier = [standInRoom(floor, index)];

      for (let depth = 0; depth < 6 && frontier.length > 0; depth++) {
        const next: FloorWalk[] = [];

        for (const walk of frontier) {
          for (const way of WAYS) {
            const step = stepFloor(walk, way, NOTHING_OPEN);
            const motion = readMotion(walk, step.walk, way);

            if (motion?.pose === pose && motion.beats.length >= beats) {
              return { before: walk, after: step.walk, way, motion };
            }

            const name = `${step.walk.cell}|${JSON.stringify(step.walk.puzzle?.state.extra)}`;

            if (step.moved && !seen.has(name)) {
              seen.add(name);
              next.push(step.walk);
            }
          }
        }
        frontier = next;
      }
    }
  }
  return null;
}

describe('the motion of a step on a puzzle floor', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('carries the walker over an ice slide one cell a pace, with the rules landing at the end', () => {
    const found = findMotion(PuzzleTheme.Ice, 'slide', 3);

    expect(found).not.toBeNull();
    if (found == null) {
      return;
    }

    const { after, motion } = found;
    const player = createMotionPlayer();
    const cells = motion.beats.map((beat) => beat.cell);

    expect(cells.at(-1)).toBe(after.cell);
    expect(motion.pose).toBe('slide');
    player.play(motion);

    // The first cell now, then one more each pace, and nothing between
    expect(player.view.get()?.cell).toBe(cells[0]);
    expect(player.view.get()?.pose).toBe('slide');
    expect(player.moving()).toBe(true);
    vi.advanceTimersByTime(CARRY_PACE - 1);
    expect(player.view.get()?.cell).toBe(cells[0]);
    vi.advanceTimersByTime(1);
    expect(player.view.get()?.cell).toBe(cells[1]);
    vi.advanceTimersByTime(CARRY_PACE);
    expect(player.view.get()?.cell).toBe(cells[2]);
    // The follower trails by a cell
    expect(player.view.get()?.behind).toBe(cells[1]);

    // The walker takes no input until the slide has stopped and settled
    vi.advanceTimersByTime((cells.length - 3) * CARRY_PACE);
    expect(player.view.get()?.cell).toBe(after.cell);
    expect(player.moving()).toBe(true);
    vi.advanceTimersByTime(motion.lasts);
    expect(player.moving()).toBe(false);
    expect(player.view.get()).toBeNull();
  });

  it('slides a pushed boulder on cell by cell, left undrawn where the rules put it until it is there', () => {
    const found = findMotion(PuzzleTheme.Boulders, 'push', 2);

    expect(found).not.toBeNull();
    if (found == null) {
      return;
    }

    const { after, motion } = found;
    const player = createMotionPlayer();
    const rest = motion.hide;

    player.play(motion);

    // The walker arrives on the boulder's cell as the boulder is still on it
    expect(player.view.get()?.cell).toBe(after.cell);
    expect(player.view.get()?.piece?.cell).toBe(after.cell);
    expect(player.view.get()?.pose).toBe('push');
    if (rest != null) {
      expect(player.view.get()?.piece?.hide).toBe(rest);
    }
    // The boulder leaves for the next cell as the walker comes up
    vi.advanceTimersByTime(109);
    expect(player.view.get()?.piece?.cell).toBe(after.cell);
    vi.advanceTimersByTime(1);
    expect(player.view.get()?.piece?.cell).not.toBe(after.cell);
    expect(player.view.get()?.cell).toBe(after.cell);
    expect(player.moving()).toBe(true);
    vi.advanceTimersByTime(motion.lasts);
    expect(player.moving()).toBe(false);
    expect(player.view.get()).toBeNull();
  });

  it('slides a stone across every cell it passes at the push pace', () => {
    const found = findMotion(PuzzleTheme.Stones, 'push', 3);

    expect(found).not.toBeNull();
    if (found == null) {
      return;
    }

    const player = createMotionPlayer();
    const shown: (number | null | undefined)[] = [];

    player.play(found.motion);
    vi.advanceTimersByTime(110);
    for (let beat = 2; beat < found.motion.beats.length; beat++) {
      shown.push(player.view.get()?.piece?.cell);
      vi.advanceTimersByTime(PUSH_PACE);
    }
    // One cell on each beat, never a jump of two
    for (let at = 1; at < shown.length; at++) {
      expect(Math.abs((shown[at] ?? 0) - (shown[at - 1] ?? 0))).toBeGreaterThan(0);
    }
    expect(new Set(shown).size).toBe(shown.length);
  });

  it('flashes at both pads of a warp and cracks a tile before it gives way', () => {
    const warp = findMotion(PuzzleTheme.Pads, null, 2);

    expect(warp).not.toBeNull();
    if (warp != null) {
      expect(warp.motion.effects.map((effect) => effect.kind)).toEqual(['flash', 'flash']);
    }

    const crack = findMotion(PuzzleTheme.Cracked, null, 0);

    expect(crack).not.toBeNull();
    if (crack == null) {
      return;
    }

    const player = createMotionPlayer();
    const broken = crack.motion.cracks[0].cells;

    player.play(crack.motion);
    // Whole while it cracks, then broken once the crack has run
    expect([...(player.view.get()?.cracking ?? [])]).toEqual(broken);
    vi.advanceTimersByTime(crack.motion.cracks[0].until);
    expect(player.view.get()?.cracking.size).toBe(0);
    expect(player.moving()).toBe(false);
  });
});

describe('a held walk on a floor with a carry', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('refuses steps and presses while the walker slides, and goes on when it stops', () => {
    const found = findMotion(PuzzleTheme.Ice, 'slide', 3);

    expect(found).not.toBeNull();
    if (found == null) {
      return;
    }

    const floor = found.before.floor;

    registerRunFloor(DungeonKind.Hideout, () => floor);

    const store = createDungeonStore({
      engage: async () => Promise.resolve(false),
      fight: () => undefined,
      found: () => undefined,
      notify: () => undefined,
      closed: () => undefined,
    });
    const run: DungeonRunRecord = {
      id: 'carry',
      ref: { kind: DungeonKind.Hideout, key: 'carry', cell: 0, windowAt: 0 },
      floor: 0,
      status: 'active',
      party: ['a'],
      partner: null,
      seedKey: 'carry',
      startedAt: 0,
      updatedAt: 0,
      beaten: [],
    };

    store.enter(run);

    const { walk } = store;

    if (!isWritable(walk)) {
      return;
    }
    const standing = walk.get();

    if (standing == null) {
      return;
    }
    walk.set({ ...standing, cell: found.before.cell, puzzle: found.before.puzzle });

    expect(store.step(found.way).moved).toBe(true);
    expect(walk.get()?.cell).toBe(found.after.cell);
    expect(store.moving()).toBe(true);
    // No input is taken: a step is refused outright, a press is let go
    expect(store.step(found.way).moved).toBe(false);

    const walking = createFloorWalking(store);

    walking.press(FLOOR_KEYS[found.way]);
    expect(walk.get()?.cell).toBe(found.after.cell);
    vi.advanceTimersByTime(found.motion.lasts + 1);
    expect(store.moving()).toBe(false);
    walking.stop();
  });
});
