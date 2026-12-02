# Outcome: dungeon-transitions

## Built

- **Entry card.** A full-screen night card with an "Entering" pill, the kind's gate emblem (same path data as `src/canvas/gate/emblems.ts`) on a disc, the kind's name in Fredoka and "Floor N" in gold.
- **Stairs card.** The kind's emblem and name small on top, the floor left dim, and the floor reached large in gold, dropping in on the spring curve. A fall through a broken tile or a restart of the floor uses the same card.
- **Timing.** The card wipes down in 240 ms (`--motion-base`), holds until the floor has drawn and a least time has passed (900 ms entering, 700 ms on stairs, counted from when the card is shut), never past 5 s, then lifts away in 392 ms (`--motion-scene-exit`). The card's lines rise in on a 30 ms stagger.
- **No half-drawn floor.** The card is opaque from its first frame. While it closes, the floor behind it stays the old one (nothing on entering) and the new floor is handed to the board only once the card is shut. The hold ends only after the board reports a draw from the new floor (`onPlaced`).
- **Input.** The card takes presses, and the floor's keys are ignored while it is up. Held arrows are let go when it starts.
- **Leaving.** No card: the floor already fades out over the world in 300 ms and a result dialog follows, so it is not a hard cut.
- **Reduce motion.** The wipe, rise and drop become 120 ms fades (`--shutter-fade`, `--motion-slide` are the existing reduce-motion variables); the hold is unchanged.
- **Words.** One new line, `transit_entering`, in en, es and ja `dungeon.yaml` and `words.ts`. The rest reuse `hud_floor` and the kind names.

## Files

`src/game/dungeon/transit.ts` (timers and phases, plain store), `src/components/overworld/dungeon/Transition.tsx` (card), `Layer.tsx` and `FloorCanvas.tsx` (wiring, `onDrawn`), `src/app.css` (keyframes `transit-*`), `src/data/text/{en,es,ja}/dungeon.yaml`, `words.ts`, `test/game/dungeon/transit.test.ts`.

## Checks

`pnpm typecheck` pass. oxlint on `src/game/dungeon` and `src/components/overworld/dungeon` exit 0. `test/game/dungeon/transit.test.ts` 4 tests pass (close then hold, least time, most time, replace and cancel). No component test: the repo's component tests cover forms and helpers, not timed overlays.

## Renders

`mockup.html` and `renders/mockup.png` (desktop and phone, both cards). `renders/{desktop,phone,reduced}-{enter,stairs}-<ms>.png` from `/demo/board` Dungeon select (Ladder floor for entry, then Corridor floor for the change of floor). Frames are labelled by planned delay; screenshots on WebGL lag, so real times run later.

## Not verified

Not run against a real server climb or a real fight return: the demo changes the walk directly. On a real run the card starts when the walk exists, so the server's open or climb call is covered by the existing busy state, not by the card. The mockup is not approved by the maintainer.
