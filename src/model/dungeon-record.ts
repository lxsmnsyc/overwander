// Rows arrive untyped; the reads below restore const-enum fields via
// assertions that tsc requires but tsgolint (resolving const enums to
// number) considers unnecessary
// oxlint-disable typescript/no-unnecessary-type-assertion
import type { ItemStack } from '../data/overworld/item-pool';
import type { Generation } from '../overworld/world';
import { asNumber, asRecord, asString, asStringArray } from './normalize';

/**
 * What a dungeon is, how a stored run is read back, and the rules
 * both sides read off a run: whether it may be opened again, whether
 * it has gone idle. The privileged server decides every one of them
 * against its own clock; the browser reads the same rules to say what
 * a gate will answer before it is asked.
 */

/** Which kind of dungeon an entrance opens. Append-only */
export const enum DungeonKind {
  Hideout = 1,
  Lair = 2,
  /** The League tower, Victory Road included as its first floors */
  EliteFour = 3,
  /** Reserved, unused: Victory Road is floors 1 to 3 of `EliteFour` */
  VictoryRoad = 4,
  Frontier = 5,
  EndlessStair = 6,
  CompanionTrail = 7,
  /** The legends' dungeon */
  Summit = 8,
}

/** Every kind, for the schema that checks one and the tests that walk them */
export const DUNGEON_KINDS: readonly DungeonKind[] = [
  DungeonKind.Hideout,
  DungeonKind.Lair,
  DungeonKind.EliteFour,
  DungeonKind.VictoryRoad,
  DungeonKind.Frontier,
  DungeonKind.EndlessStair,
  DungeonKind.CompanionTrail,
  DungeonKind.Summit,
];

/** Which dungeon a player stands at. `key` is stable for one entrance */
export interface DungeonRef {
  kind: DungeonKind;
  /** `${generation}:${kind}:${chunkX},${chunkY}:${cell}`, from `getDungeonKey` */
  key: string;
  /** The entrance's cell in its chunk */
  cell: number;
  /** The window the run belongs to, from `getDungeonWindow`; 0 for the Endless Stair */
  windowAt: number;
}

/**
 * The entrance as a caller names it to the server: a ref without its
 * window, which the server reads off its own clock
 */
export type DungeonGate = Pick<DungeonRef, 'kind' | 'key' | 'cell'>;

export type RunStatus = 'active' | 'failed' | 'cleared' | 'left';

export interface DungeonRunRecord {
  id: string;
  ref: DungeonRef;
  /** 0 is the first floor */
  floor: number;
  status: RunStatus;
  /** Caught ids locked at the entrance, 1 to 6 */
  party: string[];
  /** Companion Trail only: the partner's id */
  partner: number | null;
  /** `${ref.key}:${ref.windowAt}`, the floor generator's input */
  seedKey: string;
  startedAt: number;
  /** The last write to the run, which the idle rule reads */
  updatedAt: number;
  /** The foe ids beaten on the current floor, emptied by each climb */
  beaten: string[];
}

/** What a stash pays, rolled by the kind that placed it */
export interface DungeonStashPrize {
  stash: string;
  items: ItemStack[];
}

/** What a fight start answers. Filled in by dungeon-fights */
export interface DungeonFightStart {
  battle: string;
}

/** What a won fight pays beyond gold. Filled in by dungeon-fights */
export interface DungeonPrize {
  items: ItemStack[];
}

export interface DungeonFightResult {
  won: boolean;
  gold: number;
  run: DungeonRunRecord;
  prize?: DungeonPrize;
}

/**
 * How long a dungeon's window lasts: a raid's three hours. The window
 * is counted on the server's UTC clock, so it never needs the
 * caller's zone and two players at one gate share it
 */
export const DUNGEON_WINDOW = 3 * 60 * 60 * 1000;

/**
 * How long a run may sit with nothing written to it before the sweep
 * ends it and frees the party. A floor's walk and its fights take
 * minutes; an hour without one is a player who walked away
 */
export const RUN_IDLE_LIMIT = 60 * 60 * 1000;

/** The most pokemon a run locks */
export const RUN_PARTY_LIMIT = 6;

/** The stable key of one entrance */
export function getDungeonKey(
  generation: Generation,
  kind: DungeonKind,
  chunkX: number,
  chunkY: number,
  cell: number,
): string {
  return `${generation}:${kind}:${chunkX},${chunkY}:${cell}`;
}

