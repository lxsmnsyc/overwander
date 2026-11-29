import 'server-only';
import type Awards from '../data/ids/awards';
import { asCaughtPokemon } from '../model/caught-record';
import type { DungeonRunRecord } from '../model/dungeon-record';
import { getMaxHealth } from '../model/health';
import { WORLD_GENERATION } from '../overworld/current';
import { readCaughtMany, updateCaughtIn } from './caught-io';
import type { Tx } from './db';
import { asNumber, asString } from './read';

/**
 * What the kind hooks share about a run on the hook's own transaction:
 * whose run it is, the full heal some kinds give the party, and the
 * awards they hang. Imports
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

/**
 * Grant an award, or count one more win on it once held, on the hook's
 * transaction. True only for the call that granted it, which is the
 * win worth a toast, as `recordAwardWin` answers for the single fights
 */
export async function grantAwardIn(
  transaction: Tx,
  uid: string,
  award: Awards,
  now: number,
): Promise<boolean> {
  const rows = await transaction`
    insert into awards (player, award, earned_at, wins)
    values (${uid}, ${award}, ${now}, 1)
    on conflict (player, award) do update set wins = awards.wins + 1
    returning wins
  `;

  return asNumber(rows.at(0)?.wins ?? 0) === 1;
}

/**
 * Note that the clear paid under `payKey` granted `award`, beside the
 * clear's own marker, so a clear asked again names it again for an
 * answer that was lost
 */
export async function noteClearAwardIn(
  transaction: Tx,
  uid: string,
  payKey: string,
  award: Awards,
  windowAt: number,
): Promise<void> {
  await transaction`
    insert into dungeon_paid (generation, player, pay_key, window_at)
    values (${WORLD_GENERATION}, ${uid}, ${`${payKey}:award:${award}`}, ${windowAt})
    on conflict do nothing
  `;
}

/** The award the clear paid under `payKey` granted, or undefined when it granted none */
export async function readClearAwardIn(
  transaction: Tx,
  uid: string,
  payKey: string,
): Promise<Awards | undefined> {
  const prefix = `${payKey}:award:`;
  const rows = await transaction`
    select pay_key from dungeon_paid
    where generation = ${WORLD_GENERATION} and player = ${uid}
      and starts_with(pay_key, ${prefix})
    limit 1
  `;
  if (rows.length === 0) {
    return undefined;
  }
  // oxlint-disable-next-line typescript/no-unnecessary-type-assertion
  return Number(asString(rows[0].pay_key).slice(prefix.length)) as Awards;
}
