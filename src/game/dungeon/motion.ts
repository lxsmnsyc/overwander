import type { Direction } from '../../data/overworld/dungeon-floors';
import { PuzzleTheme } from '../../overworld/dungeon/puzzles/index';
import {
  isBarrierShut as isBarrierCellShut,
  readBarrierCells,
  readBarrierState,
} from '../../overworld/dungeon/puzzles/barriers';
import {
  isBarrierShut as isBoulderBarrierShut,
  readBoulderRoom,
  readBoulderState,
} from '../../overworld/dungeon/puzzles/boulders';
import { readRidePath, readSpinnerTurns } from '../../overworld/dungeon/puzzles/conveyors';
import { hasFallen, readCrackedState } from '../../overworld/dungeon/puzzles/cracked';
import { readStoneState } from '../../overworld/dungeon/puzzles/stones';
import { STEP_PACE } from '../overworld/board-metrics';
import { type Store, createStore } from '../store';
import { type FloorWalk, findNextCell } from './rules';

/**
 * How the walker and the pieces move on a puzzle floor, as pure reads
 * of two walks and a player that plays them out.
 *
 * The rules resolve a move as one step: an ice slide, a belt ride or a
 * pushed stone lands at once. That stays the truth. `readMotion` reads
 * what the step passed through off the two walks, and the player shows
 * the walker and the pushed piece cell by cell on the clock, which the
 * board draws instead of the final cells until the motion is over. A
 * forced move takes no input until it stops
 */

/** How the walker is drawn while a motion plays */
export type MotionPose = 'slide' | 'push' | 'hop';

/** What a short effect on a cell looks like */
export type EffectKind = 'flash' | 'crack' | 'dust' | 'raise' | 'lower';

/** A short effect over cells, from one moment to another on the clock */
export interface MotionEffect {
  kind: EffectKind;
  cells: number[];
  from: number;
  until: number;
}

/** One moment of a motion: where the walker and the piece are shown from `wait` ms after the last */
export interface Beat {
  wait: number;
  /** The walker's shown cell, or null for the cell the rules put them on */
  cell: number | null;
  /** The cell a follower is shown on, or null for the rules' */
  behind: number | null;
  /** The pushed piece's shown cell, or null once it is where the rules put it */
  piece: number | null;
}

/** An effect as a motion plans it: timed from the start of the motion */
export interface PlannedEffect {
  kind: EffectKind;
  cells: number[];
  start: number;
  life: number;
}

/** What one step passed through */
export interface Motion {
  beats: Beat[];
  pose: MotionPose | null;
  /** The cell the rules put a pushed piece on, which is left undrawn there until it is shown there */
  hide: number | null;
  /** Cells of thin ice that stay whole until this long into the motion */
  cracks: { cells: number[]; until: number }[];
  effects: PlannedEffect[];
  /** How long the walker takes no input, from the start */
  lasts: number;
}

/** What the board draws now, read from the player's store */
export interface MotionView {
  cell: number | null;
  behind: number | null;
  pose: MotionPose | null;
  /** A pushed piece's shown cell, with the cell the rules put it on left undrawn */
  piece: { cell: number | null; hide: number } | null;
  /** Thin ice cells still whole while their crack plays */
  cracking: ReadonlySet<number>;
  effects: readonly MotionEffect[];
  /** Whether the walker takes no input */
  forced: boolean;
}

/** Milliseconds one cell of a carry takes: faster than walking, slow enough for the board's slide to keep up */
export const CARRY_PACE = 150;

/** Milliseconds a pushed piece takes for each cell it slides on past the first */
export const PUSH_PACE = 140;

/** How long into a push the piece leaves its cell, as the walker arrives at it */
const PUSH_LEAD = 110;

/** How long a hop over a ledge takes */
export const HOP_TIME = 340;

/** How long a warp pad's flash lasts, and the time between the two ends */
const FLASH_LIFE = 380;
const WARP_WAIT = 300;

/** How long a thin ice tile cracks before it gives way, and the dust after it */
const CRACK_LIFE = 320;
const DUST_LIFE = 260;

