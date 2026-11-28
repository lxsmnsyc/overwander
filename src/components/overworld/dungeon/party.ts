import { getCaughtBatched } from '../../../auth/caught';
import { getMaxHealth } from '../../../model/health';
import { type PartyMember, readHealthShare } from './hud-text';

/**
 * The locked party as the HUD draws it, read from the box in one
 * batched request. A catch that no longer reads is left out
 */
export default async function readLockedParty(ids: readonly string[]): Promise<PartyMember[]> {
  const pending: Promise<PartyMember | null>[] = [];

  // Asked for together, since the batch only merges reads started in the same tick
  for (const id of ids) {
    pending.push(
      getCaughtBatched(id).then((caught) =>
        caught == null
          ? null
          : { level: caught.level, share: readHealthShare(caught.health, getMaxHealth(caught)) },
      ),
    );
  }

  const party: PartyMember[] = [];

  for (const member of await Promise.all(pending)) {
    if (member != null) {
      party.push(member);
    }
  }
  return party;
}
