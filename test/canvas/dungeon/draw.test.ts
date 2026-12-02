import { afterEach, describe, expect, it } from 'vitest';
import { type FloorBoard, readFloorBoard } from '../../../src/canvas/dungeon/board-floor';
import paintOverlay, { type OverlayPlacer } from '../../../src/canvas/dungeon/draw';
import { FLOOR_FRAMING, getFloorLook, getFoeSheet } from '../../../src/canvas/dungeon/look';
import {
  getPainter,
  paintUnknownTile,
  registerPainter,
} from '../../../src/canvas/dungeon/painters';
import {
  BOARD_CELLS,
  BOARD_CENTER,
  TERRACE_LIFT,
  boardCellOf,
  boardView,
  fitPicture,
  projectBoardCell,
  projectBoardCellQuad,
  setBoardFlat,
  setBoardScreen,
  viewFor,
} from '../../../src/canvas/overworld/board';
import { SPRITE_DIRECTIONS } from '../../../src/canvas/sprites/sheet';
import Biome from '../../../src/data/ids/biome';
import { FloorTile } from '../../../src/data/overworld/dungeon-floors';
import Landmark from '../../../src/data/overworld/landmark';
import { createFloorWalk } from '../../../src/game/dungeon/rules';
import type { DungeonWalk } from '../../../src/game/dungeon/store';
import { DungeonKind, type DungeonRunRecord } from '../../../src/model/dungeon-record';
import type { Floor, FloorPuzzle } from '../../../src/overworld/dungeon/floor';
import { PuzzleTheme } from '../../../src/overworld/dungeon/puzzles';
import { corridorFixture, ladderFixture } from '../../dungeon/fixture-floors';

/**
 * A floor read as the board's own terrain and landmarks, and the canvas
 * over it that draws what the board cannot, against a context that
 * writes down what it was asked to draw
 */

/** A tile value no theme has, so no painter ever claims it */
// oxlint-disable-next-line typescript/no-unsafe-type-assertion
const UNPAINTED = 255 as FloorTile;

const WIDTH = 960;
const HEIGHT = 560;

function createRun(kind: DungeonKind): DungeonRunRecord {
  return {
    id: 'run',
    ref: { kind, key: `1:${kind}:0:0,0:0`, cell: 0, windowAt: 0 },
    floor: 0,
    status: 'active',
    party: ['a'],
    partner: null,
    seedKey: 'seed',
    startedAt: 0,
    updatedAt: 0,
    beaten: [],
  };
}

function createWalk(floor: Floor, change: Partial<DungeonWalk> = {}): DungeonWalk {
  return {
    ...createFloorWalk(floor),
    run: createRun(DungeonKind.EliteFour),
    beaten: new Set(),
    claimed: new Set(),
    engaged: new Set(),
    fighting: null,
    fieldMoves: new Set(),
    ...change,
  };
}

/**
 * The board's own answers for a floor on a canvas this size, as the chunk
 * view hands them up: a rock cell stands a terrace up when laid back, and
 * the light is `light` everywhere
 */
function placeOnBoard(board: FloorBoard, light = 1): OverlayPlacer & { lifted: number[] } {
  setBoardScreen(WIDTH, HEIGHT);

  const picture = fitPicture(WIDTH, HEIGHT);
  const toCanvas = (point: { x: number; y: number }): { x: number; y: number } => ({
    x: picture.x + point.x * picture.width,
    y: picture.y + point.y * picture.height,
  });
  const liftOf = (cell: number): number => {
    const square = boardCellOf(cell);

    return boardView().mode === '2d' ? 0 : board.ground.level(square.x, square.y) * TERRACE_LIFT;
  };
  const lifted: number[] = [];

  return {
    lifted,
    spotOf: (cell) => toCanvas(projectBoardCell(boardCellOf(cell), 0, liftOf(cell))),
    quadOf: (cell) => {
      if (liftOf(cell) > 0) {
        lifted.push(cell);
      }

      const corners: { x: number; y: number }[] = [];

      for (const corner of projectBoardCellQuad(boardCellOf(cell), 0, liftOf(cell))) {
        corners.push(toCanvas(corner));
      }
      return corners;
    },
    lightAt: () => light,
  };
}

