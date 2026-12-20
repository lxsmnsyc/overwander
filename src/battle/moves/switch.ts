import { EventPriority } from '../../core/event-emitter';
import type Battle from '../battle';
import { BattleEvents } from '../events';
import { Moves } from '../../data/ids/moves';

/**
 * Switch: the walk off the field every pokemon can take.
 *
 * A trainer in a real-time fight cannot wait for a turn to bring in a
 * teammate, so the way out is a move, like Attack is the way to swing.
 * Every unit is fielded knowing it, it takes no move slot and nobody
 * learns it. The swap itself is the one the self switch moves share
 * (`SELF_SWITCH_MOVES` in `switch-out.ts`): the teammate is the
 * strongest one on the bench, nothing happens with nobody to bring in,
 * and either end being trapped refuses it.
 *
 * It has priority +4, so its wind-up is 40 frames instead of 104 and a
 * pokemon can still get out before a hit it sees coming. It has no
 * cooldown (see `cooldown.ts`): what keeps it rare is the AI, which
 * scores it below Attack except in a bad spot (`ai/switch.ts`).
 */
export default function setupSwitch(battle: Battle): void {
  // Every unit is fielded with it, on joining a team, so a unit that
  // never had a species has it too
  battle.on(BattleEvents.TeamAddUnit, EventPriority.Post, (event) => {
    event.unit.addMove(Moves.Switch);
  });
}
