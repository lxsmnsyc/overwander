import { appendFileSync, writeFileSync } from 'node:fs';
import { beforeAll, it, vi } from 'vitest';
import { BattleEvents, EffectType } from '../../src/battle/events';
import { AttackPriority, EventPriority } from '../../src/core/event-emitter';
import { DamageFlags, Moves } from '../../src/data/ids/moves';
import { getMoveData } from '../../src/data/moves';
import { Stats } from '../../src/data/constants/stats';
import { Species } from '../../src/data/ids/species';
import registerGameData from '../../src/data';
import {
  getRegisteredSpecies,
  getSpeciesData,
  isFullyEvolved,
  isWornForm,
} from '../../src/data/species';
import AleaRNG from '../../src/core/alea';
import { getMaxHealth } from '../../src/model/health';
import { type SimOptions, TIME_LIMIT, buildTeams, rollTeams, runBattle } from './ai-sim';
import type * as StatsModule from '../../src/data/constants/stats';

/**
 * How battle length and hit size change under candidate health formulas.
 * The formula is swapped here only: the mock below wraps the shipped
 * `getHealthStat`, and nothing under `src/` changes.
 *
 * PACE_BATTLES sets the battles per cell, PACE_TIERS the battles per tier
 * matchup, PACE_ONLY a comma list of formula names, PACE_OUT a file the
 * report is also written to (stderr is the only stream vitest lets through).
 */
interface Formula {
  name: string;
  /** What the stat becomes, given what the shipped formula says */
  apply: (shipped: number, level: number, base: number) => number;
}

/** The part of the shipped stat that comes from the base stat, before `level + 10` */
function getBaseTerm(shipped: number, level: number): number {
  return shipped - level - 10;
}

const FORMULAS: Formula[] = [
  { name: 'baseline', apply: (shipped) => shipped },
  { name: 'flat x2', apply: (shipped) => shipped * 2 },
  { name: 'flat x3', apply: (shipped) => shipped * 3 },
  { name: 'flat x4', apply: (shipped) => shipped * 4 },
  {
    name: 'base term x3',
    apply: (shipped, level) => getBaseTerm(shipped, level) * 3 + level + 10,
  },
  {
    name: 'level-scaled (2 + level/50)',
    apply: (shipped, level) => Math.floor(shipped * (2 + level / 50)),
  },
  {
    name: 'level-scaled (1 + level/50)',
    apply: (shipped, level) => Math.floor(shipped * (1 + level / 50)),
  },
];

const knob = vi.hoisted(() => ({
  current: ((shipped: number) => shipped) as (
    shipped: number,
    level: number,
    base: number,
  ) => number,
}));

vi.mock('../../src/data/constants/stats', async (importOriginal) => {
  const actual = await importOriginal<typeof StatsModule>();

  return {
    ...actual,
    getHealthStat(level: number, base: number, iv: number, ev: number): number {
      const shipped = actual.getHealthStat(level, base, iv, ev);

      // A base of 1 is Shedinja's, which no candidate touches
      return base <= 1 ? shipped : knob.current(shipped, level, base);
    },
  };
});

const BATTLES = Number(process.env.PACE_BATTLES ?? 20);
const TIER_BATTLES = Number(process.env.PACE_TIERS ?? 16);
const ONLY = process.env.PACE_ONLY?.split(',');
const OUT = process.env.PACE_OUT;

const CELLS: { size: number; level: number }[] = [
  { size: 3, level: 50 },
  { size: 3, level: 100 },
  { size: 2, level: 50 },
  { size: 2, level: 100 },
];

type Bucket = 'move' | 'residual' | 'indirect';

interface Fight {
  duration: number;
  timedOut: boolean;
  firstFaint: number | null;
  /** Share of maximum health per hit, 1 at most */
  shares: number[];
  oneShots: number;
  hits: number;
  damage: Record<Bucket, number>;
  switches: number;
  winner: number | null;
  /** For a stalemate: the moves cast most in its last minute */
  tail: string;
}

function say(text: string): void {
  process.stderr.write(`${text}\n`);
  if (OUT != null) {
    appendFileSync(OUT, `${text}\n`);
  }
}

/** How a damage event is tagged: a move's hit, a residual that scales with health, or any other indirect loss */
function getBucket(cause: { type: EffectType }, flags: number): Bucket {
  if ((flags & DamageFlags.Indirect) === 0) {
    return 'move';
  }
  if ((flags & DamageFlags.HealthScaled) !== 0 || cause.type === EffectType.Weather) {
    return 'residual';
  }
  return 'indirect';
}

