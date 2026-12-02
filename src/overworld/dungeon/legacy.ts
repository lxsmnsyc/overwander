import { DungeonKind, type DungeonRunRecord } from '../../model/dungeon-record';

/**
 * Runs stored before the League became one floor. A League run used to
 * climb one floor per member (indices 3 to 6) and a floor for the Champion
 * (7); the Summit's legend room was floor 4 with its foe id `4:0:0`. A row
 * is never rewritten for this: the server reads every run through
 * `mapLegacyRun`, which answers the run as the new floors name it, and
 * what it writes back afterwards is already in the new names.
 *
 * Written with plain numbers, since the foe ids of the old floors are
 * fixed history and not the plan of the new ones.
 */

/** The League floor, the landing, which every old floor from it up now is */
const LEAGUE_FLOOR = 3;

/** The old floors above the landing: three members' floors, then the Champion's */
const LAST_OLD_LEAGUE_FLOOR = 7;

/** The Summit's top floor */
const LEGEND_FLOOR = 4;

/** The foe id of the foe in room `room` of a floor */
function createFoeId(floor: number, room: number): string {
  return `${floor}:${room}:0`;
}

/**
 * The run as the current floors name it. A League run on an old floor
 * 3 to 7 lands on the League floor with the members before its old
 * floor beaten, and the foe it had beaten there under its new id, so a
 * run mid-League keeps every member already beaten (the old floors' foes
 * were beaten one floor at a time, and the list was emptied by each
 * climb). The Summit's legend keeps floor 4 and takes the new id. A run
 * already in the new names, and every other kind, is returned as it is
 */
export default function mapLegacyRun(run: DungeonRunRecord): DungeonRunRecord {
  if (run.ref.kind === DungeonKind.Summit) {
    return mapSummitRun(run);
  }

  // Floor 3 was the first member's floor and is the League floor now, its first member's id unchanged
  if (run.ref.kind !== DungeonKind.EliteFour || run.floor <= LEAGUE_FLOOR) {
    return run;
  }

  // The old floor 3 + n held member n, so the n members before it were beaten
  const up = Math.min(run.floor, LAST_OLD_LEAGUE_FLOOR) - LEAGUE_FLOOR;
  const beaten = new Set<string>();

  for (const id of run.beaten) {
    beaten.add(id);
  }
  for (let room = 0; room < up; room++) {
    beaten.add(createFoeId(LEAGUE_FLOOR, room));
  }

  // The old floor's own foe stood in its only room, and is the member of room n now
  if (beaten.delete(createFoeId(run.floor, 0))) {
    beaten.add(createFoeId(LEAGUE_FLOOR, up));
  }
  return { ...run, floor: LEAGUE_FLOOR, beaten: [...beaten] };
}

/** The legend's room is floor 4 as before, and its foe is in room 1 of the new floor */
function mapSummitRun(run: DungeonRunRecord): DungeonRunRecord {
  if (run.floor !== LEGEND_FLOOR || !run.beaten.includes(createFoeId(LEGEND_FLOOR, 0))) {
    return run;
  }

  const beaten: string[] = [];

  for (const id of run.beaten) {
    beaten.push(id === createFoeId(LEGEND_FLOOR, 0) ? createFoeId(LEGEND_FLOOR, 1) : id);
  }
  return { ...run, beaten };
}
