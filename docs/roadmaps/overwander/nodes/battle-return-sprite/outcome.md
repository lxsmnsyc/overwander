# Outcome: battle-return-sprite

## Built

- Cause: the overworld board (`src/components/overworld/overworld-tab/board.tsx`) starts its `charset` signal at `DEFAULT_CHARSET` and fills it from `watchProfile`, which answers after a read. The board remounts after a battle, so the walker, the dungeon layer (`charset={charset()}`) and the sight sent to other players all used Red until the profile answered.
- Fix: `src/auth/profile.ts` remembers the sprite each watched profile last reported (`getSeenSprite(uid)`); the board starts from it.
- Sweep: the other `DEFAULT_CHARSET` uses are fallbacks for faces (`PlayerPlate`, profile defaults, sight validation), not the walker after a scene change. The dungeon floor and layer take `charset` as a prop from the board, so floor changes and run end need no change.

## Tests

- `test/auth/seen-sprite.test.ts` (2 tests, pass).
- oxfmt, oxlint (exit 0) and `pnpm typecheck` pass.

## Notes

- The first mount in a session (no profile answered yet) still starts at the default briefly; only remounts are fixed.
- Not checked in a running game.