interface Drawn {
  fills: string[];
  /** The filter each fill was drawn through */
  filters: string[];
  lines: number;
  texts: string[];
  /** The corners each painter was handed */
  quads: { x: number; y: number }[][];
}

/** A context that writes down its fills, its lines and its words */
function createPen(drawn: Drawn): CanvasRenderingContext2D {
  const context = {
    filter: 'none',
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    font: '',
    textAlign: 'start',
    textBaseline: 'alphabetic',
    save: () => {},
    restore: () => {},
    beginPath: () => {},
    moveTo: () => {},
    lineTo: () => {
      drawn.lines += 1;
    },
    closePath: () => {},
    roundRect: () => {},
    fill: () => {
      drawn.fills.push(context.fillStyle);
      drawn.filters.push(context.filter);
    },
    stroke: () => {},
    fillText: (text: string) => {
      drawn.texts.push(text);
    },
  };

  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  return context as unknown as CanvasRenderingContext2D;
}

function paint(walk: DungeonWalk, calling: string | null = null, light = 1): Drawn {
  const drawn: Drawn = { fills: [], filters: [], lines: 0, texts: [], quads: [] };
  const board = readFloorBoard(walk, getFloorLook(walk.run.ref.kind, walk.floor));

  paintOverlay(createPen(drawn), {
    walk,
    board,
    placer: placeOnBoard(board, light),
    calling,
    clock: 0,
  });
  return drawn;
}

afterEach(() => {
  setBoardFlat(false);
});

const FIXTURES: [name: string, floor: () => Floor][] = [
  ['ladder', ladderFixture],
  ['corridor', corridorFixture],
];

const MODES: [name: string, flat: boolean][] = [
  ['laid back', false],
  ['flat', true],
];

