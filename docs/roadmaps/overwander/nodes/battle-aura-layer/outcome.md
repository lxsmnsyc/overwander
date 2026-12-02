# Outcome: battle-aura-layer

## Built

Root cause: in the battle scene every lit effect (auras, sparkle, in-field weather, move effects) went into one `EffectBatch` mesh at `renderOrder` 4, after the marks layers (board 1, glass 3). The bars, move plaques and form/tera marks are written into the board layer, which does not write depth, so the depth test could not hide an aura behind a plaque and the aura always landed on top.

Changes:
- `src/canvas/three/battle-scene.ts`: a second batch, `decor`, at `renderOrder` 2 (after the bodies, before the glass). Begun, ended and disposed with `effects`.
- `src/canvas/battle/field/index.ts`: `drawLitDecor` (shadow and purified auras, shiny sparkle) and the in-field `buildWeather` now write to `scene.decor`. `SlotBatch` gets a `glass` hook.
- `src/canvas/battle/field/draw.ts`: `drawSlot` calls `onto.glass()` before the bars, so the health and cast bars, move plaque, form mark and tera jewel are written on the glass layer, over `decor`.

Sweep (effects that landed over the plaques): auras (shadow, purified), the shiny sparkle, the in-field weather particles (rain, snow, sand, leaves). All moved under. Move effects (`cast.visual.drawLit` and the painted `draw`) stay on top on purpose: the field's own comment says they are the loudest thing and must not be hidden. The painted (2D) fallback already drew auras before the body and bars after, so it was right.

Not seen running: no browser tools in this session, so this is reasoned from the code and the render orders.

## Tests

- `pnpm exec vitest run test/canvas/battle-visual.test.ts`: 41 passed.
- `pnpm typecheck`: clean.
- `oxlint` on the three files: exit 0 (one existing `max-depth` warning at draw.ts:746, not from this change).
- `oxfmt` run on the three files.

## Draw order

Before: floor, aim lines, bodies and bars/plaques (board, order 1), weather haze (glass, 3), then one effects mesh (4): auras, sparkle, field weather, move effects.

After: floor, aim lines, bodies (board, 1), auras, sparkle, field weather (`decor`, 2), bars, plaques, marks and weather haze (glass, 3), move effects (4).

## For the maintainer

- `battle-scene.ts` is outside the brief's owned `src/canvas/battle/`; the second batch had to live there.
- The interface is now on the glass, so a body standing in front of another pokemon no longer hides that pokemon's bar or plaque (it was depth-hidden before). Say if that is unwanted and the bars should write depth instead.
