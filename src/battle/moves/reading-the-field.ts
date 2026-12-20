import { AttackPriority, EventPriority } from '../../core/event-emitter';
import { MoveCategories, Moves } from '../../data/ids/moves';
import { getMoveData } from '../../data/moves';
import { USELESS_PENALTY } from '../ai/score';
import type Battle from '../battle';
import { BattleEvents, MoveTargetType } from '../events';
import type Unit from '../unit';
import { scoreAsCall } from '../ai/choose-move';
import { effectIn, landsIn } from '../ai/context';

/**
 * The three that watch what somebody else is doing.
 *
 * Sucker Punch and Me First both read "is the target about to attack"
 * in the main games, which is a question about turn order there and a
 * question about the field here: a unit is either mid-cast on a
 * damaging move or it is not. That is a better home for both than the
 * coin flip on speed they were, and it is why they carry a shorter
 * wind-up rather than a turn taken first.
 *
 * Copycat takes the last move anybody cast, whoever cast it
 * https://bulbapedia.bulbagarden.net/wiki/Sucker_Punch_(move)
 */

/** What Me First gives back for reading the field right */
const ME_FIRST_POWER = 1.5;

/** Neither of the fallbacks is a move anybody copied on purpose */
const NOT_COPIED = new Set<Moves>([
  Moves.Copycat,
  Moves.Struggle,
  Moves.Attack,
  Moves.Switch,
  Moves.Sketch,
]);

/** Sucker Punch and Thunderclap, which only land on a target that is swinging */
const SUCKERS = new Set<Moves>([Moves.SuckerPunch, Moves.Thunderclap]);

/** The move a unit is committed to right now, whatever kind it is */
function committed(unit: Unit): Moves | undefined {
  return unit.casting?.move ?? unit.channeling?.move;
}

/** The move a unit is committed to right now, if it is a damaging one */
function swinging(unit: Unit): Moves | undefined {
  const move = unit.casting?.move ?? unit.channeling?.move;

  return move != null && getMoveData(move).category !== MoveCategories.Status ? move : undefined;
}

export default function setupReadingTheField(battle: Battle): void {
  /** The last move cast on the field, by anybody */
  let copied: Moves | undefined;

  /** Who is in the middle of a Me First, so the bonus lands on that move */
  const taking = new Set<Unit>();

  battle.on(BattleEvents.UnitTriggerMove, AttackPriority.Post, (event) => {
    if (!NOT_COPIED.has(event.move)) {
      copied = event.move;
    }
  });

  // Both wait for a target that has committed to something
  battle.on(BattleEvents.CheckUnitAIMoveUsable, AttackPriority.Exact, (event) => {
    if (!event.usable) {
      return;
    }

    if (SUCKERS.has(event.move) || event.move === Moves.MeFirst) {
      const target = event.target.type === MoveTargetType.Unit ? event.target.unit : undefined;

      // The target has to still be swinging when this goes off, so a
      // cast that will land first is no opening
      event.usable =
        target != null &&
        swinging(target) != null &&
        (target.casting == null ||
          landsIn(target) >= effectIn(event.source, event.move, event.target));
    }
    if (event.move === Moves.UpperHand) {
      const target = event.target.type === MoveTargetType.Unit ? event.target.unit : undefined;
      const move = target == null ? undefined : committed(target);

      event.usable = move != null && (getMoveData(move).priority ?? 0) > 0;
    }
    if (event.move === Moves.Copycat) {
      event.usable = copied != null;
    }
  });

  // Upper Hand only beats a move that was itself thrown to come first
  battle.on(BattleEvents.CheckUnitMoveImmunity, EventPriority.Post, (event) => {
    if (
      event.immune ||
      event.move !== Moves.UpperHand ||
      event.target.type !== MoveTargetType.Unit
    ) {
      return;
    }

    const move = committed(event.target.unit);

    if (move == null || (getMoveData(move).priority ?? 0) <= 0) {
      event.immune = true;
    }
  });

  // A Sucker Punch thrown at a target that is not swinging hits
  // nothing at all
  battle.on(BattleEvents.CheckUnitMoveImmunity, EventPriority.Post, (event) => {
    if (
      !event.immune &&
      SUCKERS.has(event.move) &&
      event.target.type === MoveTargetType.Unit &&
      swinging(event.target.unit) == null
    ) {
      event.immune = true;
    }
  });

  battle.on(BattleEvents.UnitTriggerMoveEffect, AttackPriority.Exact, (event) => {
    if (event.move === Moves.Copycat) {
      if (copied == null) {
        event.source.triggerMoveEffectFailed(event.move, event.target, event.steps);
        return;
      }
      cast(event.source, copied, event);
      return;
    }

    if (event.move !== Moves.MeFirst || event.target.type !== MoveTargetType.Unit) {
      return;
    }

    const target = event.target.unit;
    const taken = swinging(target);

    if (taken == null) {
      event.source.triggerMoveEffectFailed(event.move, event.target, event.steps);
      return;
    }

    // Taken out of its mouth: the cast is cut off and the user fires
    // the same move back before it can be finished
    target.stopCast();
    cast(event.source, taken, event);
  });

  /** Fires a taken move, following the finish-cast flow Mirror Move uses */
  function cast(
    source: Unit,
    move: Moves,
    event: { target: Parameters<Unit['triggerMove']>[1] },
  ): void {
    const steps = source.checkMoveSteps(move, event.target);

    source.triggerMove(move, event.target, steps);

    if (steps > 0) {
      source.channel(move, event.target, steps - 1);
    }
  }

  // Me First gives back half again for reading the field right
  battle.on(BattleEvents.CheckUnitMovePower, EventPriority.Post, (event) => {
    if (event.power != null && taking.has(event.source)) {
      event.power *= ME_FIRST_POWER;
    }
  });

  battle.on(BattleEvents.UnitTriggerMoveEffect, AttackPriority.Pre, (event) => {
    if (event.move === Moves.MeFirst) {
      taking.add(event.source);
    }
  });

  battle.on(BattleEvents.UnitTriggerMoveEnd, EventPriority.Post, (event) => {
    taking.delete(event.source);
  });

  // Each is worth what it would fire: the last move on the field, or
  // the target's own move at Me First's extra power
  battle.on(BattleEvents.CheckUnitAIMoveScore, AttackPriority.Post, (event) => {
    if (event.move === Moves.Copycat) {
      if (copied == null) {
        event.score -= USELESS_PENALTY;
      } else {
        scoreAsCall(battle, event, copied);
      }
      return;
    }

    const taken =
      event.move === Moves.MeFirst && event.target.type === MoveTargetType.Unit
        ? swinging(event.target.unit)
        : undefined;

    if (taken != null) {
      taking.add(event.source);
      try {
        scoreAsCall(battle, event, taken);
      } finally {
        taking.delete(event.source);
      }
    }
  });
}