function playFight(seed: string, teams: ReturnType<typeof rollTeams>): Fight {
  const fight: Fight = {
    duration: 0,
    timedOut: false,
    firstFaint: null,
    shares: [],
    oneShots: 0,
    hits: 0,
    damage: { move: 0, residual: 0, indirect: 0 },
    switches: 0,
    winner: null,
    tail: '',
  };
  let time = 0;

  const result = runBattle(seed, teams, Infinity, {
    onStart(battle) {
      // The health a target had and the pool it had, read before the hit lands
      const before = new WeakMap<object, { health: number; max: number }>();

      battle.on(BattleEvents.UnitDamage, AttackPriority.Prepare, (event) => {
        before.set(event, {
          health: event.target.health,
          max: event.target.checkStat(Stats.HP, 0),
        });
      });
      battle.on(BattleEvents.UnitDamage, AttackPriority.Post, (event) => {
        const seen = before.get(event);

        if (seen == null || event.value <= 0 || seen.max <= 0) {
          return;
        }
        fight.hits += 1;
        fight.shares.push(Math.min(1, event.value / seen.max));
        fight.damage[getBucket(event.cause, event.flags)] += Math.min(event.value, seen.health);

        // A knockout from full health is a one-shot
        if (seen.health >= seen.max && event.target.health <= 0) {
          fight.oneShots += 1;
        }
      });
      battle.on(BattleEvents.UnitFaints, EventPriority.Post, () => {
        fight.firstFaint ??= time;
      });
    },
    onTick(_battle, now) {
      time = now;
    },
  });

  fight.duration = result.duration;
  fight.timedOut = result.timedOut;
  fight.winner = result.winner;
  for (const cast of result.casts) {
    if (cast.move === Moves.Switch) {
      fight.switches += 1;
    }
  }
  if (result.timedOut) {
    fight.tail = describeTail(result.casts);
  }
  return fight;
}

/** The moves cast most in the last minute of a fight, for a stalemate's diagnosis */
function describeTail(casts: { move: Moves; time: number }[]): string {
  const counts = new Map<Moves, number>();

  for (const cast of casts) {
    if (cast.time >= TIME_LIMIT - 60_000) {
      counts.set(cast.move, (counts.get(cast.move) ?? 0) + 1);
    }
  }

  const ranked = [...counts].sort((one, two) => two[1] - one[1]).slice(0, 4);
  const parts: string[] = [];

  for (const [move, count] of ranked) {
    parts.push(`${getMoveData(move).name} x${count}`);
  }
  return parts.join(', ');
}

function getQuantile(sorted: number[], at: number): number {
  if (sorted.length === 0) {
    return Number.NaN;
  }
  return sorted[Math.floor(at * (sorted.length - 1))];
}

function sortNumbers(values: number[]): number[] {
  return [...values].sort((one, two) => one - two);
}

function formatSeconds(ms: number): string {
  return Number.isNaN(ms) ? '-' : (ms / 1000).toFixed(1);
}

function formatPercent(part: number, whole: number): string {
  return whole === 0 ? '-' : `${((100 * part) / whole).toFixed(1)}%`;
}

function formatShare(value: number): string {
  return Number.isNaN(value) ? '-' : `${(100 * value).toFixed(0)}%`;
}

/** One table row for a formula in a cell */
function summarize(fights: Fight[]): string {
  const lengths: number[] = [];
  const shares: number[] = [];
  const faints: number[] = [];
  let timeouts = 0;
  let hits = 0;
  let oneShots = 0;
  let switches = 0;
  let moves = 0;
  let residual = 0;
  let indirect = 0;

  for (const fight of fights) {
    lengths.push(fight.duration);
    if (fight.timedOut) {
      timeouts += 1;
    }
    if (fight.firstFaint != null) {
      faints.push(fight.firstFaint);
    }
    for (const share of fight.shares) {
      shares.push(share);
    }
    hits += fight.hits;
    oneShots += fight.oneShots;
    switches += fight.switches;
    moves += fight.damage.move;
    residual += fight.damage.residual;
    indirect += fight.damage.indirect;
  }

  const sortedLengths = sortNumbers(lengths);
  const sortedShares = sortNumbers(shares);
  const sortedFaints = sortNumbers(faints);
  const total = moves + residual + indirect;
  const cells = [
    formatSeconds(getQuantile(sortedLengths, 0.5)),
    formatSeconds(getQuantile(sortedLengths, 0.95)),
    formatSeconds(sortedLengths.at(-1) ?? Number.NaN),
    String(timeouts),
    formatShare(getQuantile(sortedShares, 0.25)),
    formatShare(getQuantile(sortedShares, 0.5)),
    formatShare(getQuantile(sortedShares, 0.75)),
    formatShare(getQuantile(sortedShares, 0.9)),
    formatPercent(oneShots, hits),
    formatSeconds(getQuantile(sortedFaints, 0.5)),
    formatPercent(residual, total),
    formatPercent(indirect, total),
    (switches / fights.length).toFixed(2),
  ];

  return `| ${cells.join(' | ')} |`;
}

const HEADER = [
  '| formula | median s | p95 s | max s | timeouts | hit p25 | hit median | hit p75 | hit p90 | one-shot | first faint s | residual | other indirect | switches |',
  '| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
].join('\n');

const PLACEHOLDERS = new Set<Species>([Species.Missingno, Species.Egg, Species.Substitute]);

type Tier = 'route' | 'pseudo' | 'legendary';

