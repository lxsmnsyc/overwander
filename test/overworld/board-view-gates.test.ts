import { describe, expect, it } from 'vitest';
import registerGameData from '../../src/data';
import registerDemoGateStyles from '../../src/canvas/gate/demo-styles';
import { GateState, GateStyle } from '../../src/canvas/gate/registry';
import Landmark from '../../src/data/overworld/landmark';
import landmarkPicture from '../../src/data/overworld/landmark-sprite';
import {
  NO_GATE_MEMORY,
  buildBoardView,
  listGateQuestion,
  rememberGates,
  standGates,
} from '../../src/game/overworld/board-view';
import { BOARD_CELLS, BOARD_CENTER } from '../../src/game/overworld/board-metrics';
import { DungeonKind } from '../../src/model/dungeon-record';
import { CHUNK_CELLS } from '../../src/overworld/chunk';
import getWorld from '../../src/overworld/current';
import { Depth } from '../../src/overworld/depth';
import {
  createEntranceRef,
  registerDungeonEntrance,
  registerDungeonGate,
  registerEntranceStyle,
  resetDungeonEntrances,
} from '../../src/overworld/dungeon/entrances';

/**
 * The board's gates: every landmark cell whose dungeon registered a gate
 * style is handed to the board as that gate, and the landmark drawn there
 * gives way to it.
 *
 * Registered before any chunk of this file is read, since the registries
 * close at the first read
 */

registerGameData();
registerDemoGateStyles();
resetDungeonEntrances();

// A placed gate in every chunk with room for one, in the League gate's style
registerDungeonGate(DungeonKind.EndlessStair, () => [{ label: 'board' }]);
registerDungeonEntrance(DungeonKind.EndlessStair, (chunk, cell, landmark) =>
  landmark === Landmark.DungeonGate
    ? createEntranceRef(chunk, cell, DungeonKind.EndlessStair)
    : null,
);
registerEntranceStyle(DungeonKind.EndlessStair, GateStyle.LeagueGate);

/** The first chunk near the origin holding a placed gate, and the gate's world cell */
function findGate(): [x: number, y: number] {
  const world = getWorld(Depth.Surface);

  for (let chunkY = -4; chunkY <= 4; chunkY += 1) {
    for (let chunkX = -4; chunkX <= 4; chunkX += 1) {
      for (const [cell, landmark] of world.getChunk(chunkX, chunkY).getLandmarkCells()) {
        if (landmark === Landmark.DungeonGate) {
          return [
            chunkX * CHUNK_CELLS + (cell % CHUNK_CELLS),
            chunkY * CHUNK_CELLS + Math.floor(cell / CHUNK_CELLS),
          ];
        }
      }
    }
  }
  throw new Error('no gate placed near the origin');
}

