import 'server-only';
import { LANDING_FLOOR } from '../data/overworld/dungeon-elite-four';
import { getRoadClearKey } from '../data/overworld/dungeon-victory-road';
import type { DungeonGate, DungeonRunRecord } from '../model/dungeon-record';
import { WORLD_GENERATION } from '../overworld/current';
import type { Sql, Tx } from './db';

/**
 * Victory Road on the server: the record that a player has walked a
 * region's road, and where their climbs of that region's tower start.
 * Registered through `dungeon-elite-four.ts`, since the road is that
 * tower's first floors. The record is a `dungeon_clears` row under the
 * road's own key, written once and never swept, so it does not lapse
 * with the window. No title counts in its place.
 */

/**
 * Record the road when a run climbs from floor 3 onto the landing, on
 * the climb's transaction. Every other climb, and a second record,
 * writes nothing
 */
export async function recordVictoryRoad(run: DungeonRunRecord, transaction: Tx): Promise<void> {
  if (run.floor !== LANDING_FLOOR) {
    return;
  }

  // The run row names its player, so the hook needs no other read
  await transaction`
    insert into dungeon_clears (generation, player, key, first_at)
    select generation, player, ${getRoadClearKey(run.ref.key)}, ${run.updatedAt}
    from dungeon_runs
    where generation = ${WORLD_GENERATION} and id = ${run.id}
    on conflict do nothing
  `;
}

/** Whether the player has walked the road of the tower at this key */
export async function hasWalkedVictoryRoad(
  connection: Sql | Tx,
  uid: string,
  key: string,
): Promise<boolean> {
  const rows = await connection`
    select 1 from dungeon_clears
    where generation = ${WORLD_GENERATION} and player = ${uid} and key = ${getRoadClearKey(key)}
  `;

  return rows.length > 0;
}

/**
 * Where a climb of the tower starts: floor 1 until the player has
 * walked this region's road, the landing after. A loss above the
 * landing therefore restarts there. A player may still ask the open
 * for floor 1 (`from: 'start'`)
 */
export async function readTowerStartFloor(
  connection: Sql | Tx,
  uid: string,
  ref: DungeonGate,
): Promise<number> {
  return (await hasWalkedVictoryRoad(connection, uid, ref.key)) ? LANDING_FLOOR : 0;
}
