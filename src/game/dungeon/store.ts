import {
  advanceDungeonRun,
  claimDungeonStash,
  clearDungeonRun,
  dropDungeonRun,
  leaveDungeonRun,
  openDungeonRun,
  readDungeonRun,
  startDungeonFight,
} from '../../auth/dungeon';
import type Awards from '../../data/ids/awards';
import type { TrailPartner } from '../../data/overworld/dungeon-trail';
import { type Direction, moveCell } from '../../data/overworld/dungeon-floors';
import type { ItemStack } from '../../data/overworld/item-pool';
import {
  type DungeonClearAnswer,
  type DungeonClearPrize,
  type DungeonFightResult,
  type DungeonRef,
  type DungeonRunRecord,
  isFightStart,
} from '../../model/dungeon-record';
import type { FloorDoorKind, FloorFoe, FloorStash } from '../../overworld/dungeon/floor';
import { hasFallen } from '../../overworld/dungeon/puzzles/cracked';
import { PuzzleTheme } from '../../overworld/dungeon/puzzles/index';
import { drawRunFloor } from '../../overworld/dungeon/run-floor';
import { findKeyPartner } from '../../overworld/npcs/partners';
import { type FightRental, findFightRental } from './entry';
import type { ActiveBattle } from '../session/types';
import { STEP_PACE } from '../overworld/board-metrics';
import { type Store, createStore } from '../store';
import createMotionPlayer, { type MotionView, readMotion } from './motion';
import {
  type FloorOpenings,
  type FloorWalk,
  createFloorWalk,
  findDoorAt,
  findFoeAt,
  findFoesSeeing,
  findNextCell,
  findStashAt,
  hasBoss,
  isTierBeaten,
  isWingAt,
  stepFloor,
} from './rules';

/** The open run and where the player stands in it */
export interface DungeonWalk extends FloorWalk {
  run: DungeonRunRecord;
  /** Foe ids the server says are beaten on this floor */
  beaten: ReadonlySet<string>;
  /** Stash ids the server says are had, by this player or before */
  claimed: ReadonlySet<string>;
  /** Foes that have engaged on this visit, which never engage again by sight */
  engaged: ReadonlySet<string>;
  /** The foe a started fight is with, until `fought` or `leave` */
  fighting: string | null;
  /** The field-move blocks the run's party can clear, read once on entering the floor */
  fieldMoves: ReadonlySet<FloorDoorKind>;
}

/** Something the interface says in words; the store says it as data */
export type DungeonNotice =
  /**
   * The walker fell through a broken tile: `floor` is the floor they are
   * on now (counted from 0), and `restarted` says there was no floor below
   * so they stand at the entry of the same one
   */
  | { kind: 'fell'; floor: number; restarted: boolean }
  | { kind: 'refused'; action: 'fight' | 'stairs' | 'stash' | 'clear' | 'fall' }
  /** The stairs are shut until the floor's guard is beaten */
  | { kind: 'guarded' }
  | { kind: 'taken'; stash: string }
  /** A step was refused on a lock or field-move block that is still shut */
  | { kind: 'blocked'; door: FloorDoorKind }
  /** The walker picked up a key */
  | { kind: 'key_taken' }
  /**
   * The party was healed after a win: by the Companion Trail's partner,
   * or by the Endless Stair after an 8th floor (no partner)
   */
  | { kind: 'healed'; partner: TrailPartner | null }
  /** The climb reached an Endless Stair milestone for the first time, and it paid */
  | { kind: 'milestone'; floor: number; prize: DungeonClearPrize }
  /** A win or a clear hung an award: a League member's mark, a title, a legend's mark or a symbol */
  | { kind: 'award'; award: Awards }
  | { kind: 'failed'; error: unknown };

export interface DungeonDeps {
  /**
   * The field-move blocks a run's party can clear; none when left out. A promise (the party
   * is read from the box) is taken when it settles: the floor stands with every block shut
   * until then, and stays so if the read fails
   */
  fieldMoves?: (
    run: DungeonRunRecord,
  ) => ReadonlySet<FloorDoorKind> | Promise<ReadonlySet<FloorDoorKind>>;
  /**
   * Put a foe's challenge to the player (an action form). `spotted` is
   * a foe that saw them; false is one walked into or faced. `rental` is
   * the Factory's table where the house lends the party. Resolves
   * whether the fight is taken, or the places taken off the table
   */
  engage: (
    foe: FloorFoe,
    spotted: boolean,
    rental: FightRental | null,
  ) => Promise<boolean | number[]>;
  /** Hand a started fight to the session's battle screen */
  fight: (battle: ActiveBattle) => void;
  /** What a stash paid */
  found: (items: ItemStack[]) => void;
  notify: (notice: DungeonNotice) => void;
  /** The run ended or was left: the board goes back to the world */
  closed: (run: DungeonClearAnswer) => void;
}

