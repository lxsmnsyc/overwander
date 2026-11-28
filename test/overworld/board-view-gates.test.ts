import { describe, expect, it } from 'vitest';
import registerGameData from '../../src/data';
import registerDemoGateStyles from '../../src/canvas/gate/demo-styles';
import { GateState, GateStyle } from '../../src/canvas/gate/registry';
import Landmark from '../../src/data/overworld/landmark';
import landmarkPicture from '../../src/data/overworld/landmark-sprite';
import { buildBoardView } from '../../src/game/overworld/board-view';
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
});
