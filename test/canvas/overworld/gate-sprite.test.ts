import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type * as GateSprite from '../../../src/canvas/overworld/gate-sprite';
import {
  type GateView,
  getEmblemRect,
  measureGate,
  paintGate,
} from '../../../src/canvas/overworld/gate-sprite';
import {
  GATE_REACH,
  GATE_SPAN,
  gateParts,
  getBeamPulse,
  getRayTurn,
} from '../../../src/canvas/gate/parts';
import { GateState, type GateStyle, getGateStyles } from '../../../src/canvas/gate/registry';
import registerDemoGateStyles from '../../../src/canvas/gate/demo-styles';
import { EMBLEM_PATHS } from '../../../src/canvas/gate/emblems';
import type { Painter } from '../../../src/canvas/gl/quad-batch';
import { SPRITE_TICK } from '../../../src/canvas/sprites/sheet';

/**
 * The gate on the canvas fallback, painted into a context that records
 * every call: which colours fill which shapes, where pictures are drawn and
 * how they are composited.
 */

interface Fill {
  style: unknown;
  points: { x: number; y: number }[];
  composite: string;
}

interface Recorder {
  fills: Fill[];
  rects: { style: unknown; x: number; y: number }[];
  images: { x: number; y: number; width: number; height: number; alpha: number }[];
  gradients: number;
  greyed: boolean;
  /** The turn each picture was drawn at, in radians */
  turns: number[];
  /** Each icon path stroked, and in what */
  strokes: { style: unknown; path: string }[];
}

/** A 2D context that keeps what it was asked to paint */
function createRecorder(): { context: CanvasRenderingContext2D; record: Recorder } {
  const record: Recorder = {
    fills: [],
    rects: [],
    images: [],
    gradients: 0,
    turns: [],
    greyed: false,
    strokes: [],
  };
  let path: { x: number; y: number }[] = [];
  const stack: { composite: string; style: unknown; alpha: number }[] = [];
  const state = { composite: 'source-over', style: '' as unknown, alpha: 1 };
  const context = {
    imageSmoothingEnabled: true,
    strokeStyle: '' as unknown,
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    scale() {},
    translate() {},
    stroke(drawn: { path: string }) {
      record.strokes.push({ style: context.strokeStyle, path: drawn.path });
    },
    get globalAlpha() {
      return state.alpha;
    },
    set globalAlpha(alpha: number) {
      state.alpha = alpha;
    },
    get fillStyle() {
      return state.style;
    },
    set fillStyle(style: unknown) {
      state.style = style;
    },
    get globalCompositeOperation() {
      return state.composite;
    },
    set globalCompositeOperation(composite: string) {
      state.composite = composite;
    },
    save() {
      stack.push({ ...state });
    },
    restore() {
      Object.assign(state, stack.pop());
    },
    beginPath() {
      path = [];
    },
    moveTo(x: number, y: number) {
      path.push({ x, y });
    },
    lineTo(x: number, y: number) {
      path.push({ x, y });
    },
    closePath() {},
    clip() {},
    fill() {
      record.fills.push({ style: state.style, points: path, composite: state.composite });
    },
    fillRect(x: number, y: number) {
      record.rects.push({ style: state.style, x, y });
    },
    clearRect() {},
    setTransform() {},
    createPattern: () => ({ setTransform() {} }),
    createRadialGradient: () => ({ addColorStop() {} }),
    arc() {},
    rotate(turn: number) {
      record.turns.push(turn);
    },
    createLinearGradient: () => {
      record.gradients += 1;
      return { addColorStop() {} };
    },
    // Where a picture lands, whether it is given as a place, a box, or a cut and a box
    drawImage(_image: unknown, ...at: number[]) {
      if (at.length < 4) {
        return;
      }
      const [x, y, width, height] = at.length === 8 ? at.slice(4) : at;

      record.images.push({ x, y, width, height, alpha: state.alpha });
    },
    getImageData: (_x: number, _y: number, width: number, height: number) => ({
      data: new Uint8ClampedArray(width * height * 4),
    }),
    putImageData() {
      record.greyed = true;
    },
  };

  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  return { context: context as unknown as CanvasRenderingContext2D, record };
}

