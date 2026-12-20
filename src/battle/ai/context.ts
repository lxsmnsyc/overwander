import { Stats } from '../../data/constants/stats';
import { MoveAffects, Moves } from '../../data/ids/moves';
import { TeamStatuses } from '../../data/ids/status';
import { getMoveData } from '../../data/moves';
import type Battle from '../battle';
import {
  BattleEvents,
  type CheckUnitAIRatingEvent,
  type MoveTarget,
  MoveTargetType,
} from '../events';
import type Team from '../team';
import type Unit from '../unit';
import { knowsMove } from './fog';
import { getTrainerSkill } from './skill';

/** How strong a unit currently is. Internal to the AI module */
export function checkUnitRating(battle: Battle, source: Unit): number {
  const event: CheckUnitAIRatingEvent = {
    id: 'CheckUnitAIRating',
    disabled: false,
    source,
    rating: 0,
  };
  battle.emit(BattleEvents.CheckUnitAIRating, event);
  return event.rating;
}

/** Every move a unit carries, bar the walk off the field every unit has */
function* carriedMoves(unit: Unit): IterableIterator<Moves> {
  for (const state of Object.values(unit.moves)) {
    // oxlint-disable-next-line typescript/no-unnecessary-condition
    if (state && state.move !== Moves.Switch) {
      yield state.move;
    }
  }
}

/** Milliseconds until a unit's cast in progress lands: what is left of it, then its travel */
export function landsIn(unit: Unit): number {
  const cast = unit.casting;

  if (cast == null) {
    return 0;
  }
  return cast.time.duration - cast.time.progress + unit.checkMoveDelay(cast.move, cast.target);
}

/** Milliseconds from casting a move now until it takes effect */
export function effectIn(unit: Unit, move: Moves, target: MoveTarget): number {
  return unit.checkMoveCastTime(move, target) + unit.checkMoveDelay(move, target);
}

/** Whether a move cast at this target lands on the unit */
export function reaches(caster: Unit, move: Moves, target: MoveTarget, unit: Unit): boolean {
  switch (target.type) {
    case MoveTargetType.Unit:
      return target.unit === unit;
    case MoveTargetType.Team:
      return target.team === unit.team;
    default: {
      const { affects } = getMoveData(move);
      const enemy = caster.team.alliance !== unit.team.alliance;

      return (
        (affects & MoveAffects.Unit) !== 0 &&
        (affects & (enemy ? MoveAffects.Enemy : MoveAffects.Own)) !== 0
      );
    }
  }
}

/**
 * What one unit's decision knows about the field, worked out once per
 * decision rather than once per move and target it weighs. Scoring is a
 * pure question, so nothing here goes stale while a decision runs
 */
export class AIContext {
  private readonly ratings = new Map<Unit, number>();
  private readonly healthShares = new Map<Team, number>();

  /** Milliseconds into a foe's cast before this side's trainer reacts to it */
  readonly reaction: number;

  constructor(
    readonly battle: Battle,
    readonly source: Unit,
  ) {
    this.reaction = getTrainerSkill(source.team).reaction;
  }

  /** The living units on the caster's side, the caster included */
  *friends(): IterableIterator<Unit> {
    for (const unit of this.battle.units()) {
      if (unit.alive && unit.team.alliance === this.source.team.alliance) {
        yield unit;
      }
    }
  }

  /** The living units on every other side */
  *foes(): IterableIterator<Unit> {
    for (const unit of this.battle.units(this.source.team.alliance)) {
      if (unit.alive) {
        yield unit;
      }
    }
  }

  /** Whether any living foe has shown a move that passes the test */
  foesKnow(test: (move: Moves) => boolean): boolean {
    for (const foe of this.foes()) {
      for (const move of carriedMoves(foe)) {
        if (knowsMove(this.source, foe, move) && test(move)) {
          return true;
        }
      }
    }
    return false;
  }

  /**
   * Whether a foe is winding up a move that will reach this unit, passes
   * the test, and lands no sooner than `after` milliseconds from now. A
   * cast is on show, so this is no peek
   */
  incoming(unit: Unit, test: (move: Moves) => boolean, after = 0): boolean {
    for (const foe of this.foes()) {
      const cast = foe.casting;

      if (
        cast != null &&
        cast.time.progress >= this.reaction &&
        test(cast.move) &&
        reaches(foe, cast.move, cast.target, unit) &&
        landsIn(foe) >= after
      ) {
        return true;
      }
    }
    return false;
  }

  /**
   * Whether a foe's stats lean towards what a screen stops: its Attack
   * over its Special Attack for Reflect, the other way for Light Screen.
   * A species' build is plain to see, so this is a guess, not a peek
   */
  foesLean(screen: TeamStatuses): boolean {
    for (const foe of this.foes()) {
      const physical = foe.checkStat(Stats.Attack, 0);
      const special = foe.checkStat(Stats.SpecialAttack, 0);

      if (screen === TeamStatuses.Reflect ? physical >= special : special >= physical) {
        return true;
      }
    }
    return false;
  }

  /** Whether the caster's side is the slower one on average */
  slowerSide(): boolean {
    let ours = 0;
    let friends = 0;
    let theirs = 0;
    let foes = 0;

    for (const friend of this.friends()) {
      ours += friend.resolveStat(Stats.Speed, 0);
      friends += 1;
    }
    for (const foe of this.foes()) {
      theirs += foe.resolveStat(Stats.Speed, 0);
      foes += 1;
    }
    return friends > 0 && foes > 0 && ours / friends < theirs / foes;
  }

  rating(unit: Unit): number {
    let rating = this.ratings.get(unit);

    if (rating == null) {
      rating = checkUnitRating(this.battle, unit);
      this.ratings.set(unit, rating);
    }
    return rating;
  }

  /**
   * How big a threat a unit is to the caster, in bands from 0 (under
   * half the caster's rating) to 3 (half again or more)
   */
  threatBand(unit: Unit): number {
    const ratio = this.rating(unit) / Math.max(1, this.rating(this.source));

    if (ratio >= 1.5) {
      return 3;
    }
    if (ratio >= 1) {
      return 2;
    }
    if (ratio >= 0.5) {
      return 1;
    }
    return 0;
  }

  /** A team's remaining health over its full health, fainted units counting as none */
  healthShare(team: Team = this.source.team): number {
    let share = this.healthShares.get(team);

    if (share == null) {
      let health = 0;
      let max = 0;

      for (const unit of team.units) {
        max += Math.max(1, unit.checkStat(Stats.HP, 0));
        if (unit.alive) {
          health += unit.health;
        }
      }
      share = max > 0 ? health / max : 0;
      this.healthShares.set(team, share);
    }
    return share;
  }
}

/** The decision in progress, per battle */
const current = new WeakMap<Battle, AIContext>();

/** Run a decision with one context shared by every question it asks */
export function withAIContext<T>(battle: Battle, source: Unit, decide: () => T): T {
  const previous = current.get(battle);
  const estimating = battle.estimating;

  current.set(battle, new AIContext(battle, source));
  battle.estimating = true;
  try {
    return decide();
  } finally {
    battle.estimating = estimating;
    if (previous == null) {
      current.delete(battle);
    } else {
      current.set(battle, previous);
    }
  }
}

/**
 * The context of the decision being made for this unit. A question
 * asked outside a decision, as a test does, gets a fresh one
 */
export function getAIContext(battle: Battle, source: Unit): AIContext {
  const context = current.get(battle);

  return context?.source === source ? context : new AIContext(battle, source);
}
