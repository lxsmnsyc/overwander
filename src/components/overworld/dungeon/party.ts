import { getCaughtBatched } from '../../../auth/caught';
import { Genders } from '../../../data/ids/species';
import ensureLearnSets from '../../../data/learnset-data';
import { readClearableBlocks } from '../../../overworld/dungeon/doors/index';
import type { FloorDoorKind } from '../../../overworld/dungeon/floor';
import { getSightRadius } from '../../../overworld/dungeon/puzzles/dark';
import { getCatchName, isShiny } from '../../../model/caught-record';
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
          : {
              species: caught.species,
              female: caught.gender === Genders.Female,
              shiny: isShiny(caught),
              name: getCatchName(caught),
              level: caught.level,
              share: readHealthShare(caught.health, getMaxHealth(caught)),
            },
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

/**
 * How far the locked party sees on a dark floor: 5 with a light among
 * them (Illuminate, a Flash learner or the Explorer Kit held), else 2.
 * Read from the same batched box read as the party's health
 */
export async function readPartySight(ids: readonly string[]): Promise<number> {
  const pending = [];

  // Asked for together, since the batch only merges reads started in the same tick
  for (const id of ids) {
    pending.push(getCaughtBatched(id));
  }

  const [found] = await Promise.all([Promise.all(pending), ensureLearnSets()]);
  const members = [];

  for (const caught of found) {
    if (caught != null) {
      members.push({ species: caught.species, abilities: caught.abilities, items: caught.items });
    }
  }
  return getSightRadius(members);
}

/**
 * The field-move blocks the locked party can clear: a kind is open when
 * any member can learn its move, known now or not. Read from the same
 * batched box read as the party's sight, and only once the learn sets
 * have arrived
 */
export async function readPartyBlocks(ids: readonly string[]): Promise<ReadonlySet<FloorDoorKind>> {
  const pending = [];

  // Asked for together, since the batch only merges reads started in the same tick
  for (const id of ids) {
    pending.push(getCaughtBatched(id));
  }

  const [found] = await Promise.all([Promise.all(pending), ensureLearnSets()]);
  const species = [];

  for (const caught of found) {
    if (caught != null) {
      species.push(caught.species);
    }
  }
  return readClearableBlocks(species);
}