/** Every canvas the sprite makes for itself, in the order made, so the medallions can be read */
const made: { canvas: { width: number; height: number }; record: Recorder }[] = [];

beforeAll(() => {
  // A path that only remembers its data, so the strokes can be read
  vi.stubGlobal(
    'Path2D',
    class {
      constructor(readonly path: string) {}
    },
  );
  vi.stubGlobal('document', {
    createElement: () => {
      const { context, record } = createRecorder();
      const canvas = { width: 0, height: 0, getContext: () => context };

      made.push({ canvas, record });
      return canvas;
    },
  });
});

afterAll(() => {
  vi.unstubAllGlobals();
});

registerDemoGateStyles();

/**
 * The sprite module loaded afresh, with nothing cached and nothing made yet,
 * so what a case counts is what it painted alone
 */
async function loadFresh(): Promise<typeof GateSprite> {
  vi.resetModules();

  const demo = await import('../../../src/canvas/gate/demo-styles');

  demo.default();

  const sprite = await import('../../../src/canvas/overworld/gate-sprite');

  made.length = 0;
  return sprite;
}

const STATES = [GateState.Open, GateState.Cleared, GateState.Locked];

/** One cell is this many pixels across, laid back to half as deep, and a height drawn at half */
const CELL = 40;
const MIDDLE = 200;

/** A plain laid-back board turned by `yaw`, or the flat one from straight above */
function createView(yaw: number, flat: boolean, clock = 0, cell = CELL): GateView {
  return {
    project: (x, z, y) => {
      const across = x * Math.cos(yaw) - z * Math.sin(yaw);
      const toward = x * Math.sin(yaw) + z * Math.cos(yaw);

      return flat
        ? { x: MIDDLE + across * cell, y: MIDDLE + toward * cell }
        : { x: MIDDLE + across * cell, y: MIDDLE + toward * cell * 0.5 - y * cell * 0.5 };
    },
    cell,
    yaw,
    flat,
    clock,
  };
}

const VIEWS: [string, GateView][] = [
  ['laid back', createView(0, false)],
  ['laid back, turned', createView(Math.PI / 4, false)],
  ['laid back, turned round', createView(Math.PI, false)],
  ['flat', createView(0, true)],
];

function paint(
  style: GateStyle,
  state: GateState,
  view: GateView,
  painter: typeof paintGate = paintGate,
): Recorder {
  const { context, record } = createRecorder();

  painter(context, { style, state }, view);
  return record;
}

/** Whether a fill is the shadow on the ground, which is the one thing reaching past the tile */
function isShadow(fill: Fill): boolean {
  return typeof fill.style === 'string' && fill.style.startsWith('rgba(0, 0, 0');
}

/** How many fills are a plain grey, red, green and blue all alike */
function countGreys(record: Recorder): number {
  let greys = 0;

  for (const fill of record.fills) {
    if (typeof fill.style !== 'string' || !fill.style.startsWith('#')) {
      continue;
    }
    const value = Number.parseInt(fill.style.slice(1), 16);
    const red = (value >> 16) & 0xff;

    if (red === ((value >> 8) & 0xff) && red === (value & 0xff)) {
      greys += 1;
    }
  }
  return greys;
}

/** How many fills add light rather than paint */
function countLit(record: Recorder): number {
  let lit = 0;

  for (const fill of record.fills) {
    if (fill.composite === 'lighter') {
      lit += 1;
    }
  }
  return lit;
}

/** Whether a recorder stroked the padlock icon */
function hasPadlock(record: Recorder): boolean {
  for (const stroke of record.strokes) {
    if (EMBLEM_PATHS.padlock.includes(stroke.path)) {
      return true;
    }
  }
  return false;
}

