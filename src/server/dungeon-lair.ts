import 'server-only';
import AleaRNG from '../core/alea';
import {
  LAIR_LEGEND_LABEL,
  LAIR_SHINY_BOOST,
  countLairFloors,
  getHordeLevels,
  rollLairDrops,
} from '../data/overworld/dungeon-lair';
import { getSpeciesData } from '../data/species';
import type { CatchSnapshot } from '../model/catch-snapshot';
import {
  type DungeonClearPrize,
  DungeonKind,
  type DungeonRunRecord,
} from '../model/dungeon-record';
import { type EncounterRecord, asEncounterRecord } from '../model/encounter-record';
import type { Spawn } from '../overworld/chunk-snapshot';
import { WORLD_GENERATION } from '../overworld/current';
import type { DungeonFoe, FoeFace } from '../overworld/dungeon/fights';
import {
  createLairBossSnapshot,
  findKeyBiome,
  findKeyLair,
  rollKeyLegend,
  rollLairHorde,
} from '../overworld/dungeon/lair';
import { EncounterType } from '../overworld/encounter';
import { LEGENDARY_RAID_REWARD_LEVEL, RAID_BOSS_LEVEL } from '../overworld/raid';
import stageEncounter from '../overworld/encounter/stage';
import { encounterKey } from '../overworld/safari';
import { type Tx, getSql, tx } from './db';
import { readEncounter, readRetiredKeys, writeEncounter } from './encounter-io';
import { readRunPlayer } from './dungeon-party';
import {
  type DungeonClearContext,
  type DungeonFoeWin,
  type DungeonLevels,
  registerDungeonKind,
  registerDungeonLock,
} from './dungeon-registry';
import { recordSeenSpecies } from './pokedex';
import { ITEM_STACKS } from '../model/stacks';
import { grantStacksIn } from './stacks';

/**
 * The legendary lairs on the server: who each foe fields, what the
 * hordes of a floor leave, the legendary at the end and the catch it
 * leaves. `registerLair` is called once by `dungeon-kinds.ts`.
 *
 * Gold is the fights' own (`DUNGEON_PURSES`): each horde in the rooms
 * 10k to 25k, the one on the stairs 25k to 60k and the legendary 80k,
 * once per lair and window. Each floor's hordes leave their items
 * once, whichever of them is beaten first. The legendary's catch
 * is staged by the clear that ends the run, once per lair and window,
 * and is its own prize: a raid on the lair beside the gate is a lobby
 * of its own, and neither counts toward the other.
 */

/** Who a horde fields: up to six of the lair's biome, more each floor. The legendary is staged by the kind */
function listLairRoster(run: DungeonRunRecord, foe: DungeonFoe): Spawn[] {
  const biome = findKeyBiome(run.ref.key, run.ref.windowAt);

  if (foe.tier === 'boss' || biome == null) {
    return [];
  }
  return rollLairHorde(biome, run.seedKey, foe, run.floor);
}

/** The legendary at the end, built at the ceiling and marked a Guardian; every other foe is a roster's */
function stageLairFoe(run: DungeonRunRecord, foe: DungeonFoe): CatchSnapshot[][] | null {
  if (foe.label !== LAIR_LEGEND_LABEL) {
    return null;
  }

  const roll = rollKeyLegend(run.ref.key, run.ref.windowAt);

  return roll == null ? [] : [[createLairBossSnapshot(roll.species, roll.traitValue)]];
}

/** The band a horde fights in on this floor of this run's lair */
function readLairLevels(run: DungeonRunRecord, foe: DungeonFoe): DungeonLevels {
  if (foe.tier === 'boss') {
    return { levels: [RAID_BOSS_LEVEL, RAID_BOSS_LEVEL] };
  }
  return { levels: getHordeLevels(run.floor, countLairFloors(run.seedKey)) };
}

/**
 * Who a lair foe is on the battle row: the legendary by name, or the
 * horde by the species that leads it. Wild pokemon have no sheet of
 * their own on the row
 */
function describeLairFoe(run: DungeonRunRecord, foe: DungeonFoe): FoeFace | null {
  if (foe.tier === 'boss') {
    const roll = rollKeyLegend(run.ref.key, run.ref.windowAt);

    return roll == null ? null : { name: getSpeciesData(roll.species).name, sprite: '' };
  }

  const biome = findKeyBiome(run.ref.key, run.ref.windowAt);
  const lead = biome == null ? undefined : rollLairHorde(biome, run.seedKey, foe, run.floor)[0];

  return lead == null ? null : { name: getSpeciesData(lead[0]).name, sprite: '' };
}

/**
 * What a won horde leaves: the floor's drops, once per floor and
 * window, whichever horde of the floor is beaten first. The marker and
 * the grant ride the settle's transaction, so a settle sent again pays
 * nothing twice and a settle that fails pays nothing at all
 */
