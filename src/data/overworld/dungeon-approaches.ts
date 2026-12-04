/**
 * The grand staircases of the Summit and the League tower: how long each
 * climbs, in cells, how wide every flight is and how high each step row
 * stands over the one below it. Summit, then Champion, then the links
 * between the Elite Four's rooms, each shorter than the one before. Pure
 * numbers, so the generator, the drawing and the tests read the same plan.
 */

/** The terrace levels each step row of a flight stands over the row south of it */
export const STEP_RISE = 1;

/** The cells the carpet is wide, from the way in up each flight to the last seat */
export const CARPET_WIDTH = 3;

/** The cells a flight is wide, so it reads as a flight of steps and not a corridor */
export const STAIRS_WIDTH = 5;

/** The Summit's staircase to the legend's room */
export const SUMMIT_STAIRS = 20;

/** The League's staircase from the fourth member's room to the Champion's */
export const CHAMPION_STAIRS = 14;

/** The staircases that join one Elite Four member's room to the next */
export const MEMBER_STAIRS = 10;

/** The rows of a hall at the foot of a flight, where the walker comes in */
export const FOYER_ROWS = 5;

/**
 * The rows of a hall at the head of a flight, or between two of them. The
 * member or the legend stands in the top row, in front of the way on, and
 * the way in is the bottom row, so at least five carpet cells lie between
 */
export const HALL_ROWS = 8;

/** The cells a hall of the Summit is wide, wall to wall */
export const HALL_WIDTH = 9;

/**
 * The League's halls: wider and deeper than the Summit's, with room for a colonnade down
 * each side, and wider flights between them. The Champion's hall is the deepest
 */
export const LEAGUE_HALL_WIDTH = 17;
export const LEAGUE_STAIRS_WIDTH = 7;
export const MEMBER_HALL_ROWS = 12;
export const CHAMPION_HALL_ROWS = 16;

/**
 * Where a League hall's colonnades stand, in cells in from each side wall, and every how many
 * rows a column stands down them, from the row after the hall's first
 */
export const COLONNADE_INSET = 3;
export const COLONNADE_EVERY = 2;
