# Outcome: dungeon-gate-emblems

## Built

- `src/canvas/gate/emblems.ts` (new, no Solid):
  - `EMBLEM_PATHS: Record<'league' | 'lair' | 'padlock', string[]>`: path data on a 24 unit square, as the interface's icons are written. League gate a crown and legendary lair an outline ball (both drawn here), padlock the interface's lock.
  - `EMBLEM_VIEW` (24) and `EMBLEM_STROKE` (2): one weight for the set, round caps and joins.
  - `paintEmblemIcon(target, icon, size, ink, shadow)`: strokes the paths through `Path2D`, scaled to a `size` square, with a shadow one unit lower.
  - `getEmblemInks(trim, grey)`: white over the trim darkened to 45%, or `#e4e4e4` over `#3c3c3c` once cleared.
  - `createIconEmblem(icon)`: the `GateEmblem` painter a style registers.
- `src/canvas/gate/registry.ts`: `GateEmblem` takes a fourth argument, `grey`, so a painter draws its own grey form.
- `src/canvas/gate/emblem.ts`: `paintMedallion` passes `part.grey` to the painter and strokes the padlock from `emblems.ts`. `paintPlainEmblem` and the code-drawn padlock are gone. The disc, rim, glow ring and the grey-out stay as they were.
- `src/canvas/gate/demo-styles.ts`: the two styles register `createIconEmblem('league' | 'lair')`. `GateStyle.HallOfFame` (1) is retired and left unused: the maintainer decided the Champion lot leaves the towns and the Hall of Fame becomes a list in the League's entrance window (2026-11-28).
- Both boards draw the medallion through `paintMedallion`, so the WebGL texture and the canvas fallback come from the same paths. Neither renderer changed.
- `test/canvas/gate-emblems.test.ts`, 7 cases: path data in the SVG path grammar for each style and the padlock (and the grammar check refuses bad data); a different icon per style; a normal and a grey form per style, the same paths, colour against greys only, all at `EMBLEM_STROKE`; the registered painter is the icon painter; the scene's medallions and the fallback's medallions both stroke every style's paths and the padlock's.

## Deviations

- The brief's pixel-art route (an art script under `scripts/art/gates/` and an atlas) was dropped on the maintainer's call, 2026-11-28, for SVG icons in the interface's style. No art script, no sheet, nothing under `public/` or `scripts/`.
- The brief's check "only opaque and fully transparent pixels" is replaced, as the orchestrator set: path data that parses, two forms per style, one module for both boards. Node has no `Path2D`, so the test checks the SVG path grammar itself and stubs `Path2D` to read what is stroked. The browser parsing is shown by the shots.
- The lock reuses the interface's own path data. The crown and the ball are drawn in the same 24 unit, round-capped style, so the set matches the game's icons.

## Stubs left

- `registerDemoGateStyles` still stands in for the two kinds' own registrations. A kind registers `createIconEmblem(<its icon>)` with its trim.

## For the kind nodes

- A new kind adds its icon's path data to `EMBLEM_PATHS` (24 unit square, stroked, one weight, closed shapes as `...Z`) and registers `createIconEmblem(name)`. The painter draws at once, with nothing to load.

## Gotchas

- Painting a medallion needs `Path2D`. Test canvases need `stroke`, `scale`, `translate`, `save` and `restore`, and a `Path2D` stub.
- The icon is anti-aliased into the 44 pixel medallion, which both boards then draw with no smoothing. At device ratio 1 on the Desktop frame the medallion is about 20 screen pixels and loses detail like every sprite there.

## Verification

- `pnpm exec vitest run test/canvas/gate-emblems.test.ts`: 7 passed.
- `test/canvas/overworld/gate-sprite.test.ts` and `test/canvas/gate-model.test.ts`: 72 passed.
- check-touched against batch/overwander: typecheck exit 0, oxlint exit 0, related tests exit 0 (14 files, 133 passed).
- Shots in `shots/`, `/demo/board` at the board's default zoom, "Place gates", device ratio 2. Rows from south to north: League gate, legendary lair. Columns: open, cleared, locked.
  - `laid-back-day-gl.png`, `laid-back-day-canvas.png`: Desktop frame, laid back, noon, WebGL then canvas fallback.
  - `laid-back-night-gl.png`, `laid-back-night-canvas.png`: the same at 10pm.
  - `flat-day-gl.png`, `flat-day-canvas.png`: Phone upright frame, flat, noon.
  - `flat-night-gl.png`, `flat-night-canvas.png`: the same at 10pm.
  - `close-up-laid-back-gl.png`: the six gates from `laid-back-day-gl.png`, three times larger, no smoothing.
  - `close-up-flat-canvas.png`: the six medallions from `flat-day-canvas.png`, three times larger, no smoothing.

## Size

- Estimated S, actual S: about 110 lines in `emblems.ts`, 20 changed in the gate model, 270 test lines, 40 in the two older tests.
- Risk: low. Only `/demo/board` registers gate styles today, so no player sees a gate yet. Reverts alone, no stored data.
