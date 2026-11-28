import { describe, expect, it, vi } from 'vitest';
import { type GateBox, gateParts, getBeamPulse } from '../../src/canvas/gate/parts';
import {
  GateState,
  GateStyle,
  getGateStyle,
  getGateStyles,
  registerGateStyle,
} from '../../src/canvas/gate/registry';
import registerDemoGateStyles from '../../src/canvas/gate/demo-styles';
import { SPRITE_TICK } from '../../src/canvas/sprites/sheet';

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
  it('has the three first styles registered', () => {
    expect(getGateStyles()).toEqual([
      GateStyle.LeagueGate,
      GateStyle.HallOfFame,
      GateStyle.LegendaryLair,
    ]);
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

    registry.registerGateStyle(GateStyle.HallOfFame, look);
    demo.default();
    expect(registry.getGateStyle(GateStyle.HallOfFame)).toBe(look);
    expect(registry.getGateStyles()).toHaveLength(3);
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
