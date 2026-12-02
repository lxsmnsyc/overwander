import { describe, expect, it, vi } from 'vitest';
import {
  type GateBox,
  gateParts,
  getBeamPulse,
  getEmblemBob,
  getRayTurn,
} from '../../src/canvas/gate/parts';
import {
  GateState,
  GateStyle,
  getGateStyle,
  getGateStyles,
  registerGateStyle,
} from '../../src/canvas/gate/registry';
import registerDemoGateStyles from '../../src/canvas/gate/demo-styles';
import { SPRITE_TICK } from '../../src/canvas/sprites/sheet';
import { AdditiveBlending, type Mesh, type MeshBasicMaterial, Scene } from 'three';
import createGateMeshes, { EMBLEM_LIFT, GATE_LIGHT } from '../../src/canvas/three/gate-mesh';

const STATES = [GateState.Open, GateState.Cleared, GateState.Locked];
const GREY = '#9a9a9a';

/** Half a cell, the tile's own edge, and a hair for the trim standing proud */
const EDGE = 0.5 + 0.01;

/**
 * How far the emblem may reach from the middle. It is wider than the tile on
 * purpose, so its symbol reads at the board's own zoom, and it hangs above
 * the frame where it covers nothing of the gate
 */
const EMBLEM_EDGE = 0.66;

function insideTile(box: GateBox): boolean {
  return box.x0 >= -EDGE && box.x1 <= EDGE && box.z0 >= -EDGE && box.z1 <= EDGE && box.y0 >= 0;
}

// Registered as the file loads, so the cases below can be written per registered style
registerDemoGateStyles();

describe('gateParts', () => {
  it('has the first two styles registered', () => {
    expect(getGateStyles()).toEqual([GateStyle.LeagueGate, GateStyle.LegendaryLair]);
  });

  for (const style of getGateStyles()) {
    for (const state of STATES) {
      it(`builds style ${style} in state ${state}`, () => {
        const parts = gateParts(style, state);
        const look = getGateStyle(style);

        // The dais, the stairwell and its steps, four pillars, the lintel and the emblem
        expect(parts.dais).toHaveLength(2);
        expect(parts.stairwell.steps).toHaveLength(4);
        expect(parts.stairwell.bottom).toBeLessThan(parts.stairwell.top);
        expect(parts.pillars).toHaveLength(4);
        expect(parts.lintel).toHaveLength(4);
        expect(parts.caps).toHaveLength(4);
        expect(parts.emblem.size).toBeGreaterThan(0);

        // Every cap sits on its pillar's top, in the style's own shape
        for (const [index, cap] of parts.caps.entries()) {
          const pillar = parts.pillars[index];

          expect(cap.y).toBe(pillar.y1);
          expect(cap.x).toBeCloseTo((pillar.x0 + pillar.x1) / 2);
          expect(cap.z).toBeCloseTo((pillar.z0 + pillar.z1) / 2);
          expect(cap.cap).toBe(look.caps);
        }

        // Nothing reaches past one tile, caps and emblem included, only upward
        const boxes = [
          ...parts.dais,
          ...parts.pillars,
          ...parts.lintel,
          ...parts.stairwell.steps,
          ...parts.bands.map((band) => band.box),
        ];

        for (const box of boxes) {
          expect(insideTile(box)).toBe(true);
        }
        for (const cap of parts.caps) {
          let widest = 0;

          for (const [, radius] of cap.cap.rings) {
            widest = Math.max(widest, radius);
          }
          expect(Math.abs(cap.x) + widest).toBeLessThanOrEqual(EDGE);
          expect(Math.abs(cap.z) + widest).toBeLessThanOrEqual(EDGE);
        }
        expect(Math.abs(parts.emblem.x) + parts.emblem.size / 2).toBeLessThanOrEqual(EMBLEM_EDGE);
        expect(Math.abs(parts.emblem.z) + parts.emblem.size / 2).toBeLessThanOrEqual(EMBLEM_EDGE);

        // The emblem hangs above the lintel frame
        expect(parts.emblem.y - parts.emblem.size / 2).toBeGreaterThan(parts.lintel[0].y0);
      });
    }

    it(`greys style ${style} when cleared and puts the beam out`, () => {
      const parts = gateParts(style, GateState.Cleared);

      expect(parts.emblem.grey).toBe(true);
      expect(parts.emblem.glow).toBeNull();
      expect(parts.emblem.art).toBe('style');
      expect(parts.beam).toBeNull();
      for (const cap of parts.caps) {
        expect(cap.colour).toBe(GREY);
      }
    });

    it(`locks style ${style} behind a padlock with no beam`, () => {
      const parts = gateParts(style, GateState.Locked);

      expect(parts.emblem.art).toBe('padlock');
      expect(parts.emblem.grey).toBe(false);
      expect(parts.beam).toBeNull();
    });

    it(`lights style ${style} when open`, () => {
      const parts = gateParts(style, GateState.Open);
      const look = getGateStyle(style);

      expect(parts.emblem.art).toBe('style');
      expect(parts.emblem.grey).toBe(false);
      expect(parts.emblem.glow).not.toBeNull();
      expect(parts.trim).toBe(look.trim);
      for (const cap of parts.caps) {
        expect(cap.colour).toBe(look.caps.colour);
      }
      expect(parts.beam).not.toBeNull();
      expect(parts.beam?.bottom).toBe(parts.stairwell.top);
      expect(parts.beam?.top).toBeLessThan(parts.emblem.y);
    });
  }

  it('throws for a style registered twice', () => {
    const look = getGateStyle(GateStyle.LeagueGate);

    expect(() => {
      registerGateStyle(GateStyle.LeagueGate, look);
    }).toThrow();
  });

  it('keeps a style a kind registered first', async () => {
    // A fresh registry, where a kind registers before the demo does
    vi.resetModules();
    const registry = await import('../../src/canvas/gate/registry');
    const demo = await import('../../src/canvas/gate/demo-styles');
    const look = {
      trim: '#123456',
      caps: registry.createOrbCap('#654321'),
      emblem: (): void => {
        // Draws nothing: only its identity is checked
      },
    };

    registry.registerGateStyle(GateStyle.LegendaryLair, look);
    demo.default();
    expect(registry.getGateStyle(GateStyle.LegendaryLair)).toBe(look);
    expect(registry.getGateStyles()).toHaveLength(2);
  });
});

