import 'server-only';
import { asOffset } from '../model/local-time';
import type { Sql, Tx } from './db';
import { asNumber, asNumberArray, asRecord, asRecordArray, asString } from './read';

/**
 * The bridge between the normalized tables and the record shape the
 * game logic reads.
 *
 * A catch is one row plus four child tables; everything above this
 * file wants `moves` as an array, `movePoints` as a map, `history` as
 * a list and `caughtAt` as an ISO string in the owner's zone.
 * Assembling that shape here, once, keeps `asCaughtPokemon` the single
 * normalizer on both sides of the wire
 */

/** What the record shape calls a null owner: a lot in escrow */
const ESCROW = '';

/**
 * An ISO local timestamp with its offset re-attached, which is the
 * string shape the record has always carried
 */
export function toStoredISO(local: unknown, offset: number): string {
  const stamp = local instanceof Date ? local : new Date(asString(local));
  const minutes = asOffset(offset);
  const absolute = Math.abs(minutes);
  const hours = String(Math.floor(absolute / 60)).padStart(2, '0');
  const rest = String(absolute % 60).padStart(2, '0');

  return `${stamp.toISOString().slice(0, -1)}${minutes < 0 ? '-' : '+'}${hours}:${rest}`;
}

/**
 * The two column halves of a stored local timestamp, from the ISO
 * string shape
 */
export function fromStoredISO(iso: string): { local: Date; offset: number } {
  const match = /([+-])(\d{2}):(\d{2})$/.exec(iso);
  const offset =
    match == null ? 0 : (match[1] === '-' ? -1 : 1) * (Number(match[2]) * 60 + Number(match[3]));
  const local = new Date(`${iso.replace(/([+-]\d{2}:\d{2}|Z)$/, '')}Z`);

  return { local, offset };
}

/**
 * One catch in the legacy record shape, or null when there is no such
 * row. `lock` takes `for update` on the row and its children, which
 * every read-then-write caller wants, and only means anything inside a
 * transaction: an unlocked read is handed the plain connection so it
 * does not pay a BEGIN and a COMMIT for nothing
 */
/**
 * The lists a catch keeps in child tables. A reader names the ones it
 * reads: a guard that asks who owns a pokemon and whether it is
 * fighting needs none of them
 */
export type CaughtPart = 'moves' | 'abilities' | 'items' | 'history';

/** Everything, which is what a reader that does not choose gets */
export const ALL_CAUGHT_PARTS: readonly CaughtPart[] = ['moves', 'abilities', 'items', 'history'];

/**
 * One catch, whole or in part.
 *
 * `parts` names the child lists to fetch, and **a part left out is
 * absent from the record rather than empty**: ask for what is read,
 * and nothing silently reads as a pokemon that knows no moves. All
 * four are one round trip together, so choosing matters most where
 * none of them is wanted at all
 */
export async function readCaughtIn(
  transaction: Sql | Tx,
  id: string,
  lock = true,
  parts: readonly CaughtPart[] = ALL_CAUGHT_PARTS,
): Promise<Record<string, unknown> | null> {
  const rows = lock
    ? await transaction`select * from caught where id = ${id} for update`
    : await transaction`select * from caught where id = ${id}`;
  const row = rows.at(0);

  if (row == null) {
    return null;
  }
  const wanted = new Set(parts);

  if (wanted.size === 0) {
    return assembleCaught(row, [], [], [], [], wanted);
  }

  const [moves, abilities, items, history] = await Promise.all([
    wanted.has('moves')
      ? transaction`select move, points from caught_moves where caught_id = ${id} order by slot`
      : [],
    wanted.has('abilities')
      ? transaction`select ability from caught_abilities where caught_id = ${id} order by slot`
      : [],
    wanted.has('items')
      ? transaction`select item from caught_items where caught_id = ${id} order by slot`
      : [],
    wanted.has('history')
      ? transaction`
          select owner, owner_name, acquired_at_local, acquired_at_offset, kind, paid, ball
          from caught_history where caught_id = ${id} order by seq
        `
      : [],
  ]);

  return assembleCaught(row, moves, abilities, items, history, wanted);
}

/**
 * Several catches at once, keyed by id, leaving out any that is not
 * there. Two round trips however many are asked for, where reading
 * them one at a time is two trips each: a party of six is the
 * difference between two trips and twelve, and forming one is a
 * button players press before every raid and duel.
 *
 * `parts` chooses the child lists, exactly as the single read does,
 * and a part left out is absent from each record rather than empty.
 *
 * `lock` takes `for update` on the rows, exactly as `readCaughtIn`
 * does, and only means anything inside a transaction
 */
