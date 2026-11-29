import { beforeAll, describe, expect, it } from 'vitest';
import { GateStyle } from '../../../src/canvas/gate/registry';
import registerGameData from '../../../src/data/index';
import Landmark, { LANDMARKS } from '../../../src/data/overworld/landmark';
import landmarkPicture from '../../../src/data/overworld/landmark-sprite';
import { DungeonKind, getDungeonKey, getDungeonWindow } from '../../../src/model/dungeon-record';
import type Chunk from '../../../src/overworld/chunk';
import { neighborCells } from '../../../src/overworld/chunk';
import {
  GATE_SHADE,
  createEntranceRef,
  dungeonAt,
  findDungeonEntrance,
  getEntranceStyle,
  getGateShade,
  registerDungeonEntrance,
  registerDungeonGate,
  registerEntranceStyle,
  resetDungeonEntrances,
} from '../../../src/overworld/dungeon/entrances';
import { CHUNK_CELLS, worldCell } from '../../../src/overworld/grid';
import { levelAt } from '../../../src/overworld/terrain/terrace';
import World, { Depth, Generation } from '../../../src/overworld/world';

/**
 * The tests run in file order, and the registries are module state: the
 * first block reads the world with nothing registered, the rest after the
 * test kinds below have registered
 */

const SEED = 'entrances-seed';

/** FNV-1a over everything written into it, as the fingerprint test digests */
class Digest {
  private value = 0x811c9dc5;

  add(...parts: (number | string)[]): void {
    for (const part of parts) {
      const text = String(part);

      for (let at = 0; at < text.length; at++) {
        this.value = Math.imul(this.value ^ text.charCodeAt(at), 16777619);
      }
      this.value = Math.imul(this.value ^ 0x2c, 16777619);
    }
  }

  get hex(): string {
    return (this.value >>> 0).toString(16).padStart(8, '0');
  }
}

/** 2000 chunks: a 40 by 25 block at the origin and another far out */
const BLOCKS: [x: number, y: number][] = [
  [-20, -12],
  [1480, -1720],
];

function* eachChunk(world: World, width = 40, height = 25): Generator<Chunk> {
  for (const [originX, originY] of BLOCKS) {
    for (let y = originY; y < originY + height; y++) {
      for (let x = originX; x < originX + width; x++) {
        yield world.getChunk(x, y);
      }
    }
  }
}

function sortCells<T>(cells: Map<number, T>): [number, T][] {
  return [...cells].sort((one, two) => one[0] - two[0]);
}

/** The landmarks and the scenery of every chunk, as one number */
function digestLandmarks(world: World): string {
  const digest = new Digest();

  for (const chunk of eachChunk(world)) {
    digest.add('chunk', chunk.x, chunk.y);
    for (const [cell, landmark] of sortCells(chunk.getLandmarkCells())) {
      digest.add('landmark', cell, landmark);
    }
    for (const [cell, decoration] of sortCells(chunk.getDecorationCells())) {
      digest.add('decoration', cell, JSON.stringify(decoration));
    }
  }
  return digest.hex;
}

/** Every gate in a world's chunks, by `x,y:cell` */
function findGates(world: World, width?: number, height?: number): Map<string, Chunk> {
  const gates = new Map<string, Chunk>();

  for (const chunk of eachChunk(world, width, height)) {
    for (const [cell, landmark] of chunk.getLandmarkCells()) {
      if (landmark === Landmark.DungeonGate) {
        gates.set(`${chunk.x},${chunk.y}:${cell}`, chunk);
      }
    }
  }
  return gates;
}

function readCell(key: string): number {
  return Number(key.split(':')[1]);
}

/** Every chunk's rolled landmarks and scenery on both layers, before anything registered */
const before = new Map<string, { landmarks: [number, Landmark][]; scenery: string }>();

/** Where a chunk's reading is kept in `before` */
function getChunkKey(chunk: Chunk): string {
  return `${chunk.world.depth}:${chunk.x},${chunk.y}`;
}

/** The landmarks the test hideout claims, all of them rolled on both layers */
const HIDEOUT_LANDMARKS = new Set([
  Landmark.ItemCache,
  Landmark.Nest,
  Landmark.TeamRocket,
  Landmark.Trainer,
]);