describe('getBeamPulse', () => {
  it('holds each step for two sprite ticks', () => {
    for (let step = 0; step < 30; step += 1) {
      const start = step * SPRITE_TICK * 2;

      expect(getBeamPulse(start + 1)).toBe(getBeamPulse(start + SPRITE_TICK * 2 - 1));
    }
  });

  it('stays between 0.7 and 1', () => {
    for (let clock = 0; clock < 5000; clock += 7) {
      const pulse = getBeamPulse(clock);

      expect(pulse).toBeGreaterThanOrEqual(0.7);
      expect(pulse).toBeLessThanOrEqual(1);
    }
  });
});

describe('the emblem floating and its rays turning', () => {
  it('bobs on the beam pulse steps and stays within a few hundredths of a cell', () => {
    for (let step = 0; step < 30; step += 1) {
      const start = step * SPRITE_TICK * 2;

      expect(getEmblemBob(start + 1)).toBe(getEmblemBob(start + SPRITE_TICK * 2 - 1));
    }
    for (let clock = 0; clock < 5000; clock += 7) {
      expect(Math.abs(getEmblemBob(clock))).toBeLessThanOrEqual(0.06);
    }
  });

  it('turns the rays on, never back, a step at a time', () => {
    let last = getRayTurn(0);

    for (let step = 1; step < 60; step += 1) {
      const turn = getRayTurn(step * SPRITE_TICK * 2 + 1);

      expect(turn).toBeGreaterThan(last);
      last = turn;
    }
  });
});

describe('the gate in the scene at night', () => {
  /** A canvas that takes every call and draws nothing, for the medallion and the light */
  function createBlank(): unknown {
    const paint = {
      clearRect() {},
      fillRect() {},
      drawImage() {},
      save() {},
      restore() {},
      scale() {},
      translate() {},
      stroke() {},
      createRadialGradient: () => ({ addColorStop() {} }),
      beginPath() {},
      moveTo() {},
      arc() {},
      closePath() {},
      fill() {},
      getImageData: (_x: number, _y: number, width: number, height: number) => ({
        data: new Uint8ClampedArray(width * height * 4),
      }),
      putImageData() {},
    };

    return { width: 0, height: 0, getContext: () => paint };
  }

  /** The lifted emblems standing in the scene, by whether they are shown */
  function findLifts(scene: Scene): Mesh[] {
    const found: Mesh[] = [];

    scene.traverse((part) => {
      if (part.name === EMBLEM_LIFT) {
        // oxlint-disable-next-line typescript/no-unsafe-type-assertion
        found.push(part as Mesh);
      }
    });
    return found;
  }

  it('lifts an open emblem over the night by its fade, and leaves cleared and locked ones dark', () => {
    vi.stubGlobal('document', { createElement: createBlank });
    vi.stubGlobal(
      'Path2D',
      class {
        constructor(readonly path: string) {}
      },
    );

    const scene = new Scene();
    const meshes = createGateMeshes(scene);
    const style = getGateStyles()[0];
    const at = { x: 0, y: 0, z: 0, style, light: null };

    meshes.place(
      [
        { ...at, state: GateState.Open, alpha: 0.5, lift: 0.8 },
        { ...at, state: GateState.Cleared, alpha: 1, lift: 0.8 },
        { ...at, state: GateState.Locked, alpha: 1, lift: 0.8 },
      ],
      { yaw: 0, lean: Math.PI / 3 },
      0,
    );

    // Only the open gate has one, drawn at the lift times its fade
    const lifts = findLifts(scene);

    expect(lifts).toHaveLength(1);
    expect(lifts[0].visible).toBe(true);
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    expect((lifts[0].material as MeshBasicMaterial).opacity).toBeCloseTo(0.4);
    expect(lifts[0].renderOrder).toBeGreaterThan(3);

    // Only the open gate throws light: rays, a halo and a pool, drawn after the glass and before the lift
    const lights: Mesh[] = [];

    scene.traverse((part) => {
      if (part.name === GATE_LIGHT) {
        // oxlint-disable-next-line typescript/no-unsafe-type-assertion
        lights.push(part as Mesh);
      }
    });
    expect(lights).toHaveLength(3);
    for (const light of lights) {
      expect(light.renderOrder).toBeGreaterThan(3);
      expect(light.renderOrder).toBeLessThan(lifts[0].renderOrder);
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion
      expect((light.material as MeshBasicMaterial).blending).toBe(AdditiveBlending);
    }

    // By day there is nothing to lift it over
    meshes.place(
      [{ ...at, state: GateState.Open, alpha: 1, lift: 0 }],
      { yaw: 0, lean: Math.PI / 3 },
      0,
    );
    expect(findLifts(scene)[0].visible).toBe(false);

    meshes.dispose();
    vi.unstubAllGlobals();
  });
});
