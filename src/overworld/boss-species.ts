import { Species } from '../data/ids/species';

/**
 * Species that are never staged as a boss, whatever the draw says.
 *
 * **Ditto** is the list. What it does is become something else, and a
 * boss is the one thing in the game that must not: the copy would
 * take a player's stats and throw away the raid-sized health pool the
 * fight is built around. Banning Transform already stops the copying,
 * but that leaves a Ditto with nothing at all to do: the answer is
 * that Ditto is not a raid boss rather than that Ditto is a quiet one
 */
export const BANNED_BOSS_SPECIES = new Set<Species>([Species.Ditto]);

/**
 * Species left with nothing to cast once the boss bans are taken off:
 * Smeargle levels into Sketch alone, and Sketch is banned.
 *
 * Written out rather than worked out, because the world asks who can
 * be a boss for every chunk it draws, and that is before the browser
 * has loaded the learn sets or the moves. A test runs `getBossMoves`
 * over every species and fails if this list falls out of step, so a
 * later ban cannot strand a species with an empty move list unnoticed
 */
export const MOVELESS_BOSS_SPECIES = new Set<Species>([Species.Smeargle, Species.SmeargleZenith]);

/**
 * Whether the species can be a boss at all: not one of the banned
 * ones, and with something left to cast once the banned moves are
 * taken off it. Reads no learn set or move, so a chunk can ask it
 * on the first frame
 */
export function canStageBoss(species: Species): boolean {
  return !BANNED_BOSS_SPECIES.has(species) && !MOVELESS_BOSS_SPECIES.has(species);
}