describe('the floor as the board draws it', () => {
  for (const [name, fixture] of FIXTURES) {
    it(`reads the ${name} floor as cave ground and raised rock round the player`, () => {
      const floor = fixture();
      const walk = createWalk(floor);
      const board = readFloorBoard(walk, getFloorLook(DungeonKind.EliteFour, floor));
      const atX = floor.entry % floor.width;
      const atY = Math.floor(floor.entry / floor.width);

      expect(board.at).toEqual([board.place + atX, atY]);
      expect(board.origin).toEqual([board.place + atX - BOARD_CENTER, atY - BOARD_CENTER]);

      // The player's own cell is floor, level with the ground; off the grid is a raised wall
      const { ground } = board;

      expect(ground.role(BOARD_CENTER, BOARD_CENTER)).toBe('ground');
      expect(ground.level(BOARD_CENTER, BOARD_CENTER)).toBe(0);
      expect(ground.role(-ground.margin, -ground.margin)).toBe('wall');
      expect(ground.level(-ground.margin, -ground.margin)).toBe(1);
      expect(ground.bare?.(-ground.margin, -ground.margin)).toBe(true);
      // Every cell of the floor reads as the floor says, rock as wall
      for (let y = 0; y < floor.height; y++) {
        for (let x = 0; x < floor.width; x++) {
          const wall = floor.tiles[y * floor.width + x] === 0;

          expect(ground.role(x - board.origin[0] + board.place, y - board.origin[1])).toBe(
            wall ? 'wall' : 'ground',
          );
        }
      }

      // The stairs are marks in the ground and the wall, not a landmark, and every foe a trainer facing its own way
      expect([...board.landmarks.values()]).not.toContain(Landmark.CaveMouth);
      for (const foe of floor.foes) {
        const seat = board.foes.get(foe.id);

        expect(seat).toBeDefined();
        expect(board.landmarks.get(seat ?? -1)).toBe(Landmark.Trainer);
        expect(board.coats.get(seat ?? -1)).toBe(getFoeSheet(DungeonKind.EliteFour, floor, foe));
      }
    });
  }

  it('faces a foe the way the floor says, and leaves a beaten one out', () => {
    const floor = corridorFixture();
    const [foe] = floor.foes;
    const board = readFloorBoard(createWalk(floor), getFloorLook(DungeonKind.EliteFour, floor));

    // Facing west down the corridor
    expect(board.facings.get(board.foes.get(foe.id) ?? -1)).toBe(SPRITE_DIRECTIONS.indexOf('Left'));

    const beaten = readFloorBoard(
      createWalk(floor, { beaten: new Set([foe.id]) }),
      getFloorLook(DungeonKind.EliteFour, floor),
    );

    expect(beaten.foes.has(foe.id)).toBe(false);
    expect([...beaten.landmarks.values()]).not.toContain(Landmark.Trainer);
  });

  it('lays each floor on cells of its own, away from the world and from other floors', () => {
    const look = getFloorLook(DungeonKind.EliteFour, ladderFixture());
    const ladder = readFloorBoard(createWalk(ladderFixture()), look);
    // Both fixtures are floor 0 of seed `fixture`, so the corridor is given an id of its own
    const corridor = readFloorBoard(createWalk({ ...corridorFixture(), id: 'other:0' }), look);

    expect(ladder.place).toBeLessThan(-1_000_000);
    expect(ladder.place).not.toBe(corridor.place);
    expect(readFloorBoard(createWalk(ladderFixture()), look).place).toBe(ladder.place);
  });

  it('empties a stash once it is had', () => {
    const floor = corridorFixture();
    const [stash] = floor.stashes;
    const look = getFloorLook(DungeonKind.EliteFour, floor);
    const fresh = readFloorBoard(createWalk(floor), look);
    const had = readFloorBoard(createWalk(floor, { claimed: new Set([stash.id]) }), look);

    expect([...fresh.landmarks.values()]).toContain(Landmark.ItemCache);
    expect(fresh.dug.size).toBe(0);
    expect(had.dug.size).toBe(1);
  });

  it('dims a floor to the mockup past its lamp, and cuts a dark room to two cells', () => {
    const floor = corridorFixture();
    const plain = getFloorLook(DungeonKind.EliteFour, floor);

    expect(plain.light).toBe(7.5);
    expect(plain.dim).toBeCloseTo(0.28, 6);

    const [room] = floor.rooms;
    const dark = getFloorLook(DungeonKind.Lair, {
      ...floor,
      puzzles: [
        {
          room: room.id,
          theme: PuzzleTheme.Dark,
          gate: false,
          // oxlint-disable-next-line typescript/no-unsafe-type-assertion
          built: {} as FloorPuzzle['built'],
          solved: () => false,
        },
      ],
    });

    expect(dark.light).toBe(2);
    expect(dark.dim).toBeLessThan(plain.dim);
  });

  it('paves a hideout in dark cobbles inside stone, and keeps a lair in the volcano', () => {
    const floor = corridorFixture();
    const hideout = readFloorBoard(createWalk(floor), getFloorLook(DungeonKind.Hideout, floor));
    const lair = readFloorBoard(createWalk(floor), getFloorLook(DungeonKind.Lair, floor));

    expect(hideout.ground.road(BOARD_CENTER, BOARD_CENTER)).toBe(true);
    expect(hideout.ground.biome(BOARD_CENTER, BOARD_CENTER)).toBe(Biome.Volcano);
    expect(hideout.ground.biome(-4, -4)).toBe(Biome.Mountain);
    expect(lair.ground.road(BOARD_CENTER, BOARD_CENTER)).toBe(false);
    expect(lair.ground.biome(-4, -4)).toBe(Biome.Volcano);
  });
});

describe("a board's own framing", () => {
  it('frames one board close without changing how any other board is framed', () => {
    const own = viewFor(WIDTH, HEIGHT);
    const framed = viewFor(WIDTH, HEIGHT, FLOOR_FRAMING);

    // Closer: fewer board widths across the picture
    expect(framed).not.toBe(own);
    expect(framed.span).toBeLessThan(own.span);
    // The same framing is the same view, so a frame-to-frame check sees no change
    expect(viewFor(WIDTH, HEIGHT, FLOOR_FRAMING)).toBe(framed);

    // A board naming its screen with a framing leaves the next board's own
    setBoardScreen(WIDTH, HEIGHT, FLOOR_FRAMING);
    expect(boardView()).toBe(framed);
    setBoardScreen(WIDTH, HEIGHT);
    expect(boardView()).toBe(own);
    expect(fitPicture(WIDTH, HEIGHT, FLOOR_FRAMING)).not.toEqual(fitPicture(WIDTH, HEIGHT));
  });

  it('leaves a phone its own close framing', () => {
    expect(viewFor(390, 720, FLOOR_FRAMING)).toBe(viewFor(390, 720));
  });
});

