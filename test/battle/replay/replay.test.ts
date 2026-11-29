import { beforeAll, describe, expect, it } from 'vitest';
import Alliance from '../../../src/battle/alliance';
import type Battle from '../../../src/battle/battle';
import { BattleModes } from '../../../src/battle/battle';
import { BASIC_SKILL, setTrainerSkill } from '../../../src/battle/ai/skill';
import createFight from '../../../src/battle/setup';
import Team from '../../../src/battle/team';
import type Unit from '../../../src/battle/unit';
import { Moves } from '../../../src/data/ids/moves';
import { Stats } from '../../../src/data/constants/stats';
import { Types } from '../../../src/data/constants/types';
import { createBattle, createUnit } from '../harness';

/**
 * Whether a dungeon fight can be played again from what is stored.
 *
 * A fight is a pure function of its seed, its team snapshots and the
 * sizes of the ticks it was given: the player gives no orders (both
 * sides are driven by their trainers), so there is no order log to
 * keep. These tests build one fight from fixed parts, play it more
 * than once, and compare a fingerprint of the whole field.
 */

/** One browser frame, the only tick size the frame timer ever hands the engine */
const FRAME = 1000 / 60;

/** Frames per checkpoint: about a second of fight */
const CHECKPOINT = 60;

/** Frames in a whole run: enough for the fight to settle */
const FRAMES = 60 * 120;

interface Fight {
  battle: Battle;
  units: Unit[];
}

/** Every number the field is made of, for one unit */
function fingerprintUnit(unit: Unit): unknown {
  const cooldowns: Record<string, number> = {};

  for (const state of Object.values(unit.moves)) {
    if (state.cooldown != null) {
      cooldowns[String(state.move)] = state.cooldown.progress;
    }
  }
  return {
    health: unit.health,
    alive: unit.alive,
    stages: { ...unit.stages },
    status: Object.keys(unit.status),
    cooldowns,
    casting: unit.casting == null ? null : [unit.casting.move, unit.casting.time.progress],
    channeling: unit.channeling == null ? null : [unit.channeling.move, unit.channeling.steps],
  };
}

/** The whole field at one moment, the rng's draw count included */
function fingerprint(fight: Fight): unknown {
  return {
    units: fight.units.map(fingerprintUnit),
    weather: fight.battle.weather.current,
    terrain: fight.battle.terrain.current,
    draws: fight.battle.rng.steps,
    settled: fight.battle.settled,
    won: fight.battle.winner != null,
  };
}

/**
 * Stage the same fight every time: a player's party against a basic
 * trainer's, three each, from fixed numbers and a fixed seed. The
 * trainer's misplay roll draws on the seeded rng, so the rng matters
 */
function stageFight(seed: string): Fight {
  const battle = createFight(seed, { mode: BattleModes.Npc });
  const player = new Alliance(battle);
  const foe = new Alliance(battle);
  const teamA = new Team(battle, player, 'player');
  const teamB = new Team(battle, foe);
  const units: Unit[] = [];

  player.addTeam(teamA);
  foe.addTeam(teamB);
  setTrainerSkill(teamB, BASIC_SKILL);

  const kits: [Types[], Moves[]][] = [
    [[Types.Fire], [Moves.Ember, Moves.Tackle, Moves.WillOWisp]],
    [[Types.Water], [Moves.WaterGun, Moves.Growl, Moves.Recover]],
    [[Types.Normal], [Moves.QuickAttack, Moves.SwordsDance, Moves.Toxic]],
  ];

  for (const team of [teamA, teamB]) {
    for (const [types, moves] of kits) {
      const unit = createUnit(battle, team, types);

      for (const move of moves) {
        unit.addMove(move);
      }
      units.push(unit);
    }
  }
  for (const unit of units) {
    unit.enter();
  }
  battle.start();
  return { battle, units };
}

/** Play `frames` frames of one tick each, logging the field at each checkpoint */
function play(seed: string, frames: number): { log: unknown[]; fight: Fight } {
  const fight = stageFight(seed);
  const log: unknown[] = [];

  for (let frame = 1; frame <= frames; frame++) {
    fight.battle.tick(FRAME);
    if (frame % CHECKPOINT === 0) {
      log.push(fingerprint(fight));
    }
  }
  return { log, fight };
}

describe('replaying a fight from its seed', () => {
  beforeAll(() => {
    // Registers every species, move and item once, which the harness owns
    createBattle();
  });

  it('is the same fight at every checkpoint when seed, parts and ticks are the same', () => {
    const first = play('replay-seed', FRAMES);
    const second = play('replay-seed', FRAMES);

    expect(first.log.length).toBe(FRAMES / CHECKPOINT);
    expect(second.log).toEqual(first.log);
    // The fight did something: someone was hurt, so the compare is not of two idle fields
    expect(first.fight.units.some((unit) => unit.health < unit.checkStat(Stats.HP, 0))).toBe(true);
  });

  it('fast-forwards to a stored tick count and lands on the same state', () => {
    const whole = play('replay-seed', FRAMES);
    // A reload rebuilds the fight and plays N ticks without drawing anything
    const stopAt = CHECKPOINT * 20;
    const rebuilt = play('replay-seed', stopAt);

    expect(rebuilt.log).toEqual(whole.log.slice(0, 20));
  });

  it('is a different fight under another seed', () => {
    const one = play('replay-seed', FRAMES);
    const other = play('another-seed', FRAMES);

    expect(other.log).not.toEqual(one.log);
  });

  it('keeps a fight when the same time is cut into uneven ticks that are whole frames', () => {
    const even = play('replay-seed', FRAMES);
    const fight = stageFight('replay-seed');
    const log: unknown[] = [];
    // Frames handed over in bursts of 1, 2, 3 and 5, as a slow frame does
    const bursts = [1, 3, 2, 5];
    let played = 0;
    let burst = 0;

    while (played < FRAMES) {
      const size = Math.min(bursts[burst % bursts.length], FRAMES - played);

      burst += 1;
      for (let step = 0; step < size; step++) {
        fight.battle.tick(FRAME);
        played += 1;
        if (played % CHECKPOINT === 0) {
          log.push(fingerprint(fight));
        }
      }
    }
    expect(log).toEqual(even.log);
  });

  it('diverges when the same time is cut into ticks of another size', () => {
    const even = play('replay-seed', FRAMES);
    const fight = stageFight('replay-seed');
    const log: unknown[] = [];
    // The same time as two frames, handed over as ticks of 7ms and 26.33ms
    const sizes = [7, FRAME * 2 - 7];
    let elapsed = 0;
    let step = 0;

    while (log.length < FRAMES / CHECKPOINT) {
      const size = sizes[step % sizes.length];

      step += 1;
      fight.battle.tick(size);
      elapsed += size;
      if (elapsed >= (log.length + 1) * CHECKPOINT * FRAME - 1e-6) {
        log.push(fingerprint(fight));
      }
    }
    // The trainer draws its misplay roll on each tick a free unit is held, and
    // casts start on a tick boundary, so the tick size changes the rng's count
    // and when each cast began, not only the rounding of the same fight
    expect(log).not.toEqual(even.log);
    expect(fingerprint(fight)).not.toEqual(even.log.at(-1));
  });
});
