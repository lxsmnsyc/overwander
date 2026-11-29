import Landmark from '../../data/overworld/landmark';
import type Biome from '../../data/ids/biome';
import { type ItemBandOdds, type ItemStack, pickItems } from '../../data/overworld/item-pool';
import { getItemPool } from '../../data/overworld/biome-items';
import { RocketRank } from '../chunk-snapshot';
import { BOSS_ALLIANCE, PLAYER_ALLIANCE } from '../raid';

/**
 * What an executive leaves behind besides the purse, as the bands the
 * stash is rolled off: scarce to prized. It sums to 1, so none of it
 * falls through to the commoner bands
 */
export const EXECUTIVE_LOOT_ODDS: ItemBandOdds = {
  special: 0,
  prized: 0.05,
  rare: 0.25,
  scarce: 0.7,
  uncommon: 0,
};

/**
 * What a beaten stop leaves: an executive's stash of one to three
 * kinds, rolled the way an item cache is, so the opening draw sets the
 * best band. Empty for the rest: a duelling trainer, a grunt, the boss,
 * and the gym leader, whose own gift is a machine. The League tower
 * pays no stash
 */
export function rollStopLoot(
  landmark: Landmark,
  rank: RocketRank,
  biome: Biome,
  random: () => number,
): ItemStack[] {
  // What they were carrying is what the ground they were beaten on
  // has to offer, the same as a stash dug up beside them
  const pool = getItemPool(biome);

  if (landmark === Landmark.TeamRocket && rank === RocketRank.Executive) {
    return pickItems(pool, random, EXECUTIVE_LOOT_ODDS);
  }
  return [];
}

/**
 * The level the pokemon a beaten grunt drops comes at. It is fixed,
 * so the prize is the same for everyone who put the same grunt down —
 * and low, because what is being handed over is a commoner taken off
 * a thief, not a raid boss' legendary
 */
export const ROCKET_REWARD_LEVEL = 10;

/**
 * The alliance a stop's party fights under: the side opposite the
 * player, the same number a raid boss takes. Nothing marks it as a
 * boss, so a fight that ends with nobody standing is a draw rather
 * than a win
 */
export const STOP_ALLIANCE = BOSS_ALLIANCE;

export { PLAYER_ALLIANCE };
