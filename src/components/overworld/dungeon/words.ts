import { localePhrases } from '../../../data/yaml';
import { DungeonKind } from '../../../model/dungeon-record';
import type { FloorFoe } from '../../../overworld/dungeon/floor';

/**
 * The words the dungeon board says, in the active locale, from
 * `src/data/text/<locale>/dungeon.yaml`. English writes every line; a
 * locale that leaves one out reads it in English
 */

const KEYS = [
  'kind_hideout',
  'kind_lair',
  'kind_league',
  'kind_frontier',
  'kind_stair',
  'kind_trail',
  'kind_summit',
  'hud_floor',
  'hud_foes',
  'hud_clear',
  'hud_party',
  'hud_level',
  'hud_out',
  'hud_leave',
  'hud_waiting',
  'transit_entering',
  'entry_open',
  'entry_resume',
  'entry_cleared',
  'entry_locked',
  'entry_busy',
  'entry_barred',
  'entry_barred_summit',
  'entry_barred_stair',
  'entry_barred_frontier',
  'frontier_house',
  'frontier_rented',
  'brain_says',
  'entry_choose',
  'entry_go_in',
  'entry_landing',
  'entry_from_start',
  'fame_title',
  'fame_empty',
  'summit_seat',
  'lair_legend',
  'hideout_boss',
  'stair_rules',
  'stair_own',
  'stair_own_none',
  'stair_board_title',
  'stair_board_empty',
  'stair_board_floor',
  'stair_heal',
  'stair_milestone',
  'partner_says',
  'result_gift_item',
  'result_gift_egg',
  'result_catch',
  'partner_cheryl',
  'partner_cheryl_greet',
  'partner_cheryl_again',
  'partner_cheryl_heal',
  'partner_mira',
  'partner_mira_greet',
  'partner_mira_again',
  'partner_mira_heal',
  'partner_riley',
  'partner_riley_greet',
  'partner_riley_again',
  'partner_riley_heal',
  'partner_buck',
  'partner_buck_greet',
  'partner_buck_again',
  'partner_buck_heal',
  'partner_marley',
  'partner_marley_greet',
  'partner_marley_again',
  'partner_marley_heal',
  'foe_room',
  'foe_guard',
  'foe_boss',
  'foe_horde',
  'engage_spotted',
  'engage_faced',
  'engage_fight',
  'engage_rent',
  'stairs_title',
  'stairs_guarded',
  'stairs_ok',
  'stash_taken',
  'blocked_cut',
  'blocked_smash',
  'blocked_surf',
  'blocked_lock',
  'key_taken',
  'refused',
  'fell_down',
  'fell_restart',
  'result_cleared',
  'result_failed',
  'result_left',
  'result_floor',
  'result_gold',
  'result_found',
  'result_nothing',
  'result_done',
  'leave_title',
  'leave_prompt',
  'leave_confirm',
] as const;

export type DungeonLine = (typeof KEYS)[number];

export const sayDungeon = localePhrases<DungeonLine>(
  import.meta.glob('../../../data/text/*/dungeon.yaml', { eager: true, import: 'default' }),
  'text/<locale>/dungeon.yaml',
  KEYS,
);

const KIND_LINES: Record<DungeonKind, DungeonLine> = {
  [DungeonKind.Hideout]: 'kind_hideout',
  [DungeonKind.Lair]: 'kind_lair',
  [DungeonKind.EliteFour]: 'kind_league',
  [DungeonKind.VictoryRoad]: 'kind_league',
  [DungeonKind.Frontier]: 'kind_frontier',
  [DungeonKind.EndlessStair]: 'kind_stair',
  [DungeonKind.CompanionTrail]: 'kind_trail',
  [DungeonKind.Summit]: 'kind_summit',
};

/** What a dungeon of this kind is called */
export function nameDungeonKind(kind: DungeonKind): string {
  return sayDungeon(KIND_LINES[kind]);
}

const FOE_LINES: Record<FloorFoe['tier'], DungeonLine> = {
  room: 'foe_room',
  guard: 'foe_guard',
  boss: 'foe_boss',
  horde: 'foe_horde',
};

/** What a foe is called on the floor, by the part it plays */
export function nameFoe(foe: FloorFoe): string {
  return sayDungeon(FOE_LINES[foe.tier]);
}