describe('dungeon entrances with nothing registered', { timeout: 60_000 }, () => {
  /** One reading shared by the cases, read before anything registers */
  let plain: World;

  beforeAll(() => {
    registerGameData();
    // The kind files in kinds/ register on first use; forget them, so
    // this block reads a world with nothing registered at all
    resetDungeonEntrances();
    plain = new World(SEED);
  });

  // Three readings of 2000 chunks: about 12 seconds alone, past the default timeout under load
  it('leaves the landmarks of 2000 chunks as they are on main, on both layers', () => {
    // Digests taken on batch/overwander before the gates existed. The
    // surface ones moved on purpose when the Champion lot left the towns
    // (dungeon-elite-four); the cave holds no town and kept its own
    expect([
      digestLandmarks(plain),
      digestLandmarks(plain.at(Depth.Cave)),
      digestLandmarks(new World(SEED, Depth.Surface, Generation.Second)),
    ]).toEqual(['bb01a4b3', 'd0f95d0e', 'bd9a82be']);

    for (const layer of [plain, plain.at(Depth.Cave)]) {
      for (const chunk of eachChunk(layer)) {
        before.set(getChunkKey(chunk), {
          landmarks: sortCells(chunk.getLandmarkCells()),
          scenery: JSON.stringify(sortCells(chunk.getDecorationCells())),
        });
      }
    }
  }, 120_000);

  it('places no gate and finds no dungeon', () => {
    expect(findGates(plain).size).toBe(0);
    for (const chunk of eachChunk(plain, 10, 10)) {
      for (const cell of chunk.getLandmarkCells().keys()) {
        expect(dungeonAt(chunk, cell)).toBe(null);
      }
    }
  });

  it('keeps the gate out of the roll and off the sheet', () => {
    expect(LANDMARKS).not.toContain(Landmark.DungeonGate);
    expect(landmarkPicture(Landmark.DungeonGate)).toBe(null);
    expect(landmarkPicture(Landmark.LegendaryLair)).not.toBe(null);
    expect(landmarkPicture(Landmark.LegendaryLair, false, false, GateStyle.LegendaryLair)).toBe(
      null,
    );
  });

  it('refuses a registration once a chunk has been read', () => {
    expect(() => {
      registerDungeonGate(DungeonKind.EndlessStair, () => [{ label: 'late' }]);
    }).toThrow(/after the first chunk/);
    expect(() => {
      registerDungeonEntrance(DungeonKind.EndlessStair, () => null);
    }).toThrow(/after the first chunk/);
  });
});

