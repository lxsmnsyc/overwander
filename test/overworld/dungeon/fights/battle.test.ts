import { beforeAll, describe, expect, it } from 'vitest';
import registerGameData from '../../../../src/data';
import type { TeamSnapshotRecord } from '../../../../src/auth/teams';
import { asOffset } from '../../../../src/model/local-time';
import ChunkSnapshot from '../../../../src/overworld/chunk-snapshot';
import { PLAYER_ALLIANCE } from '../../../../src/overworld/raid';
import { STOP_ALLIANCE, createStopParty } from '../../../../src/overworld/stop';
import { createTrainerBattle } from '../../../../src/overworld/stop/battle';
import World from '../../../../src/overworld/world';
import { Species } from '../../../../src/data/ids/species';

let player: TeamSnapshotRecord;
let foe: TeamSnapshotRecord;
let ally: TeamSnapshotRecord;

beforeAll(() => {
  registerGameData();

  const snapshot = new ChunkSnapshot(new World('overworld').getChunk(0, 0), 0, asOffset(0));

  player = {
    player: 'player-a',
    alliance: PLAYER_ALLIANCE,
    catches: createStopParty(snapshot, [[Species.Pikachu, 1, 2]], false),
  };
  foe = {
    player: '',
    alliance: STOP_ALLIANCE,
    catches: createStopParty(snapshot, [[Species.Rattata, 3, 4]], false),
  };
  // The partner is stored as a team of nobody's on the player's alliance, as the start writes it
  ally = {
    player: '',
    alliance: PLAYER_ALLIANCE,
    catches: createStopParty(snapshot, [[Species.Eevee, 5, 6]], false),
  };
});

/**
 * A dungeon fight is built from its stored teams by the trainer
 * builder, as a replay is: the start writes the AI partner as a team on
 * the player's alliance, so no builder of its own is needed
 */
describe('a dungeon fight built from its teams', () => {
  it('fields the run party against the foe', () => {
    const { units, alliances } = createTrainerBattle('dungeon:run:0:1:0:a', [foe, player]);

    expect(alliances.size).toBe(2);
    expect(units.get(PLAYER_ALLIANCE)).toHaveLength(1);
    expect(units.get(STOP_ALLIANCE)).toHaveLength(1);
  });

  it('fields an AI partner on the player side', () => {
    const { units, alliances } = createTrainerBattle('dungeon:run:0:1:0:b', [foe, player, ally]);

    expect(alliances.size).toBe(2);
    expect(units.get(PLAYER_ALLIANCE)).toHaveLength(2);
    expect(units.get(STOP_ALLIANCE)).toHaveLength(1);
    expect(alliances.get(PLAYER_ALLIANCE)?.teams.size).toBe(2);
  });
});