export async function readCaughtMany(
  sql: Sql | Tx,
  ids: readonly string[],
  lock = false,
  parts: readonly CaughtPart[] = ALL_CAUGHT_PARTS,
): Promise<Map<string, Record<string, unknown>>> {
  const wanted = [...new Set(ids)];

  if (wanted.length === 0) {
    return new Map();
  }

  // A list of ids rather than an array parameter: the driver learns
  // array types as a connection opens, and a query sent on a fresh
  // pool before that lands has its array refused by Postgres.
  //
  // The parent is locked on its own, the way the single read locks
  // it: the children are never written without their row
  const rows = lock
    ? await sql`select * from caught where id in ${sql(wanted)} for update`
    : await sql`select * from caught where id in ${sql(wanted)}`;

  const asked = new Set(parts);
  const [moves, abilities, items, history] = await Promise.all([
    asked.has('moves')
      ? sql`select caught_id, move, points from caught_moves
            where caught_id in ${sql(wanted)} order by caught_id, slot`
      : [],
    asked.has('abilities')
      ? sql`select caught_id, ability from caught_abilities
            where caught_id in ${sql(wanted)} order by caught_id, slot`
      : [],
    asked.has('items')
      ? sql`select caught_id, item from caught_items
            where caught_id in ${sql(wanted)} order by caught_id, slot`
      : [],
    asked.has('history')
      ? sql`select caught_id, owner, owner_name, acquired_at_local, acquired_at_offset,
                   kind, paid, ball
            from caught_history where caught_id in ${sql(wanted)}
            order by caught_id, seq`
      : [],
  ]);

  const grouped = (
    children: readonly Record<string, unknown>[],
  ): Map<string, Record<string, unknown>[]> => {
    const held = new Map<string, Record<string, unknown>[]>();

    for (const entry of children) {
      const key = asString(entry.caught_id);

      held.set(key, [...(held.get(key) ?? []), entry]);
    }
    return held;
  };

  const byMove = grouped(moves);
  const byAbility = grouped(abilities);
  const byItem = grouped(items);
  const byHistory = grouped(history);
  const found = new Map<string, Record<string, unknown>>();

  for (const row of rows) {
    const id = asString(row.id);

    found.set(
      id,
      assembleCaught(
        row,
        byMove.get(id) ?? [],
        byAbility.get(id) ?? [],
        byItem.get(id) ?? [],
        byHistory.get(id) ?? [],
        asked,
      ),
    );
  }
  return found;
}

/**
 * The row and its children as the record shape. Split out so list
 * readers that batch their child queries can reuse the assembly
 */
export function assembleCaught(
  row: Record<string, unknown>,
  moves: readonly Record<string, unknown>[],
  abilities: readonly Record<string, unknown>[],
  items: readonly Record<string, unknown>[],
  history: readonly Record<string, unknown>[],
  parts: ReadonlySet<CaughtPart> = new Set(ALL_CAUGHT_PARTS),
): Record<string, unknown> {
  const movePoints: Record<string, number> = {};

  for (const entry of moves) {
    const points = asNumber(entry.points);

    if (points > 0) {
      movePoints[String(asNumber(entry.move))] = points;
    }
  }

  const moveIds: number[] = [];
  const abilityIds: number[] = [];
  const itemIds: number[] = [];
  const owners: Record<string, unknown>[] = [];

  if (parts.has('moves')) {
    for (const entry of moves) {
      moveIds.push(asNumber(entry.move));
    }
  }
  if (parts.has('abilities')) {
    for (const entry of abilities) {
      abilityIds.push(asNumber(entry.ability));
    }
  }
  if (parts.has('items')) {
    for (const entry of items) {
      itemIds.push(asNumber(entry.item));
    }
  }
  if (parts.has('history')) {
    for (const entry of history) {
      owners.push({
        owner: entry.owner == null ? asString(entry.owner_name) : asString(entry.owner),
        ...(entry.owner == null && entry.owner_name != null
          ? { name: asString(entry.owner_name) }
          : {}),
        acquiredAt: toStoredISO(entry.acquired_at_local, asNumber(entry.acquired_at_offset)),
        kind: entry.kind,
        paid: entry.paid == null ? null : asNumber(entry.paid),
        ball: entry.ball == null ? null : asNumber(entry.ball),
      });
    }
  }

  return {
    owner: row.owner == null ? ESCROW : asString(row.owner),
    type: row.type,
    species: row.species,
    nickname: row.nickname,
    level: row.level,
    individualValue: row.individual_value,
    traitValue: row.trait_value,
    ivs: row.ivs,
    gender: row.gender,
    nature: row.nature,
    shiny: row.shiny,
    shadow: row.shadow,
    egg: row.egg,
    favorite: row.favorite,
    guarded: row.guarded,
    traded: row.traded,
    canEvolve: row.can_evolve,
    featProgress: row.feat_progress,
    gigantamax: row.gigantamax,
    teraType: row.tera_type,
    learnFrom: row.learn_from,
    auctionable: row.auctionable,
    hidden: row.hidden,
    // What is folded into it, which is how a fusion comes apart
    // without looking for whoever points back
    fusedWith: row.fused_with,
    ...(parts.has('moves') ? { moves: moveIds, movePoints } : {}),
    ...(parts.has('abilities') ? { abilities: abilityIds } : {}),
    slots: row.slots,
    ...(parts.has('items') ? { items: itemIds } : {}),
    ...(parts.has('history') ? { history: owners } : {}),
    lockedAt: row.locked_at,
    // The run holding it, which `isCatchLocked` reads beside the stamp
    dungeonRun: row.dungeon_run,
    steps: row.steps,
    hatchSteps: row.hatch_steps,
    steppedAt: row.stepped_at,
    health: row.health,
    statuses: row.statuses,
    lair: row.lair,
    box: row.box,
    slot: row.box_slot,
    ball: row.ball,
    caughtAt: toStoredISO(row.caught_at_local, asNumber(row.caught_at_offset)),
    locale: row.locale,
    effortValues: {
      0: row.ev_hp,
      1: row.ev_atk,
      2: row.ev_def,
      3: row.ev_spa,
      4: row.ev_spd,
      5: row.ev_spe,
    },
    effortBonus: row.effort_bonus,
    walked: row.walked,
    friendship: row.friendship,
    origin: {
      timestamp: row.origin_timestamp,
      x: row.origin_x,
      y: row.origin_y,
      biome: row.origin_biome,
      ...(row.origin_place == null ? {} : { place: row.origin_place }),
    },
  };
}