describe("the board's gates", () => {
  it('stands a placed gate with a registered style as that gate, open', () => {
    const [gateX, gateY] = findGate();
    const originX = gateX - BOARD_CENTER;
    const originY = gateY - BOARD_CENTER;
    const view = buildBoardView(originX, originY, new Map(), 480, null, null, new Set());
    const seat = BOARD_CENTER * BOARD_CELLS + BOARD_CENTER;

    expect(view.landmarks.get(seat)).toBe(Landmark.DungeonGate);
    expect(view.gates.get(seat)).toEqual({ style: GateStyle.LeagueGate, state: GateState.Open });

    // Every gate is a landmark cell of the board, and none is drawn as a landmark picture
    for (const [index, gate] of view.gates) {
      const kind = view.landmarks.get(index);

      expect(kind).toBeDefined();
      if (kind != null) {
        expect(landmarkPicture(kind, false, false, gate.style)).toBeNull();
      }
    }
  });

  it('leaves a landmark whose dungeon has no style out of the gates', () => {
    const [gateX, gateY] = findGate();
    const view = buildBoardView(
      gateX - BOARD_CENTER,
      gateY - BOARD_CENTER,
      new Map(),
      480,
      null,
      null,
      new Set(),
    );

    for (const [index, kind] of view.landmarks) {
      if (kind !== Landmark.DungeonGate) {
        expect(view.gates.has(index)).toBe(false);
      }
    }
  });

  it("keys each gate by its entrance and stands it in the player's answer", () => {
    const [gateX, gateY] = findGate();
    const view = buildBoardView(
      gateX - BOARD_CENTER,
      gateY - BOARD_CENTER,
      new Map(),
      480,
      null,
      null,
      new Set(),
    );
    const seat = BOARD_CENTER * BOARD_CELLS + BOARD_CENTER;
    const world = getWorld(Depth.Surface);
    const chunkX = Math.floor(gateX / CHUNK_CELLS);
    const chunkY = Math.floor(gateY / CHUNK_CELLS);
    const cell = (gateY - chunkY * CHUNK_CELLS) * CHUNK_CELLS + (gateX - chunkX * CHUNK_CELLS);
    const key = createEntranceRef(
      world.getChunk(chunkX, chunkY),
      cell,
      DungeonKind.EndlessStair,
    ).key;

    // Every gate has its entrance, and nothing else does
    expect([...view.entrances.keys()].sort((a, b) => a - b)).toEqual(
      [...view.gates.keys()].sort((a, b) => a - b),
    );
    expect(view.entrances.get(seat)).toBe(key);

    // No answers yet, or none for a gate: open
    expect(standGates(view, undefined).get(seat)?.state).toBe(GateState.Open);
    expect(standGates(view, new Map([['1:1:0:0,0:0', 'cleared']])).get(seat)?.state).toBe(
      GateState.Open,
    );

    const cleared = standGates(view, new Map([[key, 'cleared']]));
    const locked = standGates(view, new Map([[key, 'locked']]));

    expect(cleared.get(seat)).toEqual({ style: GateStyle.LeagueGate, state: GateState.Cleared });
    expect(locked.get(seat)).toEqual({ style: GateStyle.LeagueGate, state: GateState.Locked });

    // The other gates keep standing open
    for (const [index, gate] of cleared) {
      if (view.entrances.get(index) !== key) {
        expect(gate.state).toBe(GateState.Open);
      }
    }
    expect(cleared.size).toBe(view.gates.size);
  });

  it('remembers answers across reads and asks only what it has not been told', () => {
    const view = {
      entrances: new Map([
        [1, 'b'],
        [2, 'a'],
        [3, 'a'],
      ]),
    };
    const wider = {
      entrances: new Map([
        [1, 'b'],
        [2, 'a'],
        [4, 'c'],
      ]),
    };

    // Nothing known: every gate, once each and sorted
    expect(listGateQuestion(view, NO_GATE_MEMORY, 'me', 0)).toEqual(['a', 'b']);

    const first = rememberGates(
      NO_GATE_MEMORY,
      { uid: 'me', round: 0, keys: ['a', 'b'] },
      { windowAt: 100, gates: [['a', 'cleared']] },
      'me',
    );

    expect(first.answers).toEqual(
      new Map([
        ['a', 'cleared'],
        ['b', null],
      ]),
    );
    expect(listGateQuestion(view, first, 'me', 0)).toEqual([]);

    // A gate coming onto the board is the only one asked, and the rest keep their answers
    expect(listGateQuestion(wider, first, 'me', 0)).toEqual(['c']);

    const second = rememberGates(
      first,
      { uid: 'me', round: 0, keys: ['c'] },
      { windowAt: 100, gates: [['c', 'locked']] },
      'me',
    );

    expect(second.answers).toEqual(
      new Map([
        ['a', 'cleared'],
        ['b', null],
        ['c', 'locked'],
      ]),
    );

    // A new round or another player asks every gate again
    expect(listGateQuestion(wider, second, 'me', 1)).toEqual(['a', 'b', 'c']);
    expect(listGateQuestion(wider, second, 'you', 0)).toEqual(['a', 'b', 'c']);

    // A new window drops what it does not answer again
    const turned = rememberGates(
      second,
      { uid: 'me', round: 1, keys: ['a'] },
      { windowAt: 200, gates: [] },
      'me',
    );

    expect(turned).toEqual({ uid: 'me', windowAt: 200, round: 1, answers: new Map([['a', null]]) });

    // A read of the old window or round that lands late changes nothing
    expect(
      rememberGates(
        turned,
        { uid: 'me', round: 1, keys: ['a'] },
        { windowAt: 100, gates: [['a', 'cleared']] },
        'me',
      ),
    ).toBe(turned);
    expect(
      rememberGates(
        turned,
        { uid: 'me', round: 0, keys: ['a'] },
        { windowAt: 200, gates: [['a', 'cleared']] },
        'me',
      ),
    ).toBe(turned);

    // A read asked for somebody who is no longer signed in changes nothing
    expect(
      rememberGates(
        turned,
        { uid: 'you', round: 2, keys: ['a'] },
        { windowAt: 300, gates: [['a', 'locked']] },
        'me',
      ),
    ).toBe(turned);
    expect(
      rememberGates(
        turned,
        { uid: 'me', round: 2, keys: ['a'] },
        { windowAt: 300, gates: [['a', 'locked']] },
        null,
      ),
    ).toBe(turned);

    // A null answer stands the gate open
    const seated = standGates(
      {
        gates: new Map([[2, { style: GateStyle.LeagueGate, state: GateState.Open }]]),
        entrances: view.entrances,
      },
      turned.answers,
    );

    expect(seated.get(2)?.state).toBe(GateState.Open);
  });
});
