import type { DungeonLine } from '../../../components/overworld/dungeon/words';
import {
  PARTNERS,
  type TrailPartner,
  type TrailPartnerData,
} from '../../../data/overworld/dungeon-trail';

/**
 * A Companion Trail partner as a person: who they are on the trail
 * (`PARTNERS`) and the lines they say, by their keys in
 * `text/<locale>/dungeon.yaml`. They never wander or keep a shop: they
 * stand at their own gate, and the entrance window is their conversation
 */
export interface PartnerNpc extends TrailPartnerData {
  partner: TrailPartner;
  /** Their name */
  name: DungeonLine;
  /** What they say at the gate, offering the trail */
  greet: DungeonLine;
  /** What they say at the gate once their gift is given */
  again: DungeonLine;
  /** What they say as they heal the party */
  heal: DungeonLine;
}

/** One partner, defined in their own folder */
export default function createPartner(
  partner: TrailPartner,
  lines: Pick<PartnerNpc, 'name' | 'greet' | 'again' | 'heal'>,
): PartnerNpc {
  return { partner, ...PARTNERS[partner], ...lines };
}
