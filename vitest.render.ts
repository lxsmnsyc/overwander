import { defineConfig, mergeConfig } from 'vitest/config';
import viteConfig from './vite.config.ts';

/**
 * The puzzle renders (`pnpm puzzles:render <dir>`): one PNG per puzzle
 * theme, drawn through vitest because the theme registry loads by
 * `import.meta.glob`. They run on their own, never with the unit tests
 */
export default defineConfig((env) => {
  // The root's `projects` list the unit suite, which this does not run
  const root = typeof viteConfig === 'function' ? viteConfig(env) : viteConfig;
  const { projects: _projects, ...rootTest } = root.test ?? {};

  return mergeConfig(
    { ...root, test: rootTest },
    {
      test: {
        environment: 'node',
        include: ['test/overworld/dungeon/puzzles/render.run.ts'],
        testTimeout: 10 * 60 * 1000,
      },
    },
  );
});
