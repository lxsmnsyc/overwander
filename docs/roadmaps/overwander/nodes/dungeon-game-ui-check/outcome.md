# Outcome: dungeon-game-ui-check

## Built

- **Dev opener.** `pnpm dungeon:open <kind> [floor] [window]` (`scripts/db/open-dungeon.ts`). Kinds: `hideout`, `lair`, `league`, `frontier`, `stair`, `trail`, `summit`. Floors count from 0 (League: 0 to 2 Victory Road, 3 the League floor; Summit: 4 is the last floor). `window` is the number the floor's seed reads after the entrance key, so another number draws another floor (a Lair floor 1 with window `1796277600000` has a Dark room). The script writes one active run row for `alice@example.com`, plus six caught pokemon as her locked party (the last one fainted, to show that tile), over the owner connection. It ends her earlier active runs first, so it can be run again. It refuses a database not named `*_dev` exactly as `pnpm seed` does (checked against the production name), reads `.env.development`, and takes only `VITE_WORLD_GENERATION` from the root `.env` (the keys spell out the generation; the root `.env` sets 2).
- **Walking in.** In a dev build `src/components/overworld/dungeon/run.ts` puts `__dungeon` on `globalThis` (`resume`, `store`), behind `import.meta.env.DEV`. Signed in, `await __dungeon.resume(ref)` in the console (the script prints `ref`) goes through the real `readDungeonRun` server read and opens the floor with the game's own shell, card and HUD. Calling it again after rewriting the row to another floor shows the stairs card.
- **Run it:** `pnpm db`, `pnpm db:migrate`, `pnpm seed`, `pnpm dungeon:open lair 0`, `pnpm dev`, sign in as `alice@example.com` / `walking-in-the-tall-grass` (fetch to `/api/auth/sign-in/email` works), reload, run the `resume` line. Stop with `pnpm db:stop`.

## Issues found

1. **A toast covered the HUD on a phone.** Toasts drop in at the top centre, `min(88vw, 20rem)` wide: at 390 px that is the whole row of the dungeon name card and the Leave button, so a toast hid Leave and the floor line (`renders/before-toast-phone.png`). On tablet and desktop the toast is clear of both but lands on the floor.
   Fix: the toast column's `top` is `var(--toast-top, 0.75rem)` (`src/components/styled/toast.tsx`), and `Hud.tsx` sets `--toast-top` on the root to `6.75rem` while a floor is up (room for the card with its waiting line) and removes it on cleanup. Toasts now start under the row on every size (`renders/after-toast-*.png`).

2. **The "Entering" card replayed on every return from a fight.** The battle unmounts the board; coming back, the layer mounted with the run already open and treated it as a new way in (`renders/before-fight-leaving-*.png`: the card over the floor, with the world's place toast).
   Fix: `Layer.tsx` notes whether a run was already open when it mounted and, if so, takes the floor as seen without starting the card (`after-fight-leaving-*.png`, `after-fight-return-*.png`).

## The fight, and why it was refused first

The Fight press had been refused because of the opener's seed, not a game bug: a lair's hordes are read off the lair beside its gate, and the made-up key (chunk 0,0) has no lair, so the foe had no party and `startDungeonFight` returned `refused` at `foeParties.length === 0`. Missing moves were not the cause. The opener now opens a Lair at a real gate (chunk 0,-1, cell 170, in the world the root `.env` seeds), gives each pokemon four attacks (`caught_moves`), and clears `locked_at` on the party so a rerun is not held by an earlier battle. The gate is tied to the world seed and generation (found with `findLairGates`); another seed needs another gate.

## Checked and found clear (real game shell, 390x844, 820x1180, 1440x900)

- Menu button and the name and gold card bottom-left, the fullscreen toggle top-right (Leave stops 56 px short of it), the party tray bottom-right (clear of the menu button on a phone, 30 px apart): no overlap on any kind's first floor, the League floor, Summit's last floor, or the dark floor.
- The place capsule and field-move buttons are hidden in a run, as `dungeon-hud-layout` made them.
- The transition card is a fixed full-screen layer above the whole shell (menu, toggle, card), on entering and on the stairs, at all sizes.
- The engage dialog ("A wild horde", Fight) draws over the HUD and shell cleanly (checked at desktop).
- The HUD and party tray lie over the floor at its edge; the camera centres the player, so the player and the cells beside them are never under either. No safe-area inset is used anywhere: the page has no `viewport-fit=cover`, so a notched phone keeps the page inside the safe area already.

## Renders

`renders/before-<kind>-<size>.png` for `victory-road`, `league`, `summit`, `summit-last`, `lair`, `trail`, `stair`, `frontier`, `hideout`, `dark`; `before-<kind>-enter-<size>.png` is the entering card mid-hold; `before-stairs-<size>.png` is the stairs card (Lair, floor 1 to 2). `before-toast-<size>.png` and `after-toast-<size>.png` show the issue and the fix on the League floor. The fight, on a Lair floor 1 at a real gate, at each size: `before-fight-start-` (the battle wipe), `-battle-` (the battle screen), `-victory-` (the result), `-leaving-` (back on the floor, one second after Leave battle) and `-return-` (eight seconds later), and the same set as `after-fight-` with the card fix. The battle screen and result draw clean at all sizes (the game shell is not mounted over a battle); the floor after the win shows the gold paid, Foes left 2, the party and menu clear. The other screens have no `after-` files, since nothing on them changed.

## Not done

- The opener is not covered by a test (it needs the dev database and a browser).
- Party sprites in the HUD were blank in some shots taken straight after a floor change (first load of each sheet) and filled in by the next; not a layout problem.

## Checks

`pnpm typecheck` pass (rerun after the last edit). `oxlint` on `scripts/db/open-dungeon.ts`, `src/components/overworld/dungeon`, `src/components/styled/toast.tsx`: exit 0 (warnings only, `no-console` as in the other scripts). `oxfmt` run on every touched file. No tests run: none cover these files.
