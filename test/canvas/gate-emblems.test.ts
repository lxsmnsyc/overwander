import { Scene } from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import registerDemoGateStyles from '../../src/canvas/gate/demo-styles';
import {
  EMBLEM_PATHS,
  EMBLEM_STROKE,
  type EmblemIcon,
  createIconEmblem,
} from '../../src/canvas/gate/emblems';
import { GateState, GateStyle, getGateStyle, getGateStyles } from '../../src/canvas/gate/registry';
import { type GateView, paintGate } from '../../src/canvas/overworld/gate-sprite';
import createGateMeshes from '../../src/canvas/three/gate-mesh';

/**
 * The gate emblems as outline icons: their path data, their two forms, and
 * that both boards stroke them from the one module.
 *
 * Tests run on Node, which has no `Path2D`. The path data is read here with
 * the grammar an SVG path follows, and `Path2D` is stubbed to keep what it
 * is handed, so what each board strokes can be read back.
 */

registerDemoGateStyles();

/** The icon each of the first two styles registers */
const ICONS: [GateStyle, Exclude<EmblemIcon, 'padlock'>][] = [
  [GateStyle.LeagueGate, 'league'],
  [GateStyle.LegendaryLair, 'lair'],
];

/** How many numbers each path command takes */
const ARGUMENTS: Record<string, number> = {
  m: 2,
  l: 2,
  h: 1,
  v: 1,
  c: 6,
  s: 4,
  q: 4,
  t: 2,
  a: 7,
  z: 0,
};

/** Every command and number in path data, or null when something else is in it */
function readPath(data: string): string[] | null {
  const tokens: string[] = [];
  const pattern = /[MmZzLlHhVvCcSsQqTtAa]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?|[\s,]+|./g;

  for (const [token] of data.matchAll(pattern)) {
    if (/^[\s,]+$/.test(token)) {
      continue;
    }
    if (!/^[MmZzLlHhVvCcSsQqTtAa]$/.test(token) && Number.isNaN(Number(token))) {
      return null;
    }
    tokens.push(token);
  }
  return tokens;
}

/**
 * Whether path data follows the SVG path grammar: it opens with a move, each
 * command has whole sets of numbers, and an arc's two flags are 0 or 1
 */
function isPathData(data: string): boolean {
  const tokens = readPath(data);

  if (tokens == null || tokens.length === 0 || !/^[Mm]$/.test(tokens[0])) {
    return false;
  }

  let command = '';
  let numbers: string[] = [];

  function closes(): boolean {
    const wanted = ARGUMENTS[command.toLowerCase()];

    if (wanted === 0) {
      return numbers.length === 0;
    }
    if (numbers.length === 0 || numbers.length % wanted !== 0) {
      return false;
    }
    if (command.toLowerCase() === 'a') {
      for (let at = 0; at < numbers.length; at += 7) {
        if (!['0', '1'].includes(numbers[at + 3]) || !['0', '1'].includes(numbers[at + 4])) {
          return false;
        }
      }
    }
    return true;
  }

  for (const token of tokens) {
    if (/^[A-Za-z]$/.test(token)) {
      if (command !== '' && !closes()) {
        return false;
      }
      command = token;
      numbers = [];
    } else {
      numbers.push(token);
    }
  }
  return closes();
}

/** A context that keeps each stroke's path and colour, and does nothing else */
function createRecorder(): {
  context: CanvasRenderingContext2D;
  strokes: { path: string; style: string; width: number }[];
} {
  const strokes: { path: string; style: string; width: number }[] = [];
  const context = {
    strokeStyle: '',
    fillStyle: '',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    imageSmoothingEnabled: true,
    save() {},
    restore() {},
    scale() {},
    translate() {},
    stroke(drawn: { path: string }) {
      strokes.push({ path: drawn.path, style: context.strokeStyle, width: context.lineWidth });
    },
  };

  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  return { context: context as unknown as CanvasRenderingContext2D, strokes };
}

/** Whether a `#rrggbb` colour has no hue */
function isGrey(colour: string): boolean {
  return colour.slice(1, 3) === colour.slice(3, 5) && colour.slice(3, 5) === colour.slice(5, 7);
}

/** Every path handed to `Path2D` while the stub is in */
let made: string[] = [];

