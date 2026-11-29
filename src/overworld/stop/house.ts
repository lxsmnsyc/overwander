import {
  type ArcadePanel,
  PIKE_CURTAIN_STATUSES,
  PikeCurtain,
  arcadeCurtain,
} from '../../data/overworld/experts';
import { packStatuses } from '../../data/ids/status';
import type { CatchSnapshot } from '../../model/catch-snapshot';
import { getMaxHealth } from '../../model/health';

/**
 * The house's own party, as its rule leaves it.
 *
 * Two houses reach this side of the field: the Pyramid bars held
 * items, and the Arcade's panel lands on everybody, so whatever it did
 * to the challenger it does here too
 */
export default function applyHouseRule(
  party: CatchSnapshot[],
  options: { stripped: boolean; panel: ArcadePanel | undefined },
): CatchSnapshot[] {
  const room = arcadeCurtain(options.panel);
  const status =
    room == null || room === PikeCurtain.Healed ? undefined : PIKE_CURTAIN_STATUSES[room];
  const housed: CatchSnapshot[] = [];

  for (const one of party) {
    let kept: CatchSnapshot = options.stripped ? { ...one, items: [] } : one;

    // The kind panel mends everybody, and the others leave their status
    if (room === PikeCurtain.Healed) {
      kept = { ...kept, health: getMaxHealth(kept), statuses: 0 };
    } else if (status != null) {
      kept = { ...kept, statuses: kept.statuses | packStatuses([status]) };
    }
    housed.push(kept);
  }
  return housed;
}