/** Legacy field name to its scalar column, for the update mapper */
const SCALAR_COLUMNS: Record<string, string> = {
  owner: 'owner',
  type: 'type',
  species: 'species',
  nickname: 'nickname',
  level: 'level',
  individualValue: 'individual_value',
  traitValue: 'trait_value',
  ivs: 'ivs',
  gender: 'gender',
  nature: 'nature',
  shiny: 'shiny',
  shadow: 'shadow',
  egg: 'egg',
  favorite: 'favorite',
  guarded: 'guarded',
  traded: 'traded',
  canEvolve: 'can_evolve',
  featProgress: 'feat_progress',
  gigantamax: 'gigantamax',
  teraType: 'tera_type',
  learnFrom: 'learn_from',
  auctionable: 'auctionable',
  // Written by the splicers alone: the base names what is inside it,
  // and what is inside says it is out of play
  hidden: 'hidden',
  fusedWith: 'fused_with',
  slots: 'slots',
  lockedAt: 'locked_at',
  locked_at: 'locked_at',
  steps: 'steps',
  hatchSteps: 'hatch_steps',
  steppedAt: 'stepped_at',
  health: 'health',
  // Written only by what the maximum is derived from; `hurt` is
  // generated off it, so a plain heal passes `health` alone
  maxHealth: 'max_health',
  statuses: 'statuses',
  lair: 'lair',
  ball: 'ball',
  locale: 'locale',
  effortBonus: 'effort_bonus',
  walked: 'walked',
  friendship: 'friendship',
};

const EV_COLUMNS = ['ev_hp', 'ev_atk', 'ev_def', 'ev_spa', 'ev_spd', 'ev_spe'];

/**
 * Apply a bag of legacy-shaped fields to the row and its children.
 *
 * Arrays replace their child rows whole, the way the old code always
 * rewrote the whole array; `movePoints` rides on the move rows, so a
 * caller changing points without changing moves may pass it alone.
 * An `owner` of the empty string is the escrow sentinel and stores as
 * NULL. `caughtAt` and `history` accept the ISO string shape
 */