beforeEach(() => {
  made = [];
  vi.stubGlobal(
    'Path2D',
    class {
      constructor(readonly path: string) {
        made.push(path);
      }
    },
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the emblem icons', () => {
  it('has path data for each style and the padlock, in the SVG path grammar', () => {
    for (const icon of ['league', 'lair', 'padlock'] as const) {
      expect(EMBLEM_PATHS[icon].length).toBeGreaterThan(0);
      for (const path of EMBLEM_PATHS[icon]) {
        expect([icon, isPathData(path)]).toEqual([icon, true]);
      }
    }
  });

  it('refuses path data that is not', () => {
    expect(isPathData('M4 4 L')).toBe(false);
    expect(isPathData('L4 4')).toBe(false);
    expect(isPathData('M4 4 a1 1 0 2 1 2 2')).toBe(false);
    expect(isPathData('M4 4 x5')).toBe(false);
  });

  it('gives every style its own icon', () => {
    const seen = new Set<string>();

    for (const [, icon] of ICONS) {
      seen.add(EMBLEM_PATHS[icon].join(' '));
    }
    seen.add(EMBLEM_PATHS.padlock.join(' '));
    expect(seen.size).toBe(ICONS.length + 1);
  });

  it('strokes each style in a normal and a grey form, at one weight', () => {
    for (const [style, icon] of ICONS) {
      const { emblem, trim } = getGateStyle(style);
      const normal = createRecorder();
      const grey = createRecorder();

      emblem(normal.context, 26, trim, false);
      emblem(grey.context, 26, trim, true);

      // The same paths both times, its shadow and then its stroke
      const paths = EMBLEM_PATHS[icon];

      expect(normal.strokes.map((one) => one.path)).toEqual([...paths, ...paths]);
      expect(grey.strokes.map((one) => one.path)).toEqual([...paths, ...paths]);

      // In colour on the trim, all greys once cleared
      expect(normal.strokes.some((one) => !isGrey(one.style))).toBe(true);
      expect(grey.strokes.every((one) => isGrey(one.style))).toBe(true);

      for (const one of [...normal.strokes, ...grey.strokes]) {
        expect(one.width).toBe(EMBLEM_STROKE);
      }
    }
  });

  it('registers the icon painter for each style', () => {
    expect(getGateStyles()).toEqual(ICONS.map(([style]) => style));
    for (const [style, icon] of ICONS) {
      const own = createRecorder();
      const registered = createRecorder();

      createIconEmblem(icon)(own.context, 26, '#000000', false);
      getGateStyle(style).emblem(registered.context, 26, '#000000', false);
      expect(registered.strokes).toEqual(own.strokes);
    }
  });
});

describe('both boards', () => {
  /** A canvas whose context takes every call the medallion makes */
  function createCanvas(): unknown {
    const { context } = createRecorder();
    const paint = Object.assign(context, {
      clearRect() {},
      fillRect() {},
      drawImage() {},
      createRadialGradient: () => ({ addColorStop() {} }),
      arc() {},
      beginPath() {},
      closePath() {},
      moveTo() {},
      fill() {},
      getImageData: (_x: number, _y: number, width: number, height: number) => ({
        data: new Uint8ClampedArray(width * height * 4),
      }),
      putImageData() {},
    });

    return { width: 0, height: 0, getContext: () => paint };
  }

  /** What one board strokes for each style and state, by the paths handed to `Path2D` */
  function expectEveryIcon(): void {
    for (const [, icon] of ICONS) {
      expect(made).toEqual(expect.arrayContaining([...EMBLEM_PATHS[icon]]));
    }
    expect(made).toEqual(expect.arrayContaining([...EMBLEM_PATHS.padlock]));
  }

  it('strokes the icons into the scene medallions', () => {
    vi.stubGlobal('document', { createElement: createCanvas });

    const scene = new Scene();
    const meshes = createGateMeshes(scene);
    const gates = [];

    for (const [style] of ICONS) {
      for (const state of [GateState.Open, GateState.Cleared, GateState.Locked]) {
        gates.push({ x: 0, y: 0, z: 0, style, state, light: null, alpha: 1, lift: 0 });
      }
    }
    meshes.place(gates, { yaw: 0, lean: Math.PI / 3 }, 0);
    expectEveryIcon();
    meshes.dispose();
  });

  it('strokes the icons into the canvas fallback medallions', () => {
    vi.stubGlobal('document', { createElement: createCanvas });

    // No case before this one paints on the fallback, so none of its medallions are kept yet
    const { context } = createRecorder();
    const board = Object.assign(context, {
      beginPath() {},
      moveTo() {},
      lineTo() {},
      closePath() {},
      clip() {},
      fill() {},
      fillRect() {},
      clearRect() {},
      setTransform() {},
      drawImage() {},
      createPattern: () => ({ setTransform() {} }),
      createLinearGradient: () => ({ addColorStop() {} }),
      createRadialGradient: () => ({ addColorStop() {} }),
      globalAlpha: 1,
      globalCompositeOperation: 'source-over',
    });
    const view: GateView = {
      project: (x, z, y) => ({ x: 200 + x * 40, y: 200 + z * 20 - y * 20 }),
      cell: 40,
      yaw: 0,
      flat: false,
      clock: 0,
    };

    for (const [style] of ICONS) {
      for (const state of [GateState.Open, GateState.Cleared, GateState.Locked]) {
        paintGate(board, { style, state }, view);
      }
    }
    expectEveryIcon();
  });
});