/** How long a barrier takes to rise or lower */
const BARRIER_LIFE = 320;

/** The time the board's slide takes to finish the last cell of a carry */
const CARRY_SETTLE = 200;

const NO_BEATS: Beat[] = [];

/** The cells from `from` one way until `to`, `to` last, or empty when the way never reaches it */
function listCellsTo(walk: FloorWalk, from: number, to: number, direction: Direction): number[] {
  const cells: number[] = [];
  let at = from;

  for (let step = 0; step < walk.floor.width + walk.floor.height; step++) {
    at = findNextCell(walk.floor, at, direction);
    if (at < 0) {
      return [];
    }
    cells.push(at);
    if (at === to) {
      return cells;
    }
  }
  return [];
}

/** A carry through cells, one a pace: the walker in a sliding pose, and the follower a cell behind */
function planCarry(from: number, cells: number[]): Motion | null {
  if (cells.length < 2) {
    return null;
  }

  const beats: Beat[] = [];

  for (const [at, cell] of cells.entries()) {
    beats.push({
      wait: at === 0 ? 0 : CARRY_PACE,
      cell,
      behind: at === 0 ? from : cells[at - 1],
      piece: null,
    });
  }
  return {
    beats,
    pose: 'slide',
    hide: null,
    cracks: [],
    effects: [],
    lasts: (cells.length - 1) * CARRY_PACE + CARRY_SETTLE,
  };
}

/** A push: the walker leans in as the piece slides on cell by cell to where the rules put it */
function planPush(walker: number, path: number[], hide: number | null): Motion {
  const beats: Beat[] = [{ wait: 0, cell: walker, behind: null, piece: walker }];

  for (const [at, cell] of path.entries()) {
    beats.push({ wait: at === 0 ? PUSH_LEAD : PUSH_PACE, cell: walker, behind: null, piece: cell });
  }

  let lasts = 0;

  for (const beat of beats) {
    lasts += beat.wait;
  }
  return {
    beats,
    pose: 'push',
    hide,
    cracks: [],
    effects: [],
    lasts: Math.max(lasts, STEP_PACE),
  };
}

/** The cells in `after` that `before` does not hold, and the cells it lost */
function diffCells(before: readonly number[], after: readonly number[]): [number[], number[]] {
  const gained: number[] = [];
  const lost: number[] = [];

  for (const cell of after) {
    if (!before.includes(cell)) {
      gained.push(cell);
    }
  }
  for (const cell of before) {
    if (!after.includes(cell)) {
      lost.push(cell);
    }
  }
  return [gained, lost];
}

/**
 * The push a step made: the piece leaves the cell the walker has moved
 * onto and slides one way to where it rests, or to the hole it fills
 */
function readPush(
  before: FloorWalk,
  after: FloorWalk,
  direction: Direction,
  stands: [number[], number[]],
  holes: [number[], number[]],
): Motion | null {
  // The piece the walker took the place of
  if (!stands[1].includes(after.cell)) {
    return null;
  }

  // Where the piece rests, or the hole it fills
  const rest = stands[0].length > 0 ? stands[0][0] : holes[0].at(0);

  if (rest == null) {
    return null;
  }

  const path = listCellsTo(before, after.cell, rest, direction);

  if (path.length === 0) {
    return null;
  }
  // A piece that fills a hole is gone at the rules' end; one that rests stays where it ends
  return planPush(after.cell, path, stands[0].length > 0 ? stands[0][0] : null);
}

/** A flash at a pad, and then at the pad it sends the walker to */
function planWarp(near: number, far: number): Motion {
  return {
    beats: [
      { wait: 0, cell: near, behind: null, piece: null },
      { wait: WARP_WAIT, cell: far, behind: near, piece: null },
    ],
    pose: null,
    hide: null,
    cracks: [],
    effects: [
      { kind: 'flash', cells: [near], start: 0, life: FLASH_LIFE },
      { kind: 'flash', cells: [far], start: WARP_WAIT, life: FLASH_LIFE },
    ],
    lasts: WARP_WAIT + 160,
  };
}

