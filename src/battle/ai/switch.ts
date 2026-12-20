import { AttackPriority, EventPriority } from '../../core/event-emitter';
import { Stats } from '../../data/constants/stats';
import { Types, getTypeFactor } from '../../data/constants/types';
import { Items } from '../../data/ids/items';
import { MoveCategories, MoveTargetPriorities, Moves } from '../../data/ids/moves';
import { Statuses } from '../../data/ids/status';
import { getMoveData } from '../../data/moves';
import { isPseudoMove } from '../../data/moves/pseudo';
import type Battle from '../battle';
import { BattleEvents, MoveTargetType } from '../events';
import type Unit from '../unit';
import { collectTargets, estimateMoveDamage, isMoveUsable } from './candidates';
import { getAIContext } from './context';
import { knowsMove } from './fog';
import { checkTeamUnit } from './rating';

/**
 * When the AI reaches for Switch.
 *
 * Switch has no cooldown, so nothing but its score keeps a trainer from
 * swapping its units about all fight. It starts far below Attack and
 * only rises in the spots listed here, and a pair that just swapped is
 * left alone for a while
 */

/** What Switch is docked from the base score, so it sits below Attack when nothing is wrong */
export const SWITCH_IDLE_PENALTY = 60;

/** The most a bad spot can add, so Switch stays a choice and never a reflex */
export const SWITCH_CAP = 90;

/** How long a unit that swapped, in or out, is left alone, in milliseconds */
export const SWITCH_GRACE = 8000;

/** What each doubling of the threat shed by swapping is worth */
const MATCHUP_STEP = 40;

/** A foe move this strong or stronger, against the unit, is what a swap is for */
const SUPER_EFFECTIVE = 2;

/** The least the replacement resists, as a factor, to count the matchup as shed */
const LEAST_RESISTED = 0.25;

/** A unit at or below this share of its health is weak enough to give up its place */
const WEAK_SHARE = 0.35;

/** How much healthier the replacement has to be */
const HEALTH_GAP = 0.4;

/** What each share of health gained by the swap is worth */
const HEALTH_WORTH = 80;

/** A bench unit below this share of its health is no refuge */
const REFUGE_SHARE = 0.3;

/** What a condition that keeps hurting is worth getting rid of */
const AFFLICTION_WORTH = 25;

/** The conditions a switch clears and that keep hurting until it does */
const AFFLICTIONS = [
  Statuses.BadlyPoisoned,
  Statuses.Seeding,
  Statuses.Cursed,
  Statuses.Perishing,
  Statuses.Drowsy,
  Statuses.Nightmared,
];

/** What each lowered stage is worth shedding, and where it stops */
const STAGE_WORTH = 8;
const STAGE_LIMIT = 4;

/** What a lock into a move that does nothing is worth shedding */
const LOCK_WORTH = 40;

/** The unit is built up enough that leaving would throw the build away */
const BOOSTED_STAGES = 2;

const CHOICE_ITEMS = [Items.ChoiceBand, Items.ChoiceSpecs, Items.ChoiceScarf];

/** Every move the unit has, bar the ones that are nobody's own */
function* realMoves(unit: Unit): IterableIterator<Moves> {
  for (const state of Object.values(unit.moves)) {
    // oxlint-disable-next-line typescript/no-unnecessary-condition
    if (state && !isPseudoMove(state.move)) {
      yield state.move;
    }
  }
}

/** The biggest factor any damaging move a foe has shown makes against these types */
function getThreat(source: Unit, unit: Unit): number {
  const defending = [...unit.types];
  let threat = 0;

  for (const foe of getAIContext(source.battle, source).foes()) {
    for (const state of Object.values(foe.moves)) {
      // oxlint-disable-next-line typescript/no-unnecessary-condition
      if (!state || !knowsMove(source, foe, state.move) || isPseudoMove(state.move)) {
        continue;
      }

      const data = getMoveData(state.move);

      if (data.category !== MoveCategories.Status && data.type !== Types.Unknown) {
        threat = Math.max(threat, getTypeFactor(data.type, defending));
      }
    }
  }
  return threat;
}

/** Whether a ready move of the unit would knock a foe out right now */
function hasReadyKnockout(battle: Battle, source: Unit): boolean {
  for (const move of realMoves(source)) {
    const state = source.moves[move];

    if (state == null || state.disabled || state.cooldown != null) {
      continue;
    }
    for (const target of collectTargets(battle, source, move)) {
      if (
        target.type === MoveTargetType.Unit &&
        target.unit.team.alliance !== source.team.alliance &&
        isMoveUsable(battle, source, move, target) &&
        estimateMoveDamage(battle, source, move, target.unit) >= target.unit.health
      ) {
        return true;
      }
    }
  }
  return false;
}

function sumStages(unit: Unit): number {
  let total = 0;

  for (const stage of Object.values(unit.stages)) {
    total += stage;
  }
  return total;
}