describe('the gate on the canvas board', () => {
  for (const style of getGateStyles()) {
    for (const state of STATES) {
      for (const [name, view] of VIEWS) {
        it(`paints style ${style} in state ${state}, ${name}`, () => {
          const record = paint(style, state, view);

          // Something of the stone, and the emblem's medallion over it
          expect(record.fills.length).toBeGreaterThan(5);
          expect(record.images).toHaveLength(1);
        });
      }
    }
  }

  it('paints the cleared gate grey, with no beam', async () => {
    const sprite = await loadFresh();

    for (const style of getGateStyles()) {
      const record = paint(style, GateState.Cleared, createView(0, false), sprite.paintGate);

      // No light is added, and no beam's fade is made
      expect(record.gradients).toBe(0);
      expect(countLit(record)).toBe(0);

      // The caps are greys, whatever their shade
      expect(gateParts(style, GateState.Cleared).caps[0].colour).toBe('#9a9a9a');
      expect(countGreys(record)).toBeGreaterThan(0);
    }

    // One medallion painted per style, each turned to greys
    let greyed = 0;

    for (const one of made) {
      if (one.record.greyed) {
        greyed += 1;
      }
    }
    expect(greyed).toBe(getGateStyles().length);
  });

  it('paints the open gate in colour, with a beam and its pool', async () => {
    const sprite = await loadFresh();

    for (const style of getGateStyles()) {
      const record = paint(style, GateState.Open, createView(0, false), sprite.paintGate);

      expect(countGreys(record)).toBe(0);
      expect(record.gradients).toBe(1);
      expect(countLit(record)).toBeGreaterThan(1);

      // Seen from straight above, the beam is a line and is left to its pool
      const flat = paint(style, GateState.Open, createView(0, true), sprite.paintGate);

      expect(flat.gradients).toBe(0);
      expect(countLit(flat)).toBeGreaterThan(0);
    }
    for (const one of made) {
      expect(one.record.greyed).toBe(false);
      expect(hasPadlock(one.record)).toBe(false);
    }
  });

  it('paints a padlock on the locked gate', async () => {
    const sprite = await loadFresh();

    for (const style of getGateStyles()) {
      paint(style, GateState.Locked, createView(0, false), sprite.paintGate);
    }

    // The padlock in the one medallion painted for each locked style
    let locks = 0;

    for (const one of made) {
      if (hasPadlock(one.record)) {
        locks += 1;
      }
    }
    expect(locks).toBe(getGateStyles().length);
  });

  for (const [name, view] of VIEWS) {
    it(`stays inside its tile and the pillars' height, ${name}`, () => {
      for (const style of getGateStyles()) {
        for (const state of STATES) {
          const record = paint(style, state, view);
          const parts = gateParts(style, state);
          let top = 0;

          for (const cap of parts.caps) {
            for (const [height] of cap.cap.rings) {
              top = Math.max(top, cap.y + height);
            }
          }

          // The column over the tile, its corners put through the same view
          let left = Infinity;
          let right = -Infinity;
          let high = Infinity;
          let low = -Infinity;

          for (const x of [-0.5, 0.5]) {
            for (const z of [-0.5, 0.5]) {
              for (const corner of [view.project(x, z, 0), view.project(x, z, top)]) {
                left = Math.min(left, corner.x - 0.01);
                right = Math.max(right, corner.x + 0.01);
                high = Math.min(high, corner.y - 0.01);
                low = Math.max(low, corner.y + 0.01);
              }
            }
          }

          for (const fill of record.fills) {
            const reach = isShadow(fill) ? (parts.shadow / 0.5) * 1.01 : 1;

            for (const point of fill.points) {
              expect(point.x).toBeGreaterThanOrEqual(MIDDLE - (MIDDLE - left) * reach);
              expect(point.x).toBeLessThanOrEqual(MIDDLE + (right - MIDDLE) * reach);
              expect(point.y).toBeGreaterThanOrEqual(MIDDLE - (MIDDLE - high) * reach);
              expect(point.y).toBeLessThanOrEqual(MIDDLE + (low - MIDDLE) * reach);
            }
          }

          // The emblem hangs over it, as wide as the gate is drawn and no higher than it reaches
          const [emblem] = record.images;
          const rect = getEmblemRect({ style, state }, view);

          expect(emblem.width).toBeCloseTo(GATE_SPAN * CELL);
          expect(emblem.x).toBeCloseTo(rect.left);
          expect(emblem.y).toBeCloseTo(rect.top);
          if (!view.flat) {
            expect(emblem.y).toBeGreaterThanOrEqual(MIDDLE - GATE_REACH * CELL * 0.5 - 0.01);
          }
        }
      }
    });
  }

  it('measures a box round everything it paints', () => {
    const view = createView(Math.PI / 4, false);
    const gate = { style: getGateStyles()[0], state: GateState.Open };
    const box = measureGate(gate, view);
    const record = paint(gate.style, gate.state, view);

    for (const fill of record.fills) {
      for (const point of fill.points) {
        expect(point.x).toBeGreaterThanOrEqual(box.left - 0.01);
        expect(point.x).toBeLessThanOrEqual(box.left + box.width + 0.01);
        expect(point.y).toBeGreaterThanOrEqual(box.top - 0.01);
        expect(point.y).toBeLessThanOrEqual(box.top + box.height + 0.01);
      }
    }
  });
});

