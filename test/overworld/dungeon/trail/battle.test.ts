import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { TeamSnapshotRecord } from '../../../../src/auth/teams';
import { BattleEvents } from '../../../../src/battle/events';
import { AttackPriority } from '../../../../src/core/event-emitter';
import registerGameData from '../../../../src/data';
import { Species } from '../../../../src/data/ids/species';
import {
  PARTNERS,
  TrailPartner,
  drawTrailTrainer,
} from '../../../../src/data/overworld/dungeon-trail';
import { getTrainerPool } from '../../../../src/data/overworld/trainers/parties';
import { asOffset } from '../../../../src/model/local-time';
import ChunkSnapshot from '../../../../src/overworld/chunk-snapshot';
import { PLAYER_ALLIANCE } from '../../../../src/overworld/raid';
import { STOP_ALLIANCE, createStopParty } from '../../../../src/overworld/stop';
import { createTrainerBattle } from '../../../../src/overworld/stop/battle';
import World from '../../../../src/overworld/world';

let snapshot: ChunkSnapshot;

beforeAll(() => {
  // The fight is ticked by hand, never by the browser's frames
  vi.stubGlobal('requestAnimationFrame', () => 0);
  vi.stubGlobal('cancelAnimationFrame', () => undefined);
  registerGameData();
  snapshot = new ChunkSnapshot(new World('overworld').getChunk(0, 0), 0, asOffset(0));
});

afterAll(() => {
  vi.unstubAllGlobals();
});

/** A trail trainer of Riley's route, two of the class's pool at a level */
function createTrainer(seed: string, level: number): TeamSnapshotRecord {
  const pool = getTrainerPool(drawTrailTrainer(TrailPartner.Riley, seed));

  return {
    player: '',
    alliance: STOP_ALLIANCE,
    catches: createStopParty(
      snapshot,
      [
        [pool[0], 1, 2],
        [pool[1 % pool.length], 3, 4],
      ],
      false,
      [level, level],
    ),
  };
}

/** How one fight came out, and what the partner did in it */
interface Played {
  settled: boolean;
  won: boolean;
  elapsed: number;
  allyMoves: number;
}

/**
 * A trail fight as the start stages it, the foe a trainer pair: the
 * player's party, the partner's Lucario as a team of nobody's on the
 * player's alliance, and two trainers on the other side. Every team is
 * driven by its AI trainer, so the fight plays itself to the end
 */
function playTrailFight(battleId: string): Played {
  const player: TeamSnapshotRecord = {
    player: 'player-a',
    alliance: PLAYER_ALLIANCE,
    catches: createStopParty(
      snapshot,
      [
        [Species.Garchomp, 5, 6],
        [Species.Metagross, 9, 10],
      ],
      false,
      [50, 50],
    ),
  };
  const ally: TeamSnapshotRecord = {
    player: '',
    alliance: PLAYER_ALLIANCE,
    catches: createStopParty(
      snapshot,
      [[PARTNERS[TrailPartner.Riley].species, 7, 8]],
      false,
      [50, 50],
    ),
  };
  const built = createTrainerBattle(battleId, [
    createTrainer(`${battleId}:a`, 10),
    createTrainer(`${battleId}:b`, 10),
    player,
    ally,
  ]);
  const { battle } = built;
  let allyMoves = 0;

  battle.on(BattleEvents.UnitTriggerMove, AttackPriority.Post, (event) => {
    if (
      !event.disabled &&
      event.source.team.player === '' &&
      event.source.team.alliance === built.alliances.get(PLAYER_ALLIANCE)
    ) {
      allyMoves += 1;
    }
  });
  battle.initialize();
  battle.start();

  let elapsed = 0;

  // Stepped: a cast is set up on one tick and runs down over the ones after it
  while (!battle.settled && elapsed < 10 * 60 * 1000) {
    battle.tick(250);
    elapsed += 250;
  }
  return {
    settled: battle.settled,
    won: battle.winner === built.alliances.get(PLAYER_ALLIANCE),
    elapsed,
    allyMoves,
  };
}

describe('a Companion Trail double battle', () => {
  it('fields the partner beside the player against a trainer pair', () => {
    const built = createTrainerBattle('dungeon:trail:0:0:a', [
      createTrainer('pair-a', 12),
      createTrainer('pair-b', 12),
      {
        player: 'player-a',
        alliance: PLAYER_ALLIANCE,
        catches: createStopParty(snapshot, [[Species.Pikachu, 1, 2]], false),
      },
      {
        player: '',
        alliance: PLAYER_ALLIANCE,
        catches: createStopParty(snapshot, [[Species.Lucario, 3, 4]], false),
      },
    ]);

    expect(built.alliances.size).toBe(2);
    expect(built.alliances.get(PLAYER_ALLIANCE)?.teams.size).toBe(2);
    expect(built.alliances.get(STOP_ALLIANCE)?.teams.size).toBe(2);
    expect(built.units.get(STOP_ALLIANCE)).toHaveLength(4);
  });

  it('plays to the end with the AI partner fighting, the same way every time', () => {
    const first = playTrailFight('dungeon:trail:0:0:sim');

    expect(first.settled).toBe(true);
    expect(first.won).toBe(true);
    expect(first.allyMoves).toBeGreaterThan(0);
    // The battle id seeds every roll, so the fight replays exactly
    expect(playTrailFight('dungeon:trail:0:0:sim')).toEqual(first);
  });

  it('is won only once both trainers of the pair are down', () => {
    const built = createTrainerBattle('dungeon:trail:0:0:pair', [
      createTrainer('down-a', 10),
      createTrainer('down-b', 10),
      {
        player: 'player-a',
        alliance: PLAYER_ALLIANCE,
        catches: createStopParty(snapshot, [[Species.Pikachu, 1, 2]], false, [50, 50]),
      },
    ]);
    const { battle } = built;
    const mine = built.units.get(PLAYER_ALLIANCE)?.[0];
    const foes = built.units.get(STOP_ALLIANCE) ?? [];

    battle.initialize();
    battle.start();
    battle.tick(16);
    if (mine == null) {
      throw new Error('no unit on the player side');
    }

    // The first trainer's team down, the second's still standing
    const [first, second] = [...(built.alliances.get(STOP_ALLIANCE)?.teams ?? [])];

    for (const unit of foes) {
      if (unit.team === first) {
        unit.faint(mine);
      }
    }
    battle.tick(5000);
    expect(battle.settled).toBe(false);

    for (const unit of foes) {
      if (unit.team === second) {
        unit.faint(mine);
      }
    }
    battle.tick(5000);
    expect(battle.settled).toBe(true);
    expect(battle.winner).toBe(built.alliances.get(PLAYER_ALLIANCE));
  });
});