/** Fully evolved species by tier: ranked legendary or mythical, a 600 base stat total, or an ordinary 500 or less */
function collectTiers(): Record<Tier, Species[]> {
  const tiers: Record<Tier, Species[]> = { route: [], pseudo: [], legendary: [] };

  for (const species of getRegisteredSpecies()) {
    if (PLACEHOLDERS.has(species) || !isFullyEvolved(species) || isWornForm(species)) {
      continue;
    }

    const data = getSpeciesData(species);
    let total = 0;

    for (const value of Object.values(data.stats)) {
      total += value;
    }
    if (data.rank === 'legendary' || data.rank === 'mythical') {
      tiers.legendary.push(species);
    } else if (data.rank == null && total === 600) {
      tiers.pseudo.push(species);
    } else if (data.rank == null && total <= 500) {
      tiers.route.push(species);
    }
  }
  return tiers;
}

function pickSpecies(pool: Species[], random: () => number, size: number): Species[] {
  const picked: Species[] = [];

  for (let at = 0; at < size; at++) {
    picked.push(pool[Math.floor(random() * pool.length)]);
  }
  return picked;
}

const MATCHUPS: [Tier, Tier][] = [
  ['route', 'pseudo'],
  ['route', 'legendary'],
  ['pseudo', 'legendary'],
];

beforeAll(() => {
  registerGameData();
});

it('measures fight pace under candidate health formulas', () => {
  const formulas = ONLY == null ? FORMULAS : FORMULAS.filter((one) => ONLY.includes(one.name));

  if (OUT != null) {
    writeFileSync(OUT, '');
  }
  say(
    `battle ceiling ${TIME_LIMIT / 1000}s, ${BATTLES} battles per cell, ${TIER_BATTLES} per tier matchup`,
  );

  // Prove the knob reaches the battle: the maximum health of one known species per formula
  const proof: string[] = [];

  for (const formula of formulas) {
    knob.current = formula.apply;

    const bulbasaur = (level: number): number =>
      getMaxHealth({
        species: Species.Bulbasaur,
        level,
        ivs: 0x7fff_ffff,
        effortValues: {
          [Stats.HP]: 0,
          [Stats.Attack]: 0,
          [Stats.Defense]: 0,
          [Stats.SpecialAttack]: 0,
          [Stats.SpecialDefense]: 0,
          [Stats.Speed]: 0,
        },
      });

    proof.push(
      `${formula.name}: Bulbasaur max HP ${bulbasaur(50)} at 50, ${bulbasaur(100)} at 100`,
    );
  }
  say(proof.join('\n'));

  // Fight length and hit size, per cell and formula, on the same seeds
  for (const cell of CELLS) {
    const options: SimOptions = { size: cell.size, level: cell.level, abilities: 1, items: 1 };

    say(`\n### ${cell.size}v${cell.size}, level ${cell.level}\n\n${HEADER}`);
    for (const formula of formulas) {
      knob.current = formula.apply;

      const fights: Fight[] = [];

      for (let at = 0; at < BATTLES; at++) {
        const seed = `pace-${at}`;

        fights.push(playFight(seed, rollTeams(seed, options)));
      }

      const row = summarize(fights);

      for (const fight of fights) {
        if (fight.timedOut) {
          say(`  stalemate (${formula.name}): ${fight.tail}`);
        }
      }

      say(row.replace('| ', `| ${formula.name} | `));
    }
  }

  // Win rate by tier at 3v3, level 50: the first tier of each matchup is the one counted
  const tiers = collectTiers();

  say(
    `\n### Tier matchups, 3v3 level 50 (pools: route ${tiers.route.length}, pseudo ${tiers.pseudo.length}, legendary ${tiers.legendary.length})\n`,
  );
  say('| formula | matchup | first tier wins | second tier wins | draws or timeouts | median s |');
  say('| --- | --- | ---: | ---: | ---: | ---: |');

  const options: SimOptions = { size: 3, level: 50, abilities: 1, items: 1 };

  for (const formula of formulas) {
    knob.current = formula.apply;
    for (const [first, second] of MATCHUPS) {
      const fights: Fight[] = [];

      for (let at = 0; at < TIER_BATTLES; at++) {
        const seed = `tier-${first}-${second}-${at}`;
        const rng = new AleaRNG(`pace-tier:${seed}`);
        const random = (): number => rng.random();
        const sides: [Species[], Species[]] = [
          pickSpecies(tiers[first], random, options.size),
          pickSpecies(tiers[second], random, options.size),
        ];

        fights.push(playFight(seed, buildTeams(seed, sides, options)));
      }

      let firstWins = 0;
      let secondWins = 0;
      const lengths: number[] = [];

      for (const fight of fights) {
        lengths.push(fight.duration);
        if (fight.winner === 0) {
          firstWins += 1;
        } else if (fight.winner === 1) {
          secondWins += 1;
        }
      }
      say(
        `| ${formula.name} | ${first} vs ${second} | ${firstWins} | ${secondWins} | ${fights.length - firstWins - secondWins} | ${formatSeconds(getQuantile(sortNumbers(lengths), 0.5))} |`,
      );
    }
  }
});