describe('the light a lit emblem throws', () => {
  /** A stamped gate in a given state, and what drawing its light did on a plain canvas */
  async function throwLight(state: GateState, clock: number, alpha = 1): Promise<Recorder> {
    const sprite = await loadFresh();
    const stamps = sprite.createGateStamps();
    const gate = { style: getGateStyles()[0], state };
    const stamped = stamps.stamp(
      createRecorder().context,
      null,
      3,
      gate,
      createView(0, false, clock),
      alpha,
      1,
    );
    const { context, record } = createRecorder();

    sprite.drawGateLight(context, null, stamped);
    return record;
  }

  it('is a halo and turning rays added over the board at the beam pulse, round the emblem', async () => {
    const clock = SPRITE_TICK * 6;
    const record = await throwLight(GateState.Open, clock);
    const sprite = await loadFresh();
    const emblem = sprite.getEmblemRect(
      { style: getGateStyles()[0], state: GateState.Open },
      createView(0, false, clock),
    );

    // The rays, then the halo, each wider than the emblem and drawn at the pulse
    expect(record.images).toHaveLength(2);
    expect(record.turns).toEqual([getRayTurn(clock), 0]);
    for (const picture of record.images) {
      expect(picture.width).toBeGreaterThan(emblem.width * 2);
      expect(picture.alpha).toBeGreaterThan(0);
      expect(picture.alpha).toBeLessThanOrEqual(getBeamPulse(clock));
    }
  });

  it('fades with the gate, and is nothing for a cleared or a locked gate', async () => {
    const full = await throwLight(GateState.Open, 0, 1);
    const half = await throwLight(GateState.Open, 0, 0.5);

    expect(half.images[1].alpha).toBeCloseTo(full.images[1].alpha / 2);
    expect((await throwLight(GateState.Cleared, 0)).images).toHaveLength(0);
    expect((await throwLight(GateState.Locked, 0)).images).toHaveLength(0);
  });

  it('goes through the quad batch as screen, so it adds to what the night left', async () => {
    const sprite = await loadFresh();
    const stamps = sprite.createGateStamps();
    const gate = { style: getGateStyles()[0], state: GateState.Open };
    const { context } = createRecorder();
    const stamped = stamps.stamp(context, null, 3, gate, createView(0, false), 1, 1);
    const blends: unknown[] = [];
    const quad = (...args: unknown[]): void => {
      blends.push(args[6]);
    };
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    const batch = { quad } as unknown as Painter;

    sprite.drawGateLight(context, batch, stamped);
    expect(blends).toEqual(['screen', 'screen']);
  });
});