/** A motion with effects and no walker motion of its own */
function planEffects(effects: PlannedEffect[], cracks: Motion['cracks']): Motion {
  return { beats: NO_BEATS, pose: null, hide: null, cracks, effects, lasts: 0 };
}

/**
 * What the step from `before` to `after` passed through, or null for a
 * plain step. Only steps inside one puzzle room move anything; the rules
 * stay the truth and this only reads them
 */
export function readMotion(
  before: FloorWalk,
  after: FloorWalk,
  direction: Direction,
): Motion | null {
  const first = before.puzzle;
  const last = after.puzzle;

  if (first == null || last == null || first.index !== last.index) {
    return null;
  }

  const puzzle = before.floor.puzzles[first.index];
  const { built } = puzzle;
  const { theme } = puzzle;

  if (theme === PuzzleTheme.Ice) {
    return planCarry(before.cell, listCellsTo(before, before.cell, after.cell, direction));
  }
  if (theme === PuzzleTheme.Conveyors || theme === PuzzleTheme.Currents) {
    if (after.cell === before.cell) {
      return null;
    }

    const ride = readRidePath(built, before.cell, direction, readSpinnerTurns(first.state));

    return planCarry(before.cell, ride.slice(1));
  }
  if (theme === PuzzleTheme.Pads) {
    const near = findNextCell(before.floor, before.cell, direction);

    return after.cell === before.cell || after.cell === near ? null : planWarp(near, after.cell);
  }
  if (theme === PuzzleTheme.Ledges) {
    const leap = findNextCell(
      before.floor,
      findNextCell(before.floor, before.cell, direction),
      direction,
    );

    if (after.cell !== leap) {
      return null;
    }
    return {
      beats: NO_BEATS,
      pose: 'hop',
      hide: null,
      cracks: [],
      effects: [],
      lasts: HOP_TIME,
    };
  }
  if (theme === PuzzleTheme.Cracked) {
    if (hasFallen(last.state)) {
      return null;
    }

    const [gained] = diffCells(
      readCrackedState(first.state).broken,
      readCrackedState(last.state).broken,
    );

    if (gained.length === 0) {
      return null;
    }
    return planEffects(
      [
        { kind: 'crack', cells: gained, start: 0, life: CRACK_LIFE },
        { kind: 'dust', cells: gained, start: CRACK_LIFE, life: DUST_LIFE },
      ],
      [{ cells: gained, until: CRACK_LIFE }],
    );
  }
  if (theme === PuzzleTheme.Barriers) {
    const was = readBarrierState(first.state).open;
    const now = readBarrierState(last.state).open;

    if (was === now) {
      return null;
    }

    const rising: number[] = [];
    const lowering: number[] = [];

    // The set that closes rises and the set that opens lowers, both over the flip
    for (const cell of readBarrierCells(built)) {
      if (isBarrierCellShut(built.tiles, cell, now)) {
        rising.push(cell);
      } else {
        lowering.push(cell);
      }
    }
    return planEffects(
      [
        { kind: 'raise', cells: rising, start: 0, life: BARRIER_LIFE },
        { kind: 'lower', cells: lowering, start: 0, life: BARRIER_LIFE },
      ],
      [],
    );
  }
  if (theme === PuzzleTheme.Boulders && built.extra != null) {
    const room = readBoulderRoom(built);
    const was = readBoulderState(built, first.state);
    const now = readBoulderState(built, last.state);
    const push = readPush(
      before,
      after,
      direction,
      diffCells(was.boulders, now.boulders),
      diffCells(was.filled, now.filled),
    );
    const shut = isBoulderBarrierShut(room, was.boulders);

    if (push != null && shut !== isBoulderBarrierShut(room, now.boulders)) {
      // The barrier answers once the boulder has landed on the switch
      push.effects.push({
        kind: shut ? 'lower' : 'raise',
        cells: room.barriers,
        start: push.lasts - BARRIER_LIFE / 2,
        life: BARRIER_LIFE,
      });
    }
    return push;
  }
  if (theme === PuzzleTheme.Stones && built.extra != null) {
    const was = readStoneState(built, first.state);
    const now = readStoneState(built, last.state);

    return readPush(
      before,
      after,
      direction,
      diffCells(was.stones, now.stones),
      diffCells(was.filled, now.filled),
    );
  }
  return null;
}