/** What one step did, for the board to animate */
export interface DungeonStep {
  moved: boolean;
  changed: number[];
}

/** Every way a step can go */
const ALL_WAYS: Direction[] = [0, 1, 2, 3];

const STOOD: DungeonStep = { moved: false, changed: [] };

const NO_FIELD_MOVES: ReadonlySet<FloorDoorKind> = new Set();

export interface DungeonStore {
  /** The open run and the player's place on its floor, or null on the world */
  walk: Store<DungeonWalk | null>;
  /** A call is with the server, which holds every step and action */
  busy: Store<boolean>;
  /** Stand on the entry of the run's current floor */
  enter: (run: DungeonRunRecord) => void;
  /**
   * Open a run at an entrance; resolves null once inside, the server's
   * refusal, or `'failed'` when the call itself failed (already passed
   * on as a `failed` notice). `from: 'start'` opens on floor 1
   */
  open: (
    ref: DungeonRef,
    party: string[],
    partner?: number,
    from?: 'start',
  ) => Promise<'cleared' | 'locked' | 'busy' | 'barred' | 'failed' | null>;
  /** After a reload: read the run again and stand on its floor's entry. Resolves whether one is live */
  resume: (ref: DungeonRef) => Promise<boolean>;
  /**
   * What the board draws of the walker and the pieces while a step plays out (a slide, a push,
   * a hop, a warp), or null when nothing moves. The walk is the rules' answer, whole at once
   */
  motion: Store<MotionView | null>;
  /** Whether the walker is being carried or pushing: a step is refused until it stops */
  moving: () => boolean;
  /** One step, or a turn toward a cell that cannot be walked */
  step: (direction: Direction) => DungeonStep;
  /**
   * A keyboard step, as the overworld's walk takes one: the ways are
   * cell offsets, best first, and the first one the floor's rules let
   * the walker act on is stepped. When none is, the walker turns toward
   * the first. A diagonal is no way on a floor, so it is passed over and
   * the straight ways after it stand in. Refused until the slide in
   * progress has landed and while a forced move plays
   */
  stepBy: (ways: [number, number][]) => void;
  /** How long until the next step may be taken: the slide's rest, or a short wait for a forced move */
  untilNextStep: () => number;
  /**
   * The directions that walk from where the player stands to a floor cell,
   * through the floor's own rules (a slide, a push or a belt along the way
   * is one step), or the way to the nearest cell it reaches when that one
   * cannot be stood on. Empty on the cell, or when there is no way
   */
  route: (cell: number) => Direction[];
  /** Act on the cell ahead: challenge the foe standing there, or open the stash */
  reach: () => void;
  /** Walk out of the run; the window stays open */
  leave: () => Promise<void>;
  /** Apply a settled fight's answer */
  fought: (result: DungeonFightResult) => void;
  /**
   * Let the walk go after a fight whose settle failed: the foe stays
   * standing and may be challenged again
   */
  release: (foe: string) => void;
}

function readBeaten(run: DungeonRunRecord): ReadonlySet<string> {
  return new Set(run.beaten);
}

/**
 * The game logic of being inside a dungeon, with no drawing: the run,
 * the floor and the player's cell, the steps through the floor's rules,
 * and the fights, stairs, stashes and leaving the server answers. Every
 * answer is the server's: a foe is beaten and a stash had only once it
 * says so. The world position is not touched: the player stays at the
 * entrance on the world while the board shows the floor
 */
