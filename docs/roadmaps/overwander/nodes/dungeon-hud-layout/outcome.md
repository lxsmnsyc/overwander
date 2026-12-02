# Outcome: dungeon-hud-layout

## What changed

- `GameMenu.tsx`: while a dungeon run is open (`dungeonRun.walk`), the place capsule (location bar and weather card) and the buddy's field-move buttons are not drawn. The trainer menu button stays, as does the fullscreen toggle.
- `Hud.tsx`: the top row (dungeon name, floor, foes, Leave) stops 56px short of the right edge, clear of the fullscreen toggle. The locked party moved to the foot of the screen, right-aligned and clear of the menu button, so it no longer covers the floor on a phone.
- Each party member shows its sprite (`AnimatedSprite`, still), name, level and a health bar. A fainted member has a greyed sprite, a red close badge and "out" in place of the level. Each tile has an aria-label with name and state.
- `party.ts` and `hud-text.ts`: `PartyMember` carries species, gender, shiny and name. `demo.tsx` has a named demo party.
- No new words: `hud_party`, `hud_level` and `hud_out` already exist in en, es and ja.

## Checks

- `pnpm typecheck`: pass. `oxlint` on touched folders: exit 0 (existing warnings only). `oxfmt` run on touched files. No tests cover these files.

## Renders

`renders/{before,}-{phone,tablet,desktop}.png`: `/demo/board` with the Ladder floor, using the demo's own phone (390x720), tablet and desktop frames.

## Not verified

The demo does not mount `GameMenu`, so the hidden capsule, field moves and the fullscreen-toggle clearance were checked from the code (positions: toggle top-4 right-4, 44px; menu button bottom-left 76px) and not in a real run. The brief's screenshot-review box is left for the maintainer.
