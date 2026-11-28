import 'server-only';
import { asCaughtPokemon } from '../model/caught-record';
import type { DungeonRunRecord } from '../model/dungeon-record';
import { getMaxHealth } from '../model/health';
import { WORLD_GENERATION } from '../overworld/current';
import { readCaughtMany, updateCaughtIn } from './caught-io';
import type { Tx } from './db';
import { asString } from './read';

/**
 * What the kind hooks share about a run on the hook's own transaction:
 * whose run it is, and the full heal some kinds give the party. Imports
 * no dungeon module, so a kind module may import it beside the registry.
 */

/** The player a run belongs to; the hooks are handed the run, not its owner */
export async function readRunPlayer(transaction: Tx, runId: string): Promise<string> {
  const rows = await transaction`
    select player from dungeon_runs where generation = ${WORLD_GENERATION} and id = ${runId}
  `;

  return asString(rows.at(0)?.player);
}

/**
 * Heal the run's locked party in full: each catch back to its whole
 * health with nothing on it, fainted ones included
 */
export async function healRunParty(transaction: Tx, run: DungeonRunRecord): Promise<void> {
  const stored = await readCaughtMany(transaction, run.party);

  for (const id of run.party) {
    const caught = stored.get(id);

    if (caught == null) {
      continue;
    }

    const whole = getMaxHealth(asCaughtPokemon(caught));

    await updateCaughtIn(transaction, id, { health: whole, maxHealth: whole, statuses: 0 });
  }
}