export default function createDungeonStore(deps: DungeonDeps): DungeonStore {
  const walk = createStore<DungeonWalk | null>(null);
  const busy = createStore(false);
  const player = createMotionPlayer();
  /** The run whose clear call failed twice, asked again on the next action or resume */
  let pendingClear: string | null = null;
  /** Whether the last drop was refused and said so, so a retry stays quiet */
  let fallRefused = false;
  /** Whether the shut door the walker is bumping has been said, until they move */
  let blockedSaid = false;
  /** The blocks the last settled party read cleared, and the run it was read for */
  let settled: { run: string; moves: ReadonlySet<FloorDoorKind> } | null = null;

  function readOpenings(current: DungeonWalk): FloorOpenings {
    return { beaten: current.beaten, fieldMoves: current.fieldMoves };
  }

  /** What the same run's last read cleared, or nothing for a run not read yet */
  function seedMoves(runId: string): ReadonlySet<FloorDoorKind> {
    return settled?.run === runId ? settled.moves : NO_FIELD_MOVES;
  }

  function enter(run: DungeonRunRecord): void {
    player.clear();

    const clearing = deps.fieldMoves?.(run) ?? NO_FIELD_MOVES;

    walk.set({
      ...createFloorWalk(drawRunFloor(run)),
      run,
      beaten: readBeaten(run),
      claimed: new Set(),
      engaged: new Set(),
      fighting: null,
      fieldMoves: clearing instanceof Promise ? seedMoves(run.id) : clearing,
    });
    if (clearing instanceof Promise) {
      // A block opens for the run's party the moment the read settles, whichever floor it is on
      clearing.then(
        (moves) => {
          settled = { run: run.id, moves };
          update(run.id, (current) => ({ ...current, fieldMoves: moves }));
        },
        () => undefined,
      );
    }
  }

  /** Change the walk only while it is still the same run's */
  function update(runId: string, change: (current: DungeonWalk) => DungeonWalk): void {
    const current = walk.get();

    if (current?.run.id === runId) {
      walk.set(change(current));
    }
  }

  function close(run: DungeonRunRecord): void {
    player.clear();
    walk.set(null);
    deps.closed(run);
  }

  /** Set an action going; `hold` reports its failures, so this only keeps it from floating */
  function start(task: Promise<void>): void {
    task.catch((error: unknown) => {
      deps.notify({ kind: 'failed', error });
    });
  }

  /** Hold every step and action while a call is out */
  async function hold<T>(call: () => Promise<T>): Promise<T | undefined> {
    busy.set(true);
    try {
      return await call();
    } catch (error) {
      deps.notify({ kind: 'failed', error });
      return undefined;
    } finally {
      busy.set(false);
    }
  }

  async function engage(current: DungeonWalk, foe: FloorFoe, spotted: boolean): Promise<void> {
    const runId = current.run.id;

    // Engaged once: a foe walked away from does not call out again this visit
    update(runId, (value) => ({ ...value, engaged: new Set(value.engaged).add(foe.id) }));

    const answer = await hold(async () => {
      const taken = await deps.engage(foe, spotted, findFightRental(current.run, foe));

      if (taken === false) {
        return null;
      }
      // The Factory's picks go with the start; every other fight takes the run's party
      return startDungeonFight(runId, foe.id, taken === true ? undefined : taken);
    });

    if (answer == null) {
      return;
    }
    if (answer === 'refused') {
      // A start can end the run (a fight nobody settled is a loss), so
      // the run is read again, and a run that has ended closes the layer
      const run = await hold(async () => readDungeonRun(current.run.ref));

      if (run?.id === runId && run.status !== 'active') {
        if (walk.get()?.run.id === runId) {
          close(run);
        }
        return;
      }
      deps.notify({ kind: 'refused', action: 'fight' });
      return;
    }
    // A win nobody settled, settled by this start, may have healed the party or hung an award
    const started = isFightStart(answer) ? answer : null;
    let beaten: 'beaten' | 'beaten-healed' | null = null;

    if (typeof answer === 'string') {
      beaten = answer;
    } else if ('beaten' in answer) {
      beaten = answer.beaten;
    }

    const award = typeof answer === 'string' ? undefined : answer.award;

    if (beaten === 'beaten-healed' || started?.healed === true) {
      deps.notify({ kind: 'healed', partner: findKeyPartner(current.run.ref.key) });
    }
    if (award != null) {
      deps.notify({ kind: 'award', award });
    }

    // Whatever the settled win left in the bag is said as items found
    const left = typeof answer === 'string' ? undefined : answer.items;

    if (left != null && left.length > 0) {
      deps.found(left);
    }
    if (started == null) {
      update(runId, (value) => ({ ...value, beaten: new Set(value.beaten).add(foe.id) }));
      // The boss was beaten by a settle whose answer never arrived: the
      // clear it would have asked for is asked now
      clearIfDone(runId);
      return;
    }
    update(runId, (value) => ({ ...value, fighting: foe.id }));
    deps.fight({ id: started.battle, replay: false, dungeon: { run: runId, foe: foe.id } });
  }

  async function claim(current: DungeonWalk, stash: FloorStash): Promise<void> {
    const runId = current.run.id;
    const answer = await hold(async () => claimDungeonStash(runId, stash.id));

    if (answer == null) {
      return;
    }
    if (answer === 'refused') {
      deps.notify({ kind: 'refused', action: 'stash' });
      return;
    }

    // Taken before or by this claim: either way the stash is spent
    update(runId, (value) => ({ ...value, claimed: new Set(value.claimed).add(stash.id) }));
    if (answer === 'taken') {
      deps.notify({ kind: 'taken', stash: stash.id });
    } else {
      deps.found(answer.items);
    }
  }

  async function climb(current: DungeonWalk): Promise<void> {
    // Refused here without a call while the guard stands; the server still has the last word
    if (!isTierBeaten(current.floor, 'guard', current.beaten)) {
      deps.notify({ kind: 'guarded' });
      return;
    }

    const answer = await hold(async () => advanceDungeonRun(current.run.id));

    if (answer == null) {
      return;
    }
    if (answer === 'refused') {
      deps.notify({ kind: 'refused', action: 'stairs' });
      return;
    }
    const { prize, ...run } = answer;

    // What reaching the floor paid, said and counted before the floor is walked
    if (prize != null) {
      deps.notify({ kind: 'milestone', floor: run.floor + 1, prize });
    }
    if (walk.get()?.run.id === run.id) {
      enter(run);
    }
  }

  /**
   * The walker fell through a broken tile: the run drops a floor, and the
   * floor below is walked from its entry. On floor 0 the run answers as
   * it stands, so the floor is walked from its entry again
   */
  async function fall(current: DungeonWalk): Promise<void> {
    const answer = await hold(async () => dropDungeonRun(current.run.id));

    if (answer == null) {
      return;
    }
    // A refused drop leaves the walker fallen, so the next step asks again: retry is
    // intended, and the refusal is said once rather than on every keypress
    if (answer === 'refused') {
      if (!fallRefused) {
        fallRefused = true;
        deps.notify({ kind: 'refused', action: 'fall' });
      }
      return;
    }
    fallRefused = false;
    if (walk.get()?.run.id === answer.id) {
      enter(answer);
      deps.notify({
        kind: 'fell',
        floor: answer.floor,
        restarted: answer.floor === current.run.floor,
      });
    }
  }

  /** What standing on the walker's cell sets off: a foe's sight, a stash, the stairs */
  function arrive(current: DungeonWalk): void {
    for (const foe of findFoesSeeing(
      current.floor,
      current.cell,
      readOpenings(current),
      current.keys,
    )) {
      if (!current.engaged.has(foe.id)) {
        start(engage(current, foe, true));
        return;
      }
    }

    const stash = findStashAt(current.floor, current.cell);

    if (stash != null && !current.claimed.has(stash.id)) {
      start(claim(current, stash));
      return;
    }
    // The stairs stand outside puzzle rooms, or inside a wing, which covers the whole floor
    const reachable = current.puzzle == null || isWingAt(current.floor, current.puzzle.index);

    if (reachable && current.cell === current.floor.stairs) {
      start(climb(current));
    }
  }

  /** Whether the walker stands in a cracked room on a tile that has given way */
  function isFallen(current: DungeonWalk): boolean {
    const inside = current.puzzle;

    return (
      inside != null &&
      current.floor.puzzles[inside.index]?.theme === PuzzleTheme.Cracked &&
      hasFallen(inside.state)
    );
  }

  /** Say a key picked up, or why a shut door held the step; a bump is said once until the walker moves */
  function sayDoor(
    before: DungeonWalk,
    after: DungeonWalk,
    direction: Direction,
    moved: boolean,
  ): void {
    if (moved) {
      blockedSaid = false;
      if (after.keys.size > before.keys.size) {
        deps.notify({ kind: 'key_taken' });
      }
      return;
    }

    const door = findDoorAt(before.floor, moveCell(before.cell, direction, before.floor.width));
    const block = door?.kind === 'cut' || door?.kind === 'smash' || door?.kind === 'surf';
    const shut =
      door != null &&
      (door.kind === 'lock'
        ? !before.keys.has(door.id)
        : block && !before.fieldMoves.has(door.kind));

    if (door != null && shut && !blockedSaid) {
      blockedSaid = true;
      deps.notify({ kind: 'blocked', door: door.kind });
    }
  }

  function step(direction: Direction): DungeonStep {
    if (retryClear()) {
      return STOOD;
    }

    const current = walk.get();

    // A forced move takes no input until it stops
    if (current == null || busy.get() || current.fighting != null || player.moving()) {
      return STOOD;
    }

    const result = stepFloor(current, direction, readOpenings(current));
    const next: DungeonWalk = { ...current, ...result.walk };

    walk.set(next);
    sayDoor(current, next, direction, result.moved);
    if (isFallen(next)) {
      start(fall(next));
    } else if (result.contact != null) {
      start(engage(next, result.contact, false));
    } else if (result.moved || result.changed.length > 0) {
      const motion = readMotion(current, next, direction);

      if (motion != null) {
        player.play(motion);
      }
      if (result.moved) {
        arrive(next);
      }
    }
    return { moved: result.moved, changed: result.changed };
  }

  /** When the next step may start: the last one's start plus the slide it takes */
  let nextStepAt = 0;

  /** How long a walk waits before it asks again whether a forced move has stopped */
  const FORCED_WAIT = 30;

  function untilNextStep(): number {
    if (player.moving()) {
      return FORCED_WAIT;
    }

    const owed = nextStepAt - Date.now();

    return owed > 0 ? owed : STEP_PACE;
  }

  /** The floor direction of a one-cell offset, or null for a diagonal */
  function directionOf(way: [number, number]): Direction | null {
    const [dx, dy] = way;

    if (dx === 0 && dy === -1) {
      return 0;
    }
    if (dx === 1 && dy === 0) {
      return 1;
    }
    if (dx === 0 && dy === 1) {
      return 2;
    }
    return dx === -1 && dy === 0 ? 3 : null;
  }

  function stepBy(ways: [number, number][]): void {
    const current = walk.get();

    if (current == null || player.moving() || Date.now() < nextStepAt) {
      return;
    }

    const openings = readOpenings(current);
    let first: Direction | null = null;

    for (const way of ways) {
      const direction = directionOf(way);

      if (direction == null) {
        continue;
      }
      first ??= direction;

      // The way the rules let the walker act on: a move, a push, a foe or a door's answer
      const probe = stepFloor(current, direction, openings);

      if (probe.moved || probe.changed.length > 0 || probe.contact != null) {
        const result = step(direction);

        if (result.moved || result.changed.length > 0) {
          nextStepAt = Date.now() + STEP_PACE;
        }
        return;
      }
    }
    // Every way is shut: turn toward the first, which is what the interact key reaches
    if (first != null) {
      step(first);
    }
  }

  function route(cell: number): Direction[] {
    const current = walk.get();

    if (current == null || cell < 0 || cell >= current.floor.width * current.floor.height) {
      return [];
    }

    const { width } = current.floor;
    const openings = readOpenings(current);
    // Each cell reached once, by the walk that first stood on it, with the way it came
    const reached = new Map<number, { from: number; way: Direction | null; walk: DungeonWalk }>();
    const queue: number[] = [current.cell];
    let nearest = current.cell;
    let nearestGap = Infinity;

    reached.set(current.cell, { from: -1, way: null, walk: current });
    // The way over the grid, breadth first, the closest to the cell kept for when it is shut
    for (let at = 0; at < queue.length; at++) {
      const here = queue[at];
      const standing = reached.get(here)?.walk;
      const gap = Math.hypot(
        (here % width) - (cell % width),
        Math.floor(here / width) - Math.floor(cell / width),
      );

      if (standing == null) {
        continue;
      }
      if (gap < nearestGap) {
        nearest = here;
        nearestGap = gap;
      }
      if (here === cell) {
        break;
      }
      for (const way of ALL_WAYS) {
        const result = stepFloor(standing, way, openings);

        if (!result.moved || reached.has(result.walk.cell)) {
          continue;
        }
        reached.set(result.walk.cell, {
          from: here,
          way,
          walk: { ...standing, ...result.walk },
        });
        queue.push(result.walk.cell);
      }
    }

    const ways: Direction[] = [];

    for (let at = nearest; at !== current.cell;) {
      const entry = reached.get(at);

      if (entry?.way == null) {
        return [];
      }
      ways.push(entry.way);
      at = entry.from;
    }
    return ways.reverse();
  }

  function reach(): void {
    if (retryClear()) {
      return;
    }

    const current = walk.get();

    if (current == null || busy.get() || current.fighting != null) {
      return;
    }

    const ahead = findNextCell(current.floor, current.cell, current.facing);

    if (ahead < 0) {
      return;
    }

    const foe = findFoeAt(current.floor, ahead);

    if (foe != null && !current.beaten.has(foe.id)) {
      start(engage(current, foe, false));
      return;
    }

    const stash = findStashAt(current.floor, ahead);

    if (stash != null && !current.claimed.has(stash.id)) {
      start(claim(current, stash));
    }
  }

  async function open(
    ref: DungeonRef,
    party: string[],
    partner?: number,
    from?: 'start',
  ): Promise<'cleared' | 'locked' | 'busy' | 'barred' | 'failed' | null> {
    const answer = await hold(async () => openDungeonRun(ref, party, partner, from));

    // The call failed and `hold` said so; the player is still outside
    if (answer == null) {
      return 'failed';
    }
    if (typeof answer === 'string') {
      return answer;
    }
    enter(answer);
    return null;
  }

  async function resume(ref: DungeonRef): Promise<boolean> {
    // The floor's entry, never mid-puzzle: puzzle state lives in the browser and is gone
    const run = await hold(async () => readDungeonRun(ref));

    // A clear that never answered, on a run the server has cleared: asked
    // once, so the kind's awards are retried and the result is said
    if (run?.status === 'cleared' && pendingClear === run.id) {
      pendingClear = null;

      const cleared = await hold(async () => clearDungeonRun(run.id));

      if (cleared != null && cleared !== 'refused') {
        close(cleared);
      }
      return false;
    }
    if (run?.status !== 'active') {
      return false;
    }
    enter(run);
    return true;
  }

  async function leave(): Promise<void> {
    if (retryClear()) {
      return;
    }

    const current = walk.get();

    if (current == null) {
      return;
    }

    const runId = current.run.id;
    const left = await hold(async () => {
      await leaveDungeonRun(runId);
      return true;
    });

    if (left === true && walk.get()?.run.id === runId) {
      close({ ...current.run, status: 'left' });
    }
  }

  function fought(result: DungeonFightResult): void {
    const current = walk.get();

    if (current?.run.id !== result.run.id) {
      return;
    }

    // A lost fight ends the run on the server, and the board goes back to the world
    if (!result.won || result.run.status !== 'active') {
      close(result.run);
      return;
    }

    const next: DungeonWalk = {
      ...current,
      run: result.run,
      beaten: readBeaten(result.run),
      fighting: null,
    };

    walk.set(next);
    clearIfDone(next.run.id);
  }

  /**
   * Ask again for a clear whose call failed, on the run still walked.
   * Answers whether it did, so the action that found it waits for it
   */
  function retryClear(): boolean {
    const current = walk.get();

    if (pendingClear == null || current?.run.id !== pendingClear || busy.get()) {
      return false;
    }
    start(clear(current));
    return true;
  }

  /** The boss down on a floor with no stairs is the clear */
  function clearIfDone(runId: string): void {
    const current = walk.get();

    if (
      current?.run.id === runId &&
      current.floor.stairs == null &&
      hasBoss(current.floor) &&
      isTierBeaten(current.floor, 'boss', current.beaten)
    ) {
      start(clear(current));
    }
  }

  function release(foe: string): void {
    const current = walk.get();

    if (current?.fighting === foe) {
      walk.set({ ...current, fighting: null });
    }
  }

  async function clear(current: DungeonWalk, again = true): Promise<void> {
    const answer = await hold(async () => clearDungeonRun(current.run.id));

    // The call failed, and the kind's awards ride on it: asked once more
    // at once, then kept for the next action or resume
    if (answer == null) {
      if (again) {
        await clear(current, false);
      } else {
        pendingClear = current.run.id;
      }
      return;
    }
    if (pendingClear === current.run.id) {
      pendingClear = null;
    }
    if (answer === 'refused') {
      deps.notify({ kind: 'refused', action: 'clear' });
      return;
    }
    if (walk.get()?.run.id === answer.id) {
      close(answer);
    }
  }

  return {
    walk,
    busy,
    motion: player.view,
    moving: player.moving,
    enter,
    open,
    resume,
    step,
    stepBy,
    untilNextStep,
    route,
    reach,
    leave,
    fought,
    release,
  };
}