describe('the canvas over the floor', () => {
  for (const [mode, flat] of MODES) {
    it(`hands a painter beside raised rock its own flat quad ${mode}`, () => {
      setBoardFlat(flat);

      const quads: { x: number; y: number }[][] = [];

      registerPainter(FloorTile.Ice, (_target, at) => {
        quads.push(at.corners);
      });

      // The first room's top left corner: rock above it and to its left
      const floor = corridorFixture();
      const tiles = new Uint8Array(floor.tiles);

      tiles[2 * 20 + 2] = FloorTile.Ice;

      const walk = createWalk({ ...floor, tiles });
      const board = readFloorBoard(walk, getFloorLook(DungeonKind.EliteFour, floor));
      const placer = placeOnBoard(board);
      const seat = (2 - board.origin[1]) * BOARD_CELLS + (2 - board.origin[0] + board.place);

      paint(walk);

      // Its own ground quad, on the floor's level, whatever its rock neighbours stand at
      expect(quads).toHaveLength(1);
      const own: { x: number; y: number; scale: number }[] = [];

      for (const corner of placer.quadOf(seat)) {
        own.push({ ...corner, scale: 1 });
      }
      expect(quads[0]).toEqual(own);
      // Laid back, the rock beside it really is lifted, so a quad read off neighbours would skew
      expect(board.ground.level((seat % BOARD_CELLS) - 1, Math.floor(seat / BOARD_CELLS))).toBe(1);
    });
  }

  it('draws the painters and the mark through the light at their cell', () => {
    const floor = corridorFixture();
    const tiles = new Uint8Array(floor.tiles);

    tiles[4 * 20 + 4] = UNPAINTED;

    const lit = paint(createWalk({ ...floor, tiles }), floor.foes[0].id, 1);
    const dim = paint(createWalk({ ...floor, tiles }), floor.foes[0].id, 0.28);

    expect(new Set(lit.filters)).toEqual(new Set(['none']));
    expect(new Set(dim.filters)).toEqual(new Set(['brightness(0.280)']));
  });

  it('draws a tile nobody paints as the crossed magenta square', () => {
    expect(getPainter(UNPAINTED)).toBe(paintUnknownTile);

    const floor = corridorFixture();
    const tiles = new Uint8Array(floor.tiles);

    tiles[4 * 20 + 4] = UNPAINTED;

    const plain = paint(createWalk(floor));
    const marked = paint(createWalk({ ...floor, tiles }));

    // The square filled magenta, then crossed corner to corner
    expect(plain.fills).toEqual([]);
    expect(marked.fills).toEqual(['rgba(214, 51, 160, 0.55)']);
    expect(marked.lines).toBe(3 + 2);
  });

  it('asks a registered painter for its tile, with the cell and its quad', () => {
    const asked: number[] = [];

    registerPainter(FloorTile.Pad, (_target, at) => {
      asked.push(at.cell);
      expect(at.corners).toHaveLength(4);
      expect(at.tile).toBe(FloorTile.Pad);
    });

    const floor = corridorFixture();
    const tiles = new Uint8Array(floor.tiles);

    tiles[4 * 20 + 6] = FloorTile.Pad;
    paint(createWalk({ ...floor, tiles }));

    expect(asked).toEqual([4 * 20 + 6]);
  });

  it('marks a calling foe, and nobody else', () => {
    const floor = corridorFixture();

    expect(paint(createWalk(floor)).texts).toEqual([]);
    expect(paint(createWalk(floor), floor.foes[0].id).texts).toEqual(['!']);
  });
});