export async function updateCaughtIn(
  transaction: Tx,
  id: string,
  fields: Record<string, unknown>,
): Promise<void> {
  const scalars: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(fields)) {
    if (Object.hasOwn(SCALAR_COLUMNS, key)) {
      const column = SCALAR_COLUMNS[key];

      scalars[column] = column === 'owner' && value === ESCROW ? null : value;
    }
  }

  if ('effortValues' in fields) {
    const values = asRecord(fields.effortValues);

    for (const [at, column] of EV_COLUMNS.entries()) {
      scalars[column] = asNumber(values[String(at)]);
    }
  }
  if ('caughtAt' in fields) {
    const { local, offset } = fromStoredISO(asString(fields.caughtAt));

    scalars.caught_at_local = local;
    scalars.caught_at_offset = offset;
  }

  if (Object.keys(scalars).length > 0) {
    await transaction`
      update caught set ${transaction(scalars, ...Object.keys(scalars))}
      where id = ${id}
    `;
  }

  if ('moves' in fields) {
    const moves = asNumberArray(fields.moves);
    const points = asRecord(fields.movePoints);

    await transaction`delete from caught_moves where caught_id = ${id}`;
    if (moves.length > 0) {
      const rows: { caught_id: string; slot: number; move: number; points: number }[] = [];

      for (const [slot, move] of moves.entries()) {
        rows.push({ caught_id: id, slot, move, points: asNumber(points[String(move)]) });
      }

      await transaction`
        insert into caught_moves ${transaction(rows, 'caught_id', 'slot', 'move', 'points')}
      `;
    }
  } else if ('movePoints' in fields) {
    const points = asRecord(fields.movePoints);
    const spentMoves: number[] = [];
    const spentPoints: number[] = [];

    for (const [move, stored] of Object.entries(points)) {
      const value = asNumber(stored);

      if (value > 0) {
        spentMoves.push(Number(move));
        spentPoints.push(value);
      }
    }

    await transaction`
      update caught_moves set points = 0 where caught_id = ${id} and points <> 0
    `;

    // The counts land in one statement rather than one a move: a move
    // list is short, but this is written on every PP Up. Written as array
    // literals rather than array parameters, which a fresh pool can refuse
    if (spentMoves.length > 0) {
      await transaction`
        update caught_moves set points = spent.points
        from unnest(
          ${`{${spentMoves.join(',')}}`}::integer[],
          ${`{${spentPoints.join(',')}}`}::smallint[]
        ) as spent(move, points)
        where caught_moves.caught_id = ${id} and caught_moves.move = spent.move
      `;
    }
  }

  if ('abilities' in fields) {
    const abilities = asNumberArray(fields.abilities);

    await transaction`delete from caught_abilities where caught_id = ${id}`;
    if (abilities.length > 0) {
      const rows: { caught_id: string; slot: number; ability: number }[] = [];

      for (const [slot, ability] of abilities.entries()) {
        rows.push({ caught_id: id, slot, ability });
      }

      await transaction`
        insert into caught_abilities ${transaction(rows, 'caught_id', 'slot', 'ability')}
      `;
    }
  }

  if ('items' in fields) {
    const items = asNumberArray(fields.items);

    await transaction`delete from caught_items where caught_id = ${id}`;
    if (items.length > 0) {
      const rows: { caught_id: string; slot: number; item: number }[] = [];

      for (const [slot, item] of items.entries()) {
        rows.push({ caught_id: id, slot, item });
      }

      await transaction`
        insert into caught_items ${transaction(rows, 'caught_id', 'slot', 'item')}
      `;
    }
  }

  if ('history' in fields) {
    const history = asRecordArray(fields.history);

    // Append-only in the schema: only rows past the stored count may
    // be inserted, which is exactly what every caller does
    const counted = await transaction`
      select count(*)::int as seq from caught_history where caught_id = ${id}
    `;
    const from = asNumber(counted[0]?.seq);
    const rows: {
      caught_id: string;
      seq: number;
      owner: string | null;
      owner_name: string | null;
      acquired_at_local: ReturnType<typeof fromStoredISO>['local'];
      acquired_at_offset: ReturnType<typeof fromStoredISO>['offset'];
      kind: number;
      paid: number | null;
      ball: number | null;
    }[] = [];

    for (const [at, entry] of history.slice(from).entries()) {
      const { local, offset } = fromStoredISO(asString(entry.acquiredAt));
      const owner = asString(entry.owner);
      const named = 'name' in entry && entry.name != null;
      // A named entry is a story trainer; a uuid is a real player. The
      // two columns are exclusive
      let ownerName: string | null = null;

      if (named) {
        ownerName = asString(entry.name);
      } else if (!isUuid(owner)) {
        ownerName = owner;
      }

      rows.push({
        caught_id: id,
        seq: from + at,
        owner: named || !isUuid(owner) ? null : owner,
        owner_name: ownerName,
        acquired_at_local: local,
        acquired_at_offset: offset,
        kind: asNumber(entry.kind),
        paid: entry.paid == null ? null : asNumber(entry.paid),
        ball: entry.ball == null ? null : asNumber(entry.ball),
      });
    }

    if (rows.length > 0) {
      await transaction`
        insert into caught_history ${transaction(
          rows,
          'caught_id',
          'seq',
          'owner',
          'owner_name',
          'acquired_at_local',
          'acquired_at_offset',
          'kind',
          'paid',
          'ball',
        )}
      `;
    }
  }
}

/** Whether the string is an account id rather than a story name */
function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}
