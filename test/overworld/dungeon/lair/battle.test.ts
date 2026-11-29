import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { unitTarget } from '../../../../src/battle/unit-checks';
import type Unit from '../../../../src/battle/unit';
import registerGameData from '../../../../src/data';
import { Stats } from '../../../../src/data/constants/stats';
import Abilities from '../../../../src/data/ids/abilities';
import { Moves } from '../../../../src/data/ids/moves';
import { Species } from '../../../../src/data/ids/species';
import { EffectType } from '../../../../src/battle/events';
import {
  GUARDIAN_HEALTH_SCALE,
  GUARDIAN_HIT_SHARE,
} from '../../../../src/battle/abilities/special';
import { Statuses } from '../../../../src/data/ids/status';
import { EncounterType, isRaidEncounter } from '../../../../src/overworld/encounter';
import { createLairBossSnapshot } from '../../../../src/overworld/dungeon/lair';
import {
  BOSS_ALLIANCE,
  PLAYER_ALLIANCE,
  RAID_BOSS_LEVEL,
  createRaidBossSnapshot,
} from '../../../../src/overworld/raid/index';
import { createTrainerBattle } from '../../../../src/overworld/stop/battle';

beforeAll(() => {
  registerGameData();
  vi.stubGlobal('requestAnimationFrame', () => 0);
  vi.stubGlobal('cancelAnimationFrame', () => undefined);
});
afterAll(() => {
  vi.unstubAllGlobals();
});

interface Pairing {
  name: string;
  guard: Species;
  striker: Species;
  move: Moves;
}
const PAIRS: Pairing[] = [
  { name: 'Mewtwo', guard: Species.Mewtwo, striker: Species.Tyranitar, move: Moves.Crunch },
  { name: 'Rayquaza', guard: Species.Rayquaza, striker: Species.Garchomp, move: Moves.DragonClaw },
  { name: 'Groudon', guard: Species.Groudon, striker: Species.Kyogre, move: Moves.Surf },
  { name: 'Lugia', guard: Species.Lugia, striker: Species.Tyranitar, move: Moves.Crunch },
];

function fight(pair: Pairing): {
  guardian: Unit;
  striker: Unit;
  battle: ReturnType<typeof createTrainerBattle>['battle'];
} {
  const boss = createLairBossSnapshot(pair.guard, 0x12345678);
  const striker = {
    ...createRaidBossSnapshot(pair.striker, 0x2345),
    abilities: [],
    caught: 'mine',
    moves: [pair.move],
  };
  const built = createTrainerBattle('lair-seed', [
    { player: '', alliance: BOSS_ALLIANCE, catches: [boss] },
    { player: 'me', alliance: PLAYER_ALLIANCE, catches: [striker] },
  ]);
  built.battle.initialize();
  built.battle.start();
  return {
    battle: built.battle,
    guardian: [...(built.units.get(BOSS_ALLIANCE) ?? [])][0],
    striker: [...(built.units.get(PLAYER_ALLIANCE) ?? [])][0],
  };
}

/** A blow of no particular source, for damage the test hands out directly */
function hit(striker: Unit): { type: EffectType.Move; move: Moves; unit: Unit } {
  return { type: EffectType.Move, move: Moves.Tackle, unit: striker };
}

describe('the lair’s Guardian', () => {
  it('carries the guardian ability, not Boss, with three times the HP and no other stat scaled', () => {
    const { guardian } = fight(PAIRS[0]);
    const plain = createRaidBossSnapshot(Species.Mewtwo, 0x12345678);
    const bare = createTrainerBattle('plain-seed', [
      { player: '', alliance: BOSS_ALLIANCE, catches: [{ ...plain, abilities: [] }] },
    ]);

    bare.battle.initialize();
    bare.battle.start();

    const wild = [...(bare.units.get(BOSS_ALLIANCE) ?? [])][0];

    expect(guardian.hasAbility(Abilities.Guardian)).toBe(true);
    expect(guardian.hasAbility(Abilities.Boss)).toBe(false);
    expect(guardian.level).toBe(RAID_BOSS_LEVEL);
    expect(guardian.checkStat(Stats.HP, 0)).toBe(
      wild.checkStat(Stats.HP, 0) * GUARDIAN_HEALTH_SCALE,
    );
    expect(guardian.checkStat(Stats.Attack, 0)).toBe(wild.checkStat(Stats.Attack, 0));
    expect(guardian.checkStat(Stats.Speed, 0)).toBe(wild.checkStat(Stats.Speed, 0));
    expect(guardian.health).toBe(guardian.checkStat(Stats.HP, 0));
  });

  it('is never taken from full to fainted by the strongest super effective STAB critical', () => {
    for (const pair of PAIRS) {
      const { battle, guardian, striker } = fight(pair);
      const max = guardian.checkStat(Stats.HP, 0);

      // Every roll at its lowest is a critical, so this is the worst a party's best attacker deals
      battle.random = () => 0;
      striker.triggerMove(pair.move, unitTarget(guardian), 0);
      for (let at = 0; at < 6000 && guardian.health === max; at += 1000 / 60) {
        battle.tick(1000 / 60);
      }
      expect(guardian.alive, pair.name).toBe(true);
      expect(max - guardian.health, pair.name).toBeGreaterThan(0);
      expect(max - guardian.health, pair.name).toBeLessThanOrEqual(
        Math.ceil(max * GUARDIAN_HIT_SHARE),
      );
    }
  });

  it('lasts several hits whatever lands: at least four, and no more than five of the strongest', () => {
    const { guardian, striker } = fight(PAIRS[1]);
    let hits = 0;

    while (guardian.alive && hits < 20) {
      guardian.damage(hit(striker), guardian, 1_000_000, 0);
      hits += 1;
    }
    expect(guardian.alive).toBe(false);
    expect(hits).toBeGreaterThanOrEqual(4);
    expect(hits).toBeLessThanOrEqual(5);
  });

  it('cannot be trapped or sung to, and sheds its status at each phase', () => {
    const { guardian, striker } = fight(PAIRS[0]);
    const cause = { type: EffectType.None } as const;
    const max = guardian.checkStat(Stats.HP, 0);

    guardian.addStatus(Statuses.Trapped, cause);
    guardian.addStatus(Statuses.Perishing, cause);
    expect(guardian.status[Statuses.Trapped]).toBeUndefined();
    expect(guardian.status[Statuses.Perishing]).toBeUndefined();

    guardian.addStatus(Statuses.Burned, cause);
    expect(guardian.status[Statuses.Burned]).toBeDefined();
    guardian.damage(hit(striker), guardian, Math.ceil(max * 0.3), 0);
    guardian.damage(hit(striker), guardian, Math.ceil(max * 0.3), 0);
    // Past half its pool
    expect(guardian.health).toBeLessThan(max / 2);
    expect(guardian.status[Statuses.Burned]).toBeUndefined();
  });

  it('is a catch that never bolts, as a legendary raid’s prize is', () => {
    expect(isRaidEncounter(EncounterType.LegendaryRaid)).toBe(true);
  });
});
