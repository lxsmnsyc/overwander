import type { DungeonWalk } from '../../../game/dungeon/store';
import type { Species } from '../../../data/ids/species';
import { nameDungeonKind, sayDungeon } from './words';

/** The HUD's lines for a walk: the dungeon, the floor, and the foes still standing */
export interface HudText {
  title: string;
  floor: string;
  foes: string;
}

/** How many foes on the floor are not beaten yet */
export function countFoesLeft(walk: DungeonWalk): number {
  let left = 0;

  for (const foe of walk.floor.foes) {
    if (!walk.beaten.has(foe.id)) {
      left += 1;
    }
  }
  return left;
}

/** The HUD's words for where the player stands, in the active locale */
export function describeHud(walk: DungeonWalk): HudText {
  const left = countFoesLeft(walk);

  return {
    title: nameDungeonKind(walk.run.ref.kind),
    // Counted from 1 for the player; the run counts from 0
    floor: sayDungeon('hud_floor', { floor: walk.run.floor + 1 }),
    foes: left === 0 ? sayDungeon('hud_clear') : sayDungeon('hud_foes', { count: left }),
  };
}

/** A locked party member as the HUD draws it */
export interface PartyMember {
  species: Species;
  female: boolean;
  shiny: boolean;
  /** Its nickname or its species' name */
  name: string;
  level: number;
  /** Health as a share of its whole, 0 when down */
  share: number;
}

/** A party member's health as a share of its whole, 0 when down */
export function readHealthShare(health: number, max: number): number {
  return max > 0 ? Math.min(1, Math.max(0, health / max)) : 0;
}
