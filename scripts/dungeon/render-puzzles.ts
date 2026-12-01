import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

/**
 * `pnpm puzzles:render <dir>`: writes one top-down PNG per puzzle theme
 * into `<dir>`, with the solver's route drawn. The drawing runs as a
 * vitest file (`test/overworld/dungeon/puzzles/render.run.ts`) under its
 * own config, since the theme registry loads by `import.meta.glob`
 */

const target = process.argv[2];
if (!target) {
  process.stderr.write('Usage: pnpm puzzles:render <dir>\n');
  process.exit(2);
}
const out = resolve(process.cwd(), target);
const run = spawnSync('pnpm', ['exec', 'vitest', 'run', '--config', 'vitest.render.ts'], {
  stdio: 'inherit',
  env: { ...process.env, PUZZLES_RENDER_DIR: out },
});
if (run.status === 0) {
  process.stdout.write(`Puzzle renders written to ${out}\n`);
}
process.exit(run.status ?? 1);