describe('the gate stamped onto the board', () => {
  it('draws the picture at the fade it is given', async () => {
    const sprite = await loadFresh();
    const { context, record } = createRecorder();
    const stamps = sprite.createGateStamps();
    const gate = { style: getGateStyles()[0], state: GateState.Open };
    const stamped = stamps.stamp(context, null, 7, gate, createView(0, false), 0.5, 2);

    expect(record.images).toHaveLength(1);
    expect(record.images[0].alpha).toBe(0.5);
    expect(stamped.alpha).toBe(0.5);
    expect(stamped.index).toBe(7);
    expect(stamped.emblem).toEqual(sprite.getEmblemRect(gate, createView(0, false)));
  });

  it('paints a still gate once, and an open one again on each step of its beam', async () => {
    const sprite = await loadFresh();
    const { context } = createRecorder();
    const stamps = sprite.createGateStamps();
    const locked = { style: getGateStyles()[0], state: GateState.Locked };
    const open = { style: getGateStyles()[0], state: GateState.Open };

    // The first canvas made is each gate's own picture
    stamps.stamp(context, null, 1, locked, createView(0, false, 0), 1, 1);
    const lockedPicture = made[0].record;
    const lockedFills = lockedPicture.fills.length;

    stamps.stamp(context, null, 1, locked, createView(0, false, 10_000), 1, 1);
    expect(lockedPicture.fills.length).toBe(lockedFills);

    const before = made.length;

    stamps.stamp(context, null, 2, open, createView(0, false, 0), 1, 1);
    const openPicture = made[before].record;
    const openFills = openPicture.fills.length;

    // The same step of the pulse is the same picture; the next step is painted again
    stamps.stamp(context, null, 2, open, createView(0, false, 1), 1, 1);
    expect(openPicture.fills.length).toBe(openFills);
    stamps.stamp(context, null, 2, open, createView(0, false, SPRITE_TICK * 6), 1, 1);
    expect(openPicture.fills.length).toBe(openFills * 2);
  });

  it('grows a picture to fit and never shrinks it', async () => {
    const sprite = await loadFresh();
    const { context } = createRecorder();
    const stamps = sprite.createGateStamps();
    const gate = { style: getGateStyles()[0], state: GateState.Cleared };

    stamps.stamp(context, null, 1, gate, createView(0, false, 0, CELL), 1, 1);
    const picture = made[0].canvas;
    const small = { width: picture.width, height: picture.height };

    stamps.stamp(context, null, 1, gate, createView(0, false, 0, CELL * 2), 1, 1);
    const large = { width: picture.width, height: picture.height };

    expect(large.width).toBeGreaterThan(small.width);
    stamps.stamp(context, null, 1, gate, createView(0, false, 0, CELL), 1, 1);
    expect(picture.width).toBe(large.width);
    expect(picture.height).toBe(large.height);
  });

  it('forgets the pictures of gates gone, and makes a new one when one comes back', async () => {
    const sprite = await loadFresh();
    const { context } = createRecorder();
    const stamps = sprite.createGateStamps();
    const gate = { style: getGateStyles()[0], state: GateState.Cleared };

    stamps.stamp(context, null, 1, gate, createView(0, false), 1, 1);
    stamps.stamp(context, null, 2, gate, createView(0, false), 1, 1);

    // Kept, the picture is reused; forgotten, a fresh one is made
    const made1 = made.length;

    stamps.forget(new Set([1]));
    stamps.stamp(context, null, 1, gate, createView(0, false), 1, 1);
    expect(made.length).toBe(made1);
    stamps.stamp(context, null, 2, gate, createView(0, false), 1, 1);
    expect(made.length).toBe(made1 + 1);
  });
});
