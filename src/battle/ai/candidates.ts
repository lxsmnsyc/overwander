import {
  MoveAffects,
  MoveAttackFlags,
  MoveCategories,
  MoveTargets,
  type Moves,
} from '../../data/ids/moves';
import { getMoveData } from '../../data/moves';
import type Battle from '../battle';
import {
  BattleEvents,
  type CheckUnitAIMoveUsableEvent,
  type MoveTarget,
  MoveTargetType,
  type UnitAttackEvent,
  type UnitAttackResolveAmountEvent,
} from '../events';
import { HEALTH_SCALED_MOVES, estimateFixedDamage } from '../moves/fixed-damage';
import { MULTI_HIT_MOVES, estimateMoveHits } from '../moves/multi-hit';
import { feedsOwnSide } from '../moves/friendly-fire';
import type Unit from '../unit';

/**
 * What the chooser asks of a move before it scores it: what it would do
 * to a target, whether it would do anything, and who it could be aimed at
 */

/**
 * Expected damage simulated through the engine's own resolver: a
 * synthetic UnitAttackResolveDamage event runs the real damage
 * pipeline (effectiveness, STAB, Reflect, burn, abilities) without
 * applying anything to the target.
 *
 * The Critical flag is set the way a real hit sets it, and the
 * Simulated flag makes the resolver skip both rolls: no chance of a
 * critical, only one that is certain (Storm Throw), and the middle of
 * the damage range.
 */
export function estimateMoveDamage(
  battle: Battle,
  source: Unit,
  move: Moves,
  target: Unit,
): number {
  const data = getMoveData(move);
  const moveTarget: MoveTarget = { type: MoveTargetType.Unit, unit: target };

  let flags = MoveAttackFlags.Simulated;
  let value: number;

  // A fixed-damage move carries no power, so it has to be asked what
  // it takes off. Pure and HealthScaled the way its trigger sets
  // them, so the resolver treats the estimate as it treats the hit
  const fixed = estimateFixedDamage(source, move, target);

  if (fixed != null) {
    value = fixed;
    flags |= MoveAttackFlags.Pure;

    if (HEALTH_SCALED_MOVES.has(move)) {
      flags |= MoveAttackFlags.HealthScaled;
    }
  } else if (data.category === MoveCategories.Status) {
    return 0;
  } else {
    // Asked before the table: a Flail or a Gyro Ball carries no
    // power there, only what it works out against this target
    const power = source.checkMovePower(move, moveTarget) ?? data.power;

    if (power == null) {
      return 0;
    }
    value = power;
    flags |= MoveAttackFlags.Critical;
  }

  const parent: UnitAttackEvent = {
    id: 'UnitAttack',
    disabled: false,
    source,
    target,
    move,
    value,
    category: data.category,
    type: source.checkMoveType(move, moveTarget),
    flags,
    success: false,
  };

  const event: UnitAttackResolveAmountEvent = {
    id: 'UnitAttackResolveDamage',
    disabled: false,
    parent,
    value: parent.value,
  };
  battle.emit(BattleEvents.UnitAttackResolveDamage, event);

  // The resolver answers for one strike; a multi-hit move lands
  // several off the same cast, as many as the user's own kit rolls
  const hits = source.checkMoveHits(
    move,
    moveTarget,
    estimateMoveHits(move),
    MULTI_HIT_MOVES[move]?.max ?? 1,
  );
  return event.value * hits;
}

/**
 * Whether the move would do anything against this target. A move
 * that answers no is not scored at all, so the AI never spends a
 * cast on something that resolves to "but it failed!"
 */
export function isMoveUsable(
  battle: Battle,
  source: Unit,
  move: Moves,
  target: MoveTarget,
): boolean {
  const event: CheckUnitAIMoveUsableEvent = {
    id: 'CheckUnitAIMoveUsable',
    disabled: false,
    source,
    move,
    target,
    usable: true,
  };
  battle.emit(BattleEvents.CheckUnitAIMoveUsable, event);
  return event.usable;
}

/**
 * Whether the side a move reaches for still has anybody on it.
 *
 * A move that only reaches the enemy has nothing left to do once the
 * enemy is down: the fan-out at trigger time would find nobody, and
 * the cast, the cooldown and the opening would all be spent on
 * empty air. Anything that reaches its own side always has at least
 * the user to reach
 */
function hasLivingTarget(battle: Battle, source: Unit, affects: number): boolean {
  if (!(affects & MoveAffects.Enemy)) {
    return true;
  }
  for (const unit of battle.units(source.team.alliance)) {
    if (unit.alive) {
      return true;
    }
  }
  return false;
}

/**
 * Collect the candidate targets on the field for a move, from the
 * way it is cast and what it says it reaches. **No candidates means
 * the move is not a candidate**: a move with nothing to aim at is
 * left out of the running rather than offered with nothing named,
 * which is how a unit ends up winding up move after move at an
 * empty field
 */
export function collectTargets(battle: Battle, source: Unit, move: Moves): MoveTarget[] {
  // The move's own table, not the resolved targeting: what a
  // caster may point at is the move's, while what the move reaches
  // once it goes off is whatever widened it. A boss still aims its
  // Tackle at one enemy, and the fan-out is what carries it to the
  // rest, so the chooser still weighs the move per target
  const { target, affects } = getMoveData(move);

  /**
   * A move cast at nobody picks nothing: who it reaches is worked
   * out when it goes off, so it scores as a single targetless use
   */
  if (target === MoveTargets.None) {
    return hasLivingTarget(battle, source, affects) ? [{ type: MoveTargetType.None }] : [];
  }

  const targets: MoveTarget[] = [];
  const ownTeam = source.team;
  const ownAlliance = ownTeam.alliance;

  function addUnits(units: Iterable<Unit>, skipSource: boolean): void {
    for (const unit of units) {
      if (unit.alive && !(skipSource && unit === source)) {
        targets.push({ type: MoveTargetType.Unit, unit });
      }
    }
  }

  if (target === MoveTargets.Unit) {
    if (affects & MoveAffects.Self) {
      targets.push({ type: MoveTargetType.Unit, unit: source });
    }
    if (affects & MoveAffects.Own) {
      addUnits(ownTeam.units, true);
    }
    if (affects & MoveAffects.Ally) {
      for (const team of ownAlliance.teams) {
        if (team !== ownTeam) {
          addUnits(team.units, false);
        }
      }
    }
    if (affects & MoveAffects.Enemy) {
      addUnits(battle.units(ownAlliance), false);
    }
    // A plain attack may also be fed to whatever on the caster's
    // own team absorbs it; the usability rule refuses the rest
    if (feedsOwnSide(move)) {
      addUnits(ownTeam.units, true);
    }
  } else {
    if (affects & MoveAffects.Own) {
      targets.push({ type: MoveTargetType.Team, team: ownTeam });
    }
    if (affects & MoveAffects.Ally) {
      for (const team of ownAlliance.teams) {
        if (team !== ownTeam) {
          targets.push({ type: MoveTargetType.Team, team });
        }
      }
    }
    if (affects & MoveAffects.Enemy) {
      for (const team of battle.teams(ownAlliance)) {
        targets.push({ type: MoveTargetType.Team, team });
      }
    }
  }

  return targets;
}