function hasBoost(unit: Unit): boolean {
  for (const stage of Object.values(unit.stages)) {
    if (stage >= BOOSTED_STAGES) {
      return true;
    }
  }
  return false;
}

function getHealthShare(unit: Unit): number {
  return unit.health / Math.max(1, unit.checkStat(Stats.HP, 0));
}

/**
 * Whether the unit is held to moves that do nothing here: an Encore or
 * a Choice item pins it to one move, and every move it could throw is
 * either shut out by that or has nothing to hit. A move that is only
 * cooling is a wait, not a lock
 */
function isLockedIntoNothing(battle: Battle, source: Unit): boolean {
  let held = source.status[Statuses.Encored] != null;

  for (const item of CHOICE_ITEMS) {
    held ||= source.hasItem(item);
  }
  if (!held) {
    return false;
  }

  for (const move of realMoves(source)) {
    const state = source.moves[move];

    if (state == null || state.disabled || state.cooldown != null) {
      // Cooling moves are a wait, so the unit is not stuck yet
      if (state?.cooldown != null) {
        return false;
      }
      continue;
    }
    for (const target of collectTargets(battle, source, move)) {
      if (source.checkCanCast(move, target) && isMoveUsable(battle, source, move, target)) {
        return false;
      }
    }
  }
  return true;
}

/** What swapping this unit for that one is worth, from the spot it is in */
function getSwitchWorth(battle: Battle, source: Unit, replacement: Unit): number {
  // 1. A swap is no refuge if the bench unit is nearly down itself
  if (getHealthShare(replacement) < REFUGE_SHARE) {
    return 0;
  }

  // 2. A unit that can take a foe out now, or has built itself up, stays
  if (hasReadyKnockout(battle, source) || hasBoost(source)) {
    return 0;
  }

  let worth = 0;

  // 3. Moves a foe has shown that hit the unit hard and the replacement lightly
  const threat = getThreat(source, source);

  if (threat >= SUPER_EFFECTIVE) {
    const shed =
      Math.log2(threat) - Math.log2(Math.max(LEAST_RESISTED, getThreat(source, replacement)));

    if (shed >= 1) {
      worth += MATCHUP_STEP * shed;
    }
  }

  // 4. A unit nearly down, with a healthy unit waiting
  const share = getHealthShare(source);
  const gap = getHealthShare(replacement) - share;

  if (share <= WEAK_SHARE && gap >= HEALTH_GAP) {
    worth += Math.round(HEALTH_WORTH * gap);
  }

  // 5. Conditions that keep hurting and that the replacement does not share
  for (const status of AFFLICTIONS) {
    if (source.status[status] != null && replacement.status[status] == null) {
      worth += AFFLICTION_WORTH;
    }
  }

  // 6. Lowered stages the swap resets
  const lowered = Math.min(STAGE_LIMIT, Math.max(0, -sumStages(source) + sumStages(replacement)));

  worth += STAGE_WORTH * lowered;

  // 7. A lock into a move that does nothing
  if (isLockedIntoNothing(battle, source)) {
    worth += LOCK_WORTH;
  }

  return Math.min(SWITCH_CAP, worth);
}

export default function setupSwitchAI(battle: Battle): void {
  // How long the fight has run, by its own ticks, and when each unit last swapped
  let clock = 0;

  const swappedAt = new Map<Unit, number>();

  battle.on(BattleEvents.Tick, EventPriority.Pre, (event) => {
    clock += event.duration;
  });

  battle.on(BattleEvents.UnitSwitch, EventPriority.Post, (event) => {
    if (event.source !== event.target) {
      swappedAt.set(event.source, clock);
      swappedAt.set(event.target, clock);
    }
  });

  function hasSwappedLately(unit: Unit): boolean {
    const at = swappedAt.get(unit);

    return at != null && clock - at < SWITCH_GRACE;
  }

  // Switch is cast for the pair, so it is out of the question for a unit
  // that swapped lately and for a replacement that did
  battle.on(BattleEvents.CheckUnitAIMoveUsable, AttackPriority.Post, (event) => {
    if (!event.usable || event.move !== Moves.Switch) {
      return;
    }
    if (hasSwappedLately(event.source)) {
      event.usable = false;
      return;
    }

    const replacement = checkTeamUnit(
      battle,
      event.source.team,
      MoveTargetPriorities.Strongest,
      event.source,
    );

    if (replacement == null || hasSwappedLately(replacement)) {
      event.usable = false;
    }
  });

  battle.on(BattleEvents.CheckUnitAIMoveScore, AttackPriority.Post, (event) => {
    if (event.move !== Moves.Switch) {
      return;
    }

    // Below Attack until something is wrong
    event.score -= SWITCH_IDLE_PENALTY;

    const replacement = checkTeamUnit(
      battle,
      event.source.team,
      MoveTargetPriorities.Strongest,
      event.source,
    );

    if (replacement != null) {
      event.score += getSwitchWorth(battle, event.source, replacement);
    }
  });
}