/** What plays a motion out on the clock, and what the board reads of it */
export interface MotionPlayer {
  view: Store<MotionView | null>;
  /** Whether the walker is being carried or pushing, and takes no input */
  moving: () => boolean;
  play: (motion: Motion) => void;
  /** Drop everything playing, as a new floor does */
  clear: () => void;
}

/** What one motion has shown so far */
interface Run {
  motion: Motion;
  shown: Beat | null;
  cracking: Set<number>;
  forced: boolean;
}

/** A player on the clock, `now` read for the effects' times */
export default function createMotionPlayer(now: () => number = Date.now): MotionPlayer {
  const view = createStore<MotionView | null>(null);
  let timers: ReturnType<typeof setTimeout>[] = [];
  let effects: MotionEffect[] = [];
  let forced = false;

  function stopTimers(): void {
    for (const timer of timers) {
      clearTimeout(timer);
    }
    timers = [];
  }

  function clear(): void {
    stopTimers();
    forced = false;
    effects = [];
    view.set(null);
  }

  function later(wait: number, run: () => void): void {
    timers.push(setTimeout(run, wait));
  }

  /** Put what a run shows now on the view */
  function show(run: Run, beat: Beat | null): void {
    const { motion } = run;

    run.shown = beat;
    view.set({
      cell: beat?.cell ?? null,
      behind: beat?.behind ?? null,
      pose: run.forced ? motion.pose : null,
      piece:
        run.forced && (motion.hide != null || beat?.piece != null)
          ? { cell: beat?.piece ?? null, hide: motion.hide ?? -1 }
          : null,
      cracking: run.cracking,
      effects,
      forced: run.forced,
    });
  }

  /** A tile's crack is over: it stands broken from now */
  function giveWay(run: Run, cells: number[]): void {
    const rest = new Set(run.cracking);

    for (const cell of cells) {
      rest.delete(cell);
    }
    run.cracking = rest;
    show(run, run.shown);
  }

  function play(motion: Motion): void {
    const born = now();
    const run: Run = { motion, shown: null, cracking: new Set(), forced: motion.lasts > 0 };

    stopTimers();
    forced = run.forced;
    // What an earlier motion left playing carries on beside this one
    effects = effects.filter((effect) => effect.until > born);
    for (const planned of motion.effects) {
      effects.push({
        kind: planned.kind,
        cells: planned.cells,
        from: born + planned.start,
        until: born + planned.start + planned.life,
      });
    }
    for (const crack of motion.cracks) {
      for (const cell of crack.cells) {
        run.cracking.add(cell);
      }
      later(crack.until, () => {
        giveWay(run, crack.cells);
      });
    }

    // The beats, each a wait after the one before
    let at = 0;

    for (const beat of motion.beats) {
      at += beat.wait;
      if (at > 0) {
        later(at, () => {
          show(run, beat);
        });
      }
    }
    // The first moment is now, not a tick away
    showFirst(run);
    if (motion.lasts > 0) {
      later(motion.lasts, () => {
        run.forced = false;
        forced = false;
        // The piece is where the rules put it and the walker on their cell
        show(run, null);
      });
    }

    // Let go of the view once the last effect has played out
    let end = motion.lasts;

    for (const effect of effects) {
      end = Math.max(end, effect.until - born);
    }
    for (const crack of motion.cracks) {
      end = Math.max(end, crack.until);
    }
    later(end + 20, () => {
      effects = [];
      forced = false;
      view.set(null);
    });
  }

  /** Show the first beat at once, or nothing of the walker when the motion has none */
  function showFirst(run: Run): void {
    show(run, run.motion.beats.at(0) ?? null);
  }

  return { view, moving: () => forced, play, clear };
}
