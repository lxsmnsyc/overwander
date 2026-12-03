import { defineConfig, mergeConfig } from 'vitest/config';
import viteConfig from './vite.config.ts';

/** Scratch runner for the ramp room samples (phase 1 of puzzle-ramps); deleted with the node */
export default defineConfig((env) => {
  const root = typeof viteConfig === 'function' ? viteConfig(env) : viteConfig;
  const { projects: _projects, ...rootTest } = root.test ?? {};

  return mergeConfig(
    { ...root, test: rootTest },
    {
      test: {
        environment: 'node',
        include: ['test/overworld/dungeon/puzzles/ramps*.run.ts'],
        testTimeout: 10 * 60 * 1000,
      },
    },
  );
});
