import { Moves } from '../../../data/ids/moves';
import type { Species } from '../../../data/ids/species';
import { isLearnSetsReady } from '../../../data/learnset-data';
import { getLearnableMoves } from '../../../data/species';
import type { FloorDoor, FloorDoorKind } from '../floor';

/**
 * The doors that are not puzzle rooms. A key lies in a side branch's dead end and a lock on
 * another branch's corridor opens for good once the walk has picked it up; a cut, smash or
 * surf block closes a side branch until the run's party can clear it. The main path never
 * holds one: `floor.ts` only plans them on the corridors into branch rooms.
 */

/** The block kinds, each cleared by one move */
export type BlockKind = Extract<FloorDoorKind, 'cut' | 'smash' | 'surf'>;

/** The block kinds, in the order of their moves */
const BLOCK_KINDS: readonly BlockKind[] = ['cut', 'smash', 'surf'];

/** The moves that clear a block, in the order the kinds are listed */
export const BLOCK_MOVES = [Moves.Cut, Moves.RockSmash, Moves.Surf] as const;

export type BlockMove = (typeof BLOCK_MOVES)[number];

/** The move that clears each kind of block */
const MOVE_OF: Record<BlockKind, BlockMove> = {
  cut: Moves.Cut,
  smash: Moves.RockSmash,
  surf: Moves.Surf,
};

/** Whether a door is a field-move block */
export function isBlockKind(kind: FloorDoorKind): kind is BlockKind {
  return kind === 'cut' || kind === 'smash' || kind === 'surf';
}

/** The move that clears a block of this kind */
export function getBlockMove(kind: BlockKind): BlockMove {
  return MOVE_OF[kind];
}

/**
 * Whether any member of the locked party can clear a block that takes `move`: the same rule
 * the world's field moves use, a species that can learn it by any means, known now or not.
 * Until the learn sets have arrived nobody can, so a block stays shut rather than guessing
 */
export function canClearBlock(party: readonly Species[], move: BlockMove): boolean {
  if (!isLearnSetsReady()) {
    return false;
  }
  for (const species of party) {
    if (getLearnableMoves(species).includes(move)) {
      return true;
    }
  }
  return false;
}

/** The kinds of block the party clears, as the walk's `fieldMoves` */
export function readClearableBlocks(party: readonly Species[]): Set<BlockKind> {
  const clear = new Set<BlockKind>();

  for (const kind of BLOCK_KINDS) {
    if (canClearBlock(party, MOVE_OF[kind])) {
      clear.add(kind);
    }
  }
  return clear;
}

/**
 * Where each door cell is, for a board that asks about every cell of a floor: one pass over
 * the doors instead of a search for each cell
 */
export function mapDoorCells(doors: readonly FloorDoor[]): Map<number, FloorDoor> {
  const at = new Map<number, FloorDoor>();

  for (const door of doors) {
    for (const cell of door.cells) {
      at.set(cell, door);
    }
  }
  return at;
}