describe('dungeon entrances with test kinds registered', { timeout: 60_000 }, () => {
  /** One reading shared by the cases, since a fresh world reads every chunk again */
  let world: World;

  beforeAll(() => {
    registerGameData();
    // The block above read chunks, which closed the registries
    resetDungeonEntrances();

    // A kind on landmarks the world already rolls on both layers
    registerDungeonEntrance(DungeonKind.Hideout, (chunk, cell, landmark) =>
      HIDEOUT_LANDMARKS.has(landmark) ? createEntranceRef(chunk, cell, DungeonKind.Hideout) : null,
    );

    // A gate anywhere free in half the chunks, for the Endless Stair
    registerDungeonGate(DungeonKind.EndlessStair, () => [{ label: 'stair', chance: 0.5 }]);
    registerDungeonEntrance(DungeonKind.EndlessStair, (chunk, cell, landmark) =>
      landmark === Landmark.DungeonGate
        ? createEntranceRef(chunk, cell, DungeonKind.EndlessStair)
        : null,
    );

    // A gate beside every legendary lair, for the lair dungeon
    registerDungeonGate(DungeonKind.Lair, (_chunk, landmarks) => {
      const sites = [];

      for (const [cell, landmark] of landmarks) {
        if (landmark === Landmark.LegendaryLair) {
          sites.push({ label: 'lair', anchor: cell });
        }
      }
      return sites;
    });
    registerDungeonEntrance(DungeonKind.Lair, (chunk, cell, landmark) =>
      landmark === Landmark.DungeonGate ? createEntranceRef(chunk, cell, DungeonKind.Lair) : null,
    );

    // A kind on a landmark the world already rolls
    registerDungeonEntrance(DungeonKind.Frontier, (chunk, cell, landmark) =>
      landmark === Landmark.FrontierBrain
        ? createEntranceRef(chunk, cell, DungeonKind.Frontier)
        : null,
    );
    registerEntranceStyle(DungeonKind.Frontier, GateStyle.LeagueGate);

    // A plan whose kind never resolves its gates places none
    registerDungeonGate(DungeonKind.CompanionTrail, () => [{ label: 'trail' }]);
    world = new World(SEED);
  });

  it('places gates, and the same ones on a second reading', () => {
    const gates = findGates(world);
    const again = findGates(new World(SEED));

    expect(gates.size).toBeGreaterThan(100);
    expect([...again.keys()]).toEqual([...gates.keys()]);
  });

  it('moves no rolled landmark and no scenery, on either layer', () => {
    let caveGates = 0;

    for (const layer of [world, world.at(Depth.Cave)]) {
      for (const chunk of eachChunk(layer)) {
        const held = before.get(getChunkKey(chunk));
        const landmarks: [number, Landmark][] = [];

        for (const entry of sortCells(chunk.getLandmarkCells())) {
          if (entry[1] !== Landmark.DungeonGate) {
            landmarks.push(entry);
          } else if (layer.depth === Depth.Cave) {
            caveGates += 1;
          }
        }
        expect(landmarks).toEqual(held?.landmarks);
        expect(JSON.stringify(sortCells(chunk.getDecorationCells()))).toBe(held?.scenery);
      }
    }
    expect(caveGates).toBeGreaterThan(0);
  });

  it.each([
    ['surface', Depth.Surface],
    ['cave', Depth.Cave],
  ])('stands each %s gate on a free, flat cell with its approach and shade clear', (_, depth) => {
    const gates = findGates(world.at(depth));

    expect(gates.size).toBeGreaterThan(0);
    for (const [key, chunk] of gates) {
      const cell = readCell(key);
      const others = new Map(chunk.getLandmarkCells());

      others.delete(cell);

      // Not on, nor in the ring of, any other landmark or the scenery
      for (const near of [cell, ...neighborCells(cell)]) {
        expect(others.has(near), key).toBe(false);
        expect(chunk.getDecorationCells().has(near), key).toBe(false);
      }
      expect(chunk.getCellRole(cell), key).toBe('ground');
      expect(chunk.getFaceCells().has(cell), key).toBe(false);
      expect(chunk.isTownCell(cell), key).toBe(false);

      // Flat under the dais, walked ground in front of the stairwell
      const x = worldCell(chunk.x, cell % CHUNK_CELLS);
      const y = worldCell(chunk.y, Math.floor(cell / CHUNK_CELLS));

      for (const [dx, dy] of [
        [-1, -1],
        [0, -1],
        [1, -1],
        [-1, 0],
        [1, 0],
        [-1, 1],
        [0, 1],
        [1, 1],
      ]) {
        expect(levelAt(chunk.world, x + dx, y + dy), key).toBe(levelAt(chunk.world, x, y));
      }
      expect(chunk.getCellRole(cell + CHUNK_CELLS), key).toBe('ground');

      // The emblem's cells are all in the chunk and empty
      expect(getGateShade(cell)).toHaveLength(GATE_SHADE);
      for (const shaded of getGateShade(cell)) {
        expect(others.has(shaded), key).toBe(false);
        expect(chunk.getDecorationCells().has(shaded), key).toBe(false);
      }
    }
  });

  it('stands a lair gate beside its lair, and a stair gate in about half the chunks', () => {
    let lairs = 0;
    let besideLairs = 0;
    let stairs = 0;
    let chunks = 0;

    for (const chunk of eachChunk(world)) {
      chunks += 1;
      for (const [cell, landmark] of chunk.getLandmarkCells()) {
        if (landmark === Landmark.LegendaryLair) {
          lairs += 1;
        }
        if (landmark !== Landmark.DungeonGate) {
          continue;
        }

        const ref = dungeonAt(chunk, cell);

        if (ref?.kind === DungeonKind.EndlessStair) {
          stairs += 1;
          continue;
        }
        expect(ref?.kind).toBe(DungeonKind.Lair);

        // Two steps from a lair, so just outside its ring
        let beside = false;

        for (const [lair, kind] of chunk.getLandmarkCells()) {
          const dx = Math.abs((lair % CHUNK_CELLS) - (cell % CHUNK_CELLS));
          const dy = Math.abs(Math.floor(lair / CHUNK_CELLS) - Math.floor(cell / CHUNK_CELLS));

          if (kind === Landmark.LegendaryLair && Math.max(dx, dy) === 2) {
            beside = true;
          }
        }
        expect(beside).toBe(true);
        besideLairs += 1;
      }
    }
    expect(besideLairs).toBeGreaterThan(0);
    expect(besideLairs).toBeLessThanOrEqual(lairs);
    expect(stairs).toBeGreaterThan(chunks * 0.2);
    expect(stairs).toBeLessThan(chunks * 0.5);
  });

  it('places no gate for a kind that does not resolve its own', () => {
    for (const [key, chunk] of findGates(world)) {
      expect(dungeonAt(chunk, readCell(key))?.kind).not.toBe(DungeonKind.CompanionTrail);
    }
  });

  it('answers the entrance on a gate and on a landmark a kind claims', () => {
    const now = Date.UTC(2026, 10, 28, 13, 30);
    let frontiers = 0;

    for (const chunk of eachChunk(world)) {
      for (const [cell, landmark] of chunk.getLandmarkCells()) {
        const ref = dungeonAt(chunk, cell, now);

        if (landmark === Landmark.FrontierBrain) {
          frontiers += 1;
          expect(ref).toEqual({
            kind: DungeonKind.Frontier,
            key: getDungeonKey(
              Generation.First,
              DungeonKind.Frontier,
              Depth.Surface,
              chunk.x,
              chunk.y,
              cell,
            ),
            cell,
            windowAt: getDungeonWindow(DungeonKind.Frontier, now),
          });
          expect(getEntranceStyle(chunk, cell)).toBe(GateStyle.LeagueGate);
          // Without the time the ref carries no window
          expect(dungeonAt(chunk, cell)?.windowAt).toBe(0);
        } else if (landmark === Landmark.DungeonGate) {
          if (ref == null) {
            throw new Error(`the gate at ${chunk.x},${chunk.y}:${cell} resolves`);
          }
          expect(ref.key).toBe(
            getDungeonKey(Generation.First, ref.kind, Depth.Surface, chunk.x, chunk.y, cell),
          );
          expect(ref.windowAt).toBe(getDungeonWindow(ref.kind, now));
          expect(getEntranceStyle(chunk, cell)).toBe(null);
        } else if (HIDEOUT_LANDMARKS.has(landmark)) {
          expect(ref?.kind).toBe(DungeonKind.Hideout);
        } else {
          expect(ref, String(landmark)).toBe(null);
        }
      }
    }
    expect(frontiers).toBeGreaterThan(0);
  });

  it('confirms a gate the browser sends only where its entrance stands', () => {
    const [key, chunk] = [...findGates(world)][0];
    const ref = dungeonAt(chunk, readCell(key));

    if (ref == null) {
      throw new Error('the first gate resolves');
    }

    const gate = { kind: ref.kind, key: ref.key, cell: ref.cell };

    expect(findDungeonEntrance(world, gate)?.key).toBe(ref.key);
    expect(findDungeonEntrance(world.at(Depth.Cave), gate)?.key).toBe(ref.key);

    // The same cell under the ground is another key, and no gate stands there
    const below = getDungeonKey(Generation.First, ref.kind, Depth.Cave, chunk.x, chunk.y, ref.cell);

    if (world.at(Depth.Cave).getChunk(chunk.x, chunk.y).getLandmarkCells().get(ref.cell) == null) {
      expect(findDungeonEntrance(world, { ...gate, key: below })).toBe(null);
    }

    // Another cell, another kind, a key that disagrees with its cell, another generation
    const moved = getDungeonKey(
      Generation.First,
      ref.kind,
      Depth.Surface,
      chunk.x,
      chunk.y,
      (ref.cell + 1) % 256,
    );

    expect(findDungeonEntrance(world, { ...gate, key: moved, cell: (ref.cell + 1) % 256 })).toBe(
      null,
    );
    expect(
      findDungeonEntrance(world, {
        kind: DungeonKind.Hideout,
        key: getDungeonKey(
          Generation.First,
          DungeonKind.Hideout,
          Depth.Surface,
          chunk.x,
          chunk.y,
          ref.cell,
        ),
        cell: ref.cell,
      }),
    ).toBe(null);
    expect(findDungeonEntrance(world, { ...gate, cell: (ref.cell + 1) % 256 })).toBe(null);
    expect(findDungeonEntrance(new World(SEED, Depth.Surface, Generation.Second), gate)).toBe(null);
    expect(findDungeonEntrance(world, { ...gate, key: 'not a key' })).toBe(null);
  });

  it('keys a cave entrance and a surface one on the same cell apart, each its own', () => {
    let pairs = 0;

    for (const chunk of eachChunk(world)) {
      const cave = world.at(Depth.Cave).getChunk(chunk.x, chunk.y);

      for (const cell of chunk.getLandmarkCells().keys()) {
        const above = dungeonAt(chunk, cell);
        const below = dungeonAt(cave, cell);

        if (above == null || below == null) {
          continue;
        }
        pairs += 1;
        expect(above.key).not.toBe(below.key);

        // Each layer's key finds its own entrance, from either reading of the world
        for (const reading of [world, world.at(Depth.Cave)]) {
          expect(findDungeonEntrance(reading, above)).toEqual(above);
          expect(findDungeonEntrance(reading, below)).toEqual(below);
        }
      }
    }
    expect(pairs).toBeGreaterThan(0);
  });

  it('places the same gates on two readings of the second generation', () => {
    const one = findGates(new World(SEED, Depth.Surface, Generation.Second), 20, 20);
    const two = findGates(new World(SEED, Depth.Surface, Generation.Second), 20, 20);

    expect(one.size).toBeGreaterThan(0);
    expect([...two.keys()]).toEqual([...one.keys()]);
  });
});