async function leaveHordeItems(
  run: DungeonRunRecord,
  foe: DungeonFoe,
  transaction: Tx,
): Promise<DungeonFoeWin> {
  if (foe.tier === 'boss') {
    return {};
  }

  const uid = await readRunPlayer(transaction, run.id);
  const payKey = `${run.ref.key}:${run.ref.windowAt}:drops:${run.floor}`;
  const claimed = await transaction`
    insert into dungeon_paid (generation, player, pay_key, window_at)
    values (${WORLD_GENERATION}, ${uid}, ${payKey}, ${run.ref.windowAt})
    on conflict do nothing
    returning 1
  `;

  if (claimed.length === 0) {
    return {};
  }

  const items = rollLairDrops(payKey, run.floor, uid);
  const granted: [number, number][] = [];

  for (const stack of items) {
    granted.push([stack.item, stack.amount]);
  }
  await grantStacksIn(transaction, ITEM_STACKS, uid, granted);
  return items.length === 0 ? {} : { items };
}

/**
 * Count the legendary a clear left as met: the dex counts what the
 * player has laid eyes on. Idempotent on stored state: the marker and
 * the dex write ride one transaction, so a clear asked again, a retry
 * or a crash between the clear's commit and this call records the
 * species once. Reads the catch off the stored encounter, so it runs
 * for a clear asked again even when the catch was taken or let go
 */
async function noteLairMet(run: DungeonRunRecord): Promise<void> {
  const rows = await getSql()`
    select player from dungeon_runs where generation = ${WORLD_GENERATION} and id = ${run.id}
  `;
  const uid = String(rows.at(0)?.player ?? '');
  const spawnId = getCatchSpawnId(run);
  const stored = uid === '' ? null : await readEncounter(spawnId, uid);

  if (stored == null) {
    return;
  }

  const encounter = asEncounterRecord(stored);

  await tx(async (transaction) => {
    const marked = await transaction`
      insert into dungeon_paid (generation, player, pay_key, window_at)
      values (${WORLD_GENERATION}, ${uid}, ${`${spawnId}:seen`}, ${run.ref.windowAt})
      on conflict do nothing
      returning 1
    `;

    if (marked.length > 0) {
      await recordSeenSpecies(uid, encounter.species, encounter.shiny, transaction);
    }
  });
}

/** The spawn id of the legendary a lair leaves to catch, one per lair, window and player */
function getCatchSpawnId(run: DungeonRunRecord): string {
  return `${run.ref.key}:${run.ref.windowAt}:catch`;
}

/**
 * The legendary a cleared lair leaves to catch: three perfect stats,
 * sixteen times the shiny odds and a legendary raid's level, owed to
 * the player until they catch it or let it go, like a raid's prize.
 * Staged once per lair and window under a marker on the clear's own
 * transaction; a clear asked again names the same one while it stands,
 * and nothing once it has been caught or has run
 */
async function stageLairCatch(
  run: DungeonRunRecord,
  transaction: Tx,
  context: DungeonClearContext,
): Promise<EncounterRecord | undefined> {
  const found = findKeyLair(run.ref.key, run.ref.windowAt);
  const roll = found?.snapshot.getLairLegend(found.cell) ?? null;

  if (found == null || roll == null) {
    return undefined;
  }

  const { uid } = context;
  const spawnId = getCatchSpawnId(run);
  const marked = await transaction`
    insert into dungeon_paid (generation, player, pay_key, window_at)
    values (${WORLD_GENERATION}, ${uid}, ${spawnId}, ${run.ref.windowAt})
    on conflict do nothing
    returning 1
  `;

  // The clear that asked before: its catch, while it stands
  if (marked.length === 0) {
    const stored = await readEncounter(spawnId, uid, transaction);

    if (stored == null) {
      return undefined;
    }

    const standing = asEncounterRecord(stored);
    const gone = new Set(await readRetiredKeys(uid, transaction));

    return gone.has(encounterKey(standing)) ? undefined : standing;
  }

  // The two rolls are the player's own, as a raid's prize is
  const rng = new AleaRNG(`${spawnId}:${roll.traitValue}:reward:${uid}`);
  const spawn: Spawn = [roll.species, rng.int32(), rng.int32()];
  const record = stageEncounter(uid, found.snapshot, spawnId, spawn, context.buddy, {
    type: EncounterType.LegendaryRaid,
    lair: roll.lair,
    cell: found.cell,
    level: LEGENDARY_RAID_REWARD_LEVEL,
    shinyBoost: LAIR_SHINY_BOOST,
    perfect: true,
  });

  await writeEncounter(transaction, record);
  return record;
}

/**
 * A cleared lair leaves the legendary to catch. It pays no gold of its
 * own: the legendary's purse is its fight's
 */
async function payLairClear(
  run: DungeonRunRecord,
  transaction: Tx,
  context: DungeonClearContext,
): Promise<DungeonClearPrize | undefined> {
  const encounter = await stageLairCatch(run, transaction, context);

  return encounter == null ? undefined : { gold: 0, encounter };
}

/** Register the lair's rosters, its legendary and its hooks. Called once, by `dungeon-kinds.ts` */
export default function registerLair(): void {
  registerDungeonKind(DungeonKind.Lair, {
    roster: listLairRoster,
    staged: stageLairFoe,
    levels: readLairLevels,
    describeFoe: describeLairFoe,
    onFoeWon: leaveHordeItems,
    onCleared: payLairClear,
    afterCleared: noteLairMet,
  });
  // The plan places no gate beside a lair that cannot host a legendary, so this only guards a key that names none
  registerDungeonLock(DungeonKind.Lair, (_account, key) => rollKeyLegend(key, 0) != null);
}