/** The parts of a dungeon key, or null for a string that is not one */
export function readDungeonKey(key: string): {
  generation: Generation;
  kind: DungeonKind;
  chunkX: number;
  chunkY: number;
  cell: number;
} | null {
  const match = /^(\d+):(\d+):(-?\d+),(-?\d+):(\d+)$/.exec(key);

  if (match == null) {
    return null;
  }

  // Each part read back must write the same key again, so a padded
  // number or a stray sign cannot name one entrance two ways
  const parts = {
    generation: Number(match[1]) as Generation,
    kind: Number(match[2]) as DungeonKind,
    chunkX: Number(match[3]),
    chunkY: Number(match[4]),
    cell: Number(match[5]),
  };
  const again = getDungeonKey(parts.generation, parts.kind, parts.chunkX, parts.chunkY, parts.cell);

  return again === key ? parts : null;
}

/**
 * The window every dungeon shares at this moment, the Endless Stair
 * excepted (see `getDungeonWindow`). The sweep reads it to tell a
 * turned window from this one
 */
export function getSharedWindow(now: number): number {
  return Math.floor(now / DUNGEON_WINDOW) * DUNGEON_WINDOW;
}

/**
 * The window a run of this kind opened now belongs to: the shared
 * window, except the Endless Stair, which has none. Its runs are
 * always in window 0, so only the idle rule ever ends a climb
 */
export function getDungeonWindow(kind: DungeonKind, now: number): number {
  return kind === DungeonKind.EndlessStair ? 0 : getSharedWindow(now);
}

/** The floor generator's input for a run of this entrance and window */
export function getSeedKey(ref: DungeonRef): string {
  return `${ref.key}:${ref.windowAt}`;
}

function asRunStatus(value: unknown): RunStatus {
  if (value === 'failed' || value === 'cleared' || value === 'left') {
    return value;
  }
  return 'active';
}

/** A stored run, read defensively, in the record shape */
export function asDungeonRunRecord(data: unknown): DungeonRunRecord {
  const record = asRecord(data);
  const ref = asRecord(record.ref);
  const partner: unknown = record.partner;
  const normalized: DungeonRef = {
    kind: asNumber(ref.kind) as DungeonKind,
    key: asString(ref.key),
    cell: asNumber(ref.cell),
    windowAt: asNumber(ref.windowAt),
  };

  return {
    id: asString(record.id),
    ref: normalized,
    floor: asNumber(record.floor),
    status: asRunStatus(record.status),
    party: asStringArray(record.party),
    partner: typeof partner === 'number' ? partner : null,
    seedKey: getSeedKey(normalized),
    startedAt: asNumber(record.startedAt),
    updatedAt: asNumber(record.updatedAt),
    beaten: asStringArray(record.beaten),
  };
}

/** Whether a run has had nothing written to it for longer than the idle limit */
export function isRunIdle(run: DungeonRunRecord, now: number): boolean {
  return run.status === 'active' && now - run.updatedAt > RUN_IDLE_LIMIT;
}

/**
 * Whether a run belongs to a window that has turned. The Endless
 * Stair's runs never do
 */
export function isRunPastWindow(run: DungeonRunRecord, now: number): boolean {
  return (
    run.ref.kind !== DungeonKind.EndlessStair &&
    run.ref.windowAt !== getDungeonWindow(run.ref.kind, now)
  );
}

/** Whether a run is active and neither idle nor from a turned window */
export function isRunLive(run: DungeonRunRecord, now: number): boolean {
  return run.status === 'active' && !isRunIdle(run, now) && !isRunPastWindow(run, now);
}

/**
 * What opening the entrance again would answer, given the player's
 * last run at it. A run from a turned window says nothing about this
 * one. In this window a live run is `'busy'`, a cleared one is
 * `'cleared'` until the window turns, and a failed or left one may be
 * opened again from floor 0
 */
export function canReopenRun(
  last: DungeonRunRecord | null,
  now: number,
): 'open' | 'busy' | 'cleared' {
  if (last == null || isRunPastWindow(last, now)) {
    return 'open';
  }
  if (last.status === 'cleared') {
    return 'cleared';
  }
  if (isRunLive(last, now)) {
    return 'busy';
  }
  return 'open';
}
