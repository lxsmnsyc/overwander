import { GLSL3, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { getBattleGrid } from '../../src/canvas/pixel-grid';
import { ALPHA_STEPS, DITHER } from '../../src/canvas/pixel-look';
import EffectBatch from '../../src/canvas/three/effect-batch';

/** The grid uniform: size, then origin across and down */
function readGrid(batch: EffectBatch): Vector3 {
  const value: unknown = batch.mesh.material.uniforms.grid.value;

  if (!(value instanceof Vector3)) {
    throw new TypeError('The grid uniform is not a Vector3');
  }
  return value;
}

describe('the effect batch on the pixel grid', () => {
  it('starts on the identity grid', () => {
    const batch = new EffectBatch();
    expect(readGrid(batch).toArray()).toEqual([1, 0, 0]);
  });

  it('holds the grid it is snapped to, in the contract’s size and origin', () => {
    const batch = new EffectBatch();
    const grid = getBattleGrid(2.5, { scale: 1.6, offsetX: 37, offsetY: -12 }, 2);

    batch.snap(grid, 1600);

    expect(readGrid(batch).x).toBeCloseTo(grid.size);
    expect(readGrid(batch).y).toBeCloseTo(grid.originX);
    expect(readGrid(batch).z).toBeCloseTo(grid.originY);
    expect(batch.mesh.material.uniforms.bufferHeight.value).toBe(1600);

    // A new frame keeps the grid until it is snapped again
    batch.begin(
      [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
      100,
      { width: 800, height: 600 },
      0,
    );
    expect(readGrid(batch).x).toBeCloseTo(grid.size);
  });

  it('reads the grid in the fragment shader and writes the look in from pixel-look', () => {
    const { material } = new EffectBatch().mesh;
    const source = material.fragmentShader;

    expect(material.glslVersion).toBe(GLSL3);
    expect(source).toContain('uniform vec3 grid;');
    expect(source).toContain('uniform float bufferHeight;');
    expect(source).toMatch(/floor\(\(fromTop - grid\.yz\) \/ grid\.x\)/);
    expect(source).toContain('dFdx(pass_uv)');
    expect(source).toContain(`const float STEPS = ${ALPHA_STEPS}.0;`);
    for (const value of DITHER) {
      expect(source).toContain(String(value));
    }
    // GLSL 3 has no gl_FragColor, and no attribute or varying
    expect(source).not.toContain('gl_FragColor');
    expect(material.vertexShader).not.toMatch(/\b(attribute|varying)\b/);
  });
});
