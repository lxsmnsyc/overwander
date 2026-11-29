import type AleaRNG from '../../../core/alea';
import Abilities from '../../../data/ids/abilities';
import { Items } from '../../../data/ids/items';
import { Moves } from '../../../data/ids/moves';
import type { Species } from '../../../data/ids/species';
import { CAVE_DARK_CELLS, CAVE_LAMP_CELLS } from '../../../data/overworld/cave';
import { type Direction, FloorTile, isTile } from '../../../data/overworld/dungeon-floors';
import { isLearnSetsReady } from '../../../data/learnset-data';
import { getLearnableMoves } from '../../../data/species';
import {
  clearRoom,
  findDoorwayGuard,
  getRoomCell,
  restoreRoom,
  rollBelow,
  saveRoom,
  scatterRock,
  stepInRoom,
} from '../grid-search';
import {
  type BuiltRoom,
  type PuzzleRoom,
  type PuzzleRoomSpec,
  type PuzzleState,
  type PuzzleStep,
  PuzzleTheme,
  searchRoom,
} from './index';

/**
 * Dark floor, after the flash caves. The room is walked as a plain one
 * with rock in it, and the whole floor is drawn pitch black past 2
 * cells. A light in the run's party sees 5: Illuminate, a species that
 * can learn Flash, or the Explorer Kit held.
 *
 * Nothing about the rules changes with the light, so the solver walks a
 * room with none, and a room is always solvable in the dark. What the
 * light changes is how much of the room the walker sees at once, which
 * the floor's look and the painter read from `getSightRadius`.
 */

/** How many layouts are drawn before the easiest one so far is kept */
const ROOM_TRIES = 24;

/** How far the walker sees with no light, in cells */
export const DARK_SIGHT = CAVE_DARK_CELLS;

/** How far the walker sees with a light in the party, in cells */
export const LIT_SIGHT = CAVE_LAMP_CELLS;

/** A member of the run's party, as far as sight is concerned */
export interface SightMember {
  species: Species;
  abilities: readonly Abilities[];
  items: readonly Items[];
}

/** Whether a member of the party is a light: Illuminate, a Flash learner or the Explorer Kit held */
export function hasSightSource(member: SightMember): boolean {
  if (member.abilities.includes(Abilities.Illuminate) || member.items.includes(Items.ExplorerKit)) {
    return true;
  }
  // The learn sets arrive after the first frame, and a member reads as no light until they do
  if (!isLearnSetsReady()) {
    return false;
  }
  return new Set(getLearnableMoves(member.species)).has(Moves.Flash);
}

/** How far the party sees on a dark floor: 5 with any light among them, 2 with none */
export function getSightRadius(party: readonly SightMember[]): number {
  for (const member of party) {
    if (hasSightSource(member)) {
      return LIT_SIGHT;
    }
  }
  return DARK_SIGHT;
}

export default function createDarkPuzzle(): PuzzleRoomSpec {
  return {
    theme: PuzzleTheme.Dark,
    build: buildDarkRoom,
    solve: solveDarkRoom,
    band: getDarkBand,
    step: stepDarkRoom,
    tiles: [FloorTile.Dark],
  };
}

/** The shortest solution a room may have at a depth: always past what the dark shows of the way on */
function getDarkBand(depth: number): [number, number] {
  return [DARK_SIGHT * 3, 24 + 6 * depth];
}

function stepDarkRoom(built: BuiltRoom, state: PuzzleState, direction: Direction): PuzzleStep {
  const { room, tiles, width } = built;
  const to = stepInRoom(room, width, state.player, direction);

  if (to < 0 || isTile(tiles, to, FloorTile.Wall)) {
    return { state, changed: [] };
  }
  return { state: { player: to, extra: null }, changed: [] };
}

function solveDarkRoom(built: BuiltRoom): Direction[] | null {
  return searchRoom(built, stepDarkRoom, (state) => String(state.player));
}

function buildDarkRoom(
  rng: AleaRNG,
  room: PuzzleRoom,
  depth: number,
  tiles: Uint8Array,
  width: number,
): BuiltRoom {
  const [min, max] = getDarkBand(depth);
  let easiest: { built: BuiltRoom; saved: Uint8Array; gap: number } | null = null;

  for (let tries = 0; tries < ROOM_TRIES; tries++) {
    const built = drawDarkLayout(rng, room, tiles, width, 2 + depth + rollBelow(rng, 4));
    const length = solveDarkRoom(built)?.length;

    if (length == null) {
      continue;
    }
    if (length >= min && length <= max) {
      return built;
    }

    const gap = length < min ? min - length : length - max;

    if (easiest == null || gap < easiest.gap) {
      easiest = { built, saved: saveRoom(room, tiles, width), gap };
    }
  }
  if (easiest == null) {
    return drawDarkLayout(rng, room, tiles, width, 0);
  }
  restoreRoom(room, tiles, width, easiest.saved);
  return easiest.built;
}

/** One layout: rock scattered off the doorways, every open cell but the doorways dark floor */
function drawDarkLayout(
  rng: AleaRNG,
  room: PuzzleRoom,
  tiles: Uint8Array,
  width: number,
  rocks: number,
): BuiltRoom {
  clearRoom(room, tiles, width);
  scatterRock(rng, room, tiles, width, rocks, findDoorwayGuard(room, width));

  for (let index = 0; index < room.w * room.h; index++) {
    const cell = getRoomCell(room, width, index);

    if (isTile(tiles, cell, FloorTile.Floor) && cell !== room.entry && cell !== room.exit) {
      tiles[cell] = FloorTile.Dark;
    }
  }
  return {
    theme: PuzzleTheme.Dark,
    room,
    tiles,
    width,
    start: { player: room.entry, extra: null },
    doors: [],
    extra: null,
  };
}
