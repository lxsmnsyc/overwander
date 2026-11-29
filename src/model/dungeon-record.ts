// Rows arrive untyped; the reads below restore const-enum fields via
// assertions that tsc requires but tsgolint (resolving const enums to
// number) considers unnecessary
// oxlint-disable typescript/no-unnecessary-type-assertion
import type Awards from '../data/ids/awards';
import type { Items } from '../data/ids/items';
import type { Species } from '../data/ids/species';
import type { ItemStack } from '../data/overworld/item-pool';
import { Depth } from '../overworld/depth';
import type { Generation } from '../overworld/world';
import type { EncounterRecord } from './encounter-record';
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
  /** `${generation}:${kind}:${depth}:${chunkX},${chunkY}:${cell}`, from `getDungeonKey` */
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

/** A gate that is not open for the player: cleared this window, or barred by its kind */
export type GateAnswer = 'cleared' | 'locked';

/**
 * The server's answer for a batch of gates: those that are not open,
 * and the shared window it read them in, so the browser knows when to
 * ask again
 */
export interface GateRead {
  windowAt: number;
  gates: [key: string, answer: GateAnswer][];
}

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
  /** A win nobody settled was settled by this start, and its kind healed the party */
  healed?: boolean;
  /** A win nobody settled was settled by this start, and it hung this award */
  award?: Awards;
  /** A win nobody settled was settled by this start, and it left these items */
  items?: ItemStack[];
}

/**
 * A start's `'beaten'` when the win nobody settled, settled by this
 * start, also healed the party or hung an award: said so the browser
 * can say it
 */
export type DungeonFoeBeaten = 'beaten-healed' | DungeonFoeBeatenAward;

/**
 * A start's `'beaten'` or `'beaten-healed'` when the win it settled also hung an
 * award or left items
 */
export interface DungeonFoeBeatenAward {
  beaten: 'beaten' | 'beaten-healed';
  award?: Awards;
  items?: ItemStack[];
}

/** What a fight start answers, every shape */
export type DungeonStartAnswer = DungeonFightStart | DungeonFoeBeaten | 'refused' | 'beaten';

/** Whether a start answered a fight to play, not a refusal or a win it settled */
export function isFightStart(answer: DungeonStartAnswer): answer is DungeonFightStart {
  return typeof answer !== 'string' && 'battle' in answer;
}

/** What a won fight pays beyond gold. Filled in by dungeon-fights */
export interface DungeonPrize {
  items: ItemStack[];
}

/**
 * What a kind's clear paid beyond the fights, for the result to name:
 * gold, a gift handed over (an item, or an egg laid in the nursery),
 * and an award hung (a title, a mark or a symbol)
 */
export interface DungeonClearPrize {
  gold: number;
  gift?: { item: Items } | { egg: Species };
  /** Named only by the clear that hung it; a clear asked again names none */
  award?: Awards;
  /**
   * A pokemon the clear left to catch, owed to the player until they
   * catch it or let it go: a lair's legendary. Named by every clear
   * asked of the run until it is caught or let go
   */
  encounter?: EncounterRecord;
}

/** A cleared run as the clear answers it, with what this clear paid when it paid anything */
export type DungeonClearAnswer = DungeonRunRecord & { prize?: DungeonClearPrize };

export interface DungeonFightResult {
  won: boolean;
  gold: number;
  run: DungeonRunRecord;
  prize?: DungeonPrize;
  /** The kind healed the party after this win (the Companion Trail's partner) */
  healed?: boolean;
  /** The award this win hung, such as a League member's mark */
  award?: Awards;
}

/**
 * How long a dungeon's window lasts: a raid's three hours. The window
 * is counted on the server's UTC clock, so it never needs the
 * caller's zone and two players at one gate share it
 */
/** The detail of the `invalid` refusal for opening a hideout the cell no longer holds, which the client words */
export const HIDEOUT_CLOSED = 'hideout-closed';

export const DUNGEON_WINDOW = 3 * 60 * 60 * 1000;

/**
 * How long a run may sit with nothing written to it before the sweep
 * ends it and frees the party. A floor's walk and its fights take
 * minutes; an hour without one is a player who walked away
 */
export const RUN_IDLE_LIMIT = 60 * 60 * 1000;

/** The most pokemon a run locks */
export const RUN_PARTY_LIMIT = 6;

/**
 * The stable key of one entrance. The layer is part of it, since a
 * surface chunk and the cave under it share their coordinates and cells
 */
export function getDungeonKey(
  generation: Generation,
  kind: DungeonKind,
  depth: Depth,
  chunkX: number,
  chunkY: number,
  cell: number,
): string {
  return `${generation}:${kind}:${depth}:${chunkX},${chunkY}:${cell}`;
}

/** The parts of a dungeon key, or null for a string that is not one */
export function readDungeonKey(key: string): {
  generation: Generation;
  kind: DungeonKind;
  depth: Depth;
  chunkX: number;
  chunkY: number;
  cell: number;
} | null {
  const match = /^(\d+):(\d+):(\d+):(-?\d+),(-?\d+):(\d+)$/.exec(key);

  if (match == null || (match[3] !== `${Depth.Surface}` && match[3] !== `${Depth.Cave}`)) {
    return null;
  }

  // Each part read back must write the same key again, so a padded
  // number or a stray sign cannot name one entrance two ways
  const parts = {
    generation: Number(match[1]) as Generation,
    kind: Number(match[2]) as DungeonKind,
    depth: Number(match[3]) as Depth,
    chunkX: Number(match[4]),
    chunkY: Number(match[5]),
    cell: Number(match[6]),
  };
  const again = getDungeonKey(
    parts.generation,
    parts.kind,
    parts.depth,
    parts.chunkX,
    parts.chunkY,
    parts.cell,
  );

  return again === key ? parts : null;
}

/**
 * The window every dungeon shares at this moment, the Endless Stair
 * excepted (see `getDungeonWindow`). The sweep reads it to tell
 * which windows are old enough to forget
 */
export function getSharedWindow(now: number): number {
  return Math.floor(now / DUNGEON_WINDOW) * DUNGEON_WINDOW;
}

/**
 * The window a run of this kind opened now belongs to: the shared
 * window, except the Endless Stair, which has none: its runs are
 * always in window 0. A run keeps this window for as long as it lasts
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
 * Whether a run is active and not idle. The window turning over never
 * ends a run: it keeps the window it opened in until it is cleared,
 * failed, left or idle
 */
export function isRunLive(run: DungeonRunRecord, now: number): boolean {
  return run.status === 'active' && !isRunIdle(run, now);
}

/**
 * What opening the entrance again would answer, given the player's
 * last run at it: the active one, whatever its window, or else the
 * last of this window. A live run is `'busy'`, a run cleared in this
 * window is `'cleared'` until the window turns, and anything else
 * (failed, left, idle, or cleared in an earlier window) may be opened
 * again from floor 0
 */
export function canReopenRun(
  last: DungeonRunRecord | null,
  now: number,
): 'open' | 'busy' | 'cleared' {
  if (last == null) {
    return 'open';
  }
  if (isRunLive(last, now)) {
    return 'busy';
  }
  if (last.status === 'cleared' && last.ref.windowAt === getDungeonWindow(last.ref.kind, now)) {
    return 'cleared';
  }
  return 'open';
}
