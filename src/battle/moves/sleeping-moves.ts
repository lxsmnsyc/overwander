import { AttackPriority, EventPriority } from '../../core/event-emitter';
import { Moves } from '../../data/ids/moves';
import type Battle from '../battle';
import { BattleEvents } from '../events';
import { ASLEEP_STATUSES } from '../status';
import type Unit from '../unit';
import { hasAnyStatus } from '../unit-checks';
import { scoreAsAverage } from '../ai/choose-move';

/**
 * The two moves that only work while the user is asleep. Sleep is not
 * usually a state a unit acts from, so both are cast through the
 * sleeping status' own opening rather than in spite of it
 */
const ASLEEP_ONLY = new Set<Moves>([Moves.Snore, Moves.SleepTalk]);

/**
 * What Sleep Talk will not call on: itself, the two fallbacks, the
 * other move that only works asleep, and Sketch, which is spent when
 * it is drawn and would otherwise be drawn in its sleep for free
 */
const NOT_CALLED = new Set<Moves>([
  Moves.SleepTalk,
  Moves.Snore,
  Moves.Struggle,
  Moves.Attack,
  Moves.Switch,
  Moves.Metronome,
  Moves.MirrorMove,
  Moves.Sketch,
]);

function isAsleep(unit: Unit): boolean {
  return hasAnyStatus(unit, ASLEEP_STATUSES);
}

/** What Sleep Talk may draw from: the unit's own moves, bar the ones it will not call */
function talkPool(unit: Unit): Moves[] {
  const pool: Moves[] = [];

  for (const key of Object.keys(unit.moves)) {
    // The move table is keyed by the move enum, which comes back as
    // a string from Object.keys
    // oxlint-disable-next-line typescript/no-unnecessary-type-assertion
    const move = Number(key) as Moves;

    if (!NOT_CALLED.has(move)) {
      pool.push(move);
    }
  }
  return pool;
}

export default function setupSleepingMoves(battle: Battle): void {
  // It draws at random, so it is worth the average of what it could draw
  battle.on(BattleEvents.CheckUnitAIMoveScore, AttackPriority.Post, (event) => {
    if (event.move === Moves.SleepTalk) {
      scoreAsAverage(battle, event, talkPool(event.source));
    }
  });

  battle.on(BattleEvents.CheckUnitAIMoveUsable, AttackPriority.Exact, (event) => {
    if (event.usable && ASLEEP_ONLY.has(event.move)) {
      event.usable = isAsleep(event.source);
    }
  });

  // Awake, neither of them happens at all: the move is refused where
  // it is asked for rather than fired and then undone
  battle.on(BattleEvents.CheckUnitTriggerMove, EventPriority.Exact, (event) => {
    if (event.success && ASLEEP_ONLY.has(event.move) && !isAsleep(event.source)) {
      event.success = false;
    }
  });

  battle.on(BattleEvents.UnitTriggerMoveEffect, AttackPriority.Exact, (event) => {
    if (event.move !== Moves.SleepTalk) {
      return;
    }

    const pool = talkPool(event.source);

    if (pool.length === 0) {
      event.source.triggerMoveEffectFailed(event.move, event.target, event.steps);
      return;
    }

    const called = pool[Math.floor(battle.random() * pool.length)];
    const steps = event.source.checkMoveSteps(called, event.target);

    event.source.triggerMove(called, event.target, steps);

    if (steps > 0) {
      event.source.channel(called, event.target, steps - 1);
    }
  });
}
