/**
 * A lair's Guardian is a Boss tuned for one player instead of a lobby.
 * Its HP is this many times the species' own, a small multiple where a
 * boss' is raid-sized, and no other stat is scaled. Kept apart from the
 * ability so the ability's description can read them.
 */
export const GUARDIAN_HEALTH_SCALE = 3;

/**
 * The most one hit takes off a guardian, as a share of its HP. The cap
 * is per hit: a move that lands several hits has each one capped, so it
 * can take more than this in all. The HP alone cannot hold a lone
 * player's strongest blow: a super effective critical from a maxed
 * attacker would take most of three times a legendary's HP in one hit,
 * so every hit is cut to this share and the fight lasts at least
 * `1 / GUARDIAN_HIT_SHARE` hits. Damage over time is not capped, it is
 * a share of its HP as for any unit.
 */
export const GUARDIAN_HIT_SHARE = 0.3;

/** The shares of its HP at which a guardian sheds what the party hung on it, as a boss does */
export const GUARDIAN_PHASES: readonly number[] = [0.5, 0.25];

/** What a Guardian's description reads its figures from, by the name its text gives them */
export function readGuardianFigures(): Record<string, string> {
  const figures: Record<string, string> = {
    health: String(GUARDIAN_HEALTH_SCALE),
    hit: String(Math.round(GUARDIAN_HIT_SHARE * 100)),
  };

  for (const [at, phase] of GUARDIAN_PHASES.entries()) {
    figures[`phase_${at + 1}`] = `1/${Math.round(1 / phase)}`;
  }
  return figures;
}
