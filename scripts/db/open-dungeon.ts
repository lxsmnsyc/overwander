/**
 * Dev opener: put the seeded player inside a dungeon run, at any kind and floor.
 *
 *   pnpm dungeon:open <kind> [floor] [window]
 *
 * Kinds: hideout, lair, league, frontier, stair, trail, summit. Floor counts from 0
 * (the league's own hall is floor 3, the Summit's last floor is 4). `window` is the
 * number the floor's seed reads after the entrance's key, so another number draws
 * another floor, a dark one for instance.
 *
 * It writes one active run row for the seeded account (alice@example.com) and a party
 * of caught pokemon for it, over the owner connection, then prints the run's entrance.
 * With `pnpm dev` open and signed in, `await __dungeon.resume(ref)` in the browser
 * console walks into it through the real server read. It refuses any database whose name does not end in _dev, as `pnpm seed`
 * does, and reads the settings of `.env.development` (plus the world generation from `.env`).
 */
import { readFileSync } from 'node:fs';
import postgres from 'postgres';

const DB_URL =
  process.env.DATABASE_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54324/overwander_dev';
const name = new URL(DB_URL).pathname.slice(1);

if (!name.endsWith('_dev')) {
  console.error(
    `Refusing to open a run in "${name}": pnpm dungeon:open only writes a database whose name ends in _dev.`,
  );
  process.exit(1);
}

// The ids of `DungeonKind` (src/model/dungeon-record.ts); the key spells out the generation and the surface layer
const KINDS: Partial<Record<string, { kind: number; partner: boolean }>> = {
  hideout: { kind: 1, partner: false },
  lair: { kind: 2, partner: false },
  league: { kind: 3, partner: false },
  frontier: { kind: 5, partner: false },
  stair: { kind: 6, partner: false },
  trail: { kind: 7, partner: true },
  summit: { kind: 8, partner: false },
};
// The world's generation is part of every key, and the dev server reads it from the root .env
// (which this script never writes). Only that one value is read, so no other setting of
// production's reaches the script
function readGeneration(): number {
  const fromEnv = process.env.VITE_WORLD_GENERATION;

  if (fromEnv != null) {
    return fromEnv === '2' ? 2 : 1;
  }
  try {
    const line = /^VITE_WORLD_GENERATION=(\d+)\s*$/m.exec(readFileSync('.env', 'utf8'));

    return line?.[1] === '2' ? 2 : 1;
  } catch {
    return 1;
  }
}

const GENERATION = readGeneration();
const SURFACE = 0;
/** The window the Endless Stair keeps its runs in */
const STAIR_WINDOW = 0;
/** The first window of a recent day, so a floor drawn here stays the same until the number is changed */
const DEFAULT_WINDOW = Math.floor(Date.UTC(2026, 11, 3) / 10_800_000) * 10_800_000;
/** Tackle, Scratch, Ember, Thunderbolt */
const MOVES = [1, 25, 26, 91];
/** Pikachu, Charizard, Blastoise, Venusaur, Gengar, Dragonite; the last one is fainted */
const PARTY = [25, 6, 9, 3, 94, 149];

const [kindName = '', floorText = '0', windowText = ''] = process.argv.slice(2);
const entry = KINDS[kindName];
const floor = Number(floorText);

if (entry == null || !Number.isInteger(floor) || floor < 0) {
  console.error(`Usage: pnpm dungeon:open <${Object.keys(KINDS).join('|')}> [floor] [window]`);
  process.exit(1);
}

const sql = postgres(DB_URL, { prepare: false, onnotice: () => undefined });

const user = (await sql`select id from users where email = 'alice@example.com'`).at(0);

if (user == null) {
  console.error('Run pnpm seed first: the seeded account alice@example.com is missing.');
  await sql.end();
  process.exit(1);
}

const uid = String(user.id);
let windowAt = windowText === '' ? DEFAULT_WINDOW : Number(windowText);

// The Endless Stair keeps all its runs in the one window
if (entry.kind === 6) {
  windowAt = STAIR_WINDOW;
}
// A lair's hordes and its legendary are read off the lair that stands beside its gate, so a lair
// is opened at a real gate of the world: chunk 0,-1 cell 170 is one in the world the root
// `.env` seeds (found with `findLairGates` in test/overworld/dungeon/lair/gates.ts; another
// seed or generation needs another gate). A made-up key has no lair, and a fight there is refused
const LAIR_GATE = { chunk: '0,-1', cell: 170 };
const placed = entry.kind === 2 ? LAIR_GATE : { chunk: '0,0', cell: 10 + entry.kind };
const cell = placed.cell;
const key = `${GENERATION}:${entry.kind}:${SURFACE}:${placed.chunk}:${cell}`;
const now = Date.now();

// Earlier runs of this player end first, and their party is freed, so a rerun always opens
await sql`update dungeon_runs set status = 'left', updated_at = ${now} where player = ${uid} and status = 'active'`;
await sql`update caught set dungeon_run = null, locked_at = 0 where owner = ${uid}`;

const party: string[] = [];

for (const [at, species] of PARTY.entries()) {
  const id = `dev-party-${at}`;

  party.push(id);
  await sql`
    insert into caught (
      id, owner, type, species, level, individual_value, trait_value, ivs, gender, nature, slots,
      health, ball, caught_at_local, caught_at_offset, friendship, origin_timestamp, origin_x,
      origin_y, origin_biome
    ) values (
      ${id}, ${uid}, 0, ${species}, 50, 1, 2, 0, ${at % 2}, 0, 0, ${at === PARTY.length - 1 ? 0 : 150}, 15,
      '2026-08-20T12:00:00', 480, 70, 0, 0, 0, 0
    )
    on conflict (id) do update set owner = ${uid}, level = 50, health = ${at === PARTY.length - 1 ? 0 : 150}, dungeon_run = null, locked_at = 0
  `;

  // Four attacks each, so a fight can be started and played
  await sql`delete from caught_moves where caught_id = ${id}`;
  for (const [slot, move] of MOVES.entries()) {
    await sql`insert into caught_moves (caught_id, slot, move, points) values (${id}, ${slot}, ${move}, 0)`;
  }
}

const id = `dev-run-${kindName}-${now}`;
const partner = entry.partner ? 0 : null;

await sql`
  insert into dungeon_runs
    (id, player, key, kind, cell, window_at, floor, status, party, partner, beaten, started_at,
     updated_at, generation)
  values
    (${id}, ${uid}, ${key}, ${entry.kind}, ${cell}, ${windowAt}, ${floor}, 'active',
     ${sql.json(party)}, ${partner}, ${sql.json([])}, ${now}, ${now}, ${GENERATION})
`;
await sql`update caught set dungeon_run = ${id} where id in ${sql(party)}`;

const ref = { kind: entry.kind, key, cell, windowAt };

console.log(`Run ${id}: ${kindName} floor ${floor}, window ${windowAt}.`);
console.log(`Entrance: ${JSON.stringify(ref)}`);
console.log(`In the browser console: await __dungeon.resume(${JSON.stringify(ref)})`);
await sql.end();
