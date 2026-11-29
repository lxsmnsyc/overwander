# Outcome: dungeon-board

## Built

- `src/canvas/dungeon/` (no Solid, no components). The floor is drawn by the board's own chunk view (`ChunkCanvas`), through the same terrain path a cave chunk takes:
  - `board-floor.ts`: `readFloorBoard(walk, look)` reads a walk into the props a world chunk hands `ChunkCanvas`.
    - Ground: a floor cell is cave ground in the look's country (paved where the look is). A rock cell is a `wall` a level up and bare. So the sheet rings rock with its cliff, the laid-back board stands the cliff up as a face from the floor to the rock's top, and floor meets wall through the ring's edge tiles, as a cave passage does. Off the grid is rock.
    - Landmarks: the stairs and the entry are cave mouths. A stash is an item cache, dug once it is had. Each foe still standing is a trainer in its own coat, facing its own way (`facings`). A beaten foe is left out.
    - Each floor is laid at board coordinates of its own (`place`, from -10,000,000 down, one per floor id). The board's scene keeps the ground it built by those coordinates, so two floors at the same cells showed each other's rock.
  - `look.ts`: `getFloorLook(kind, floor)` gives the floor country, whether it is paved, the rock country and the light:
    - League tower and plain caves: mountain stone.
    - Lair: the volcano.
    - Hideout: the volcano's grey cobbles inside the mountain's rock.
    `getFoeSheet` gives the hgss ace trainers, or grunts in a hideout.
  - `painters.ts`: the registry. A `PaintedCell` carries its corners in the overlay's CSS pixels, flat on the cell's own level, and its `light`.
  - `draw.ts`: `paintOverlay` draws what the board cannot, on a canvas over it: the puzzle painters, and the `!` over a calling foe.
    - Every point and light comes from the chunk view's own `CellPlacer`, measured once a frame. A cell's quad is its own ground quad on its own level, so a painter beside raised rock is not skewed.
    - Each piece is drawn through its cell's light (a `brightness` filter): the lamp's falloff over `caveAmbient` with WebGL, or the fallback's black past the lamp without it.
    - There is no depth: the overlay draws over everything the board drew.
  - `index.ts`: `createFloorOverlay(canvas, props)`, the overlay's loop. It measures its own box and the board once a frame, is sized in CSS pixels, and is drawn in device pixels.
- `src/components/overworld/dungeon/`:
  - `run.ts`: the game's one `dungeonRun` store, kept outside the board.
    - `fieldMoves` is none.
    - `attachDungeonBoard` hands the callbacks to the mounted board, and replays a close that happened while no board was mounted.
    - `dungeonTally` counts the run's gold and finds, and `settleDungeonWalk(result)` adds a fight's gold and prize to it.
  - `Layer.tsx` (exported from `index.tsx`): the floor over the world, with a reversible opacity fade. The kept walk is let go once the fade ends.
    - Arrows step at `STEP_PACE`, and held arrows stop when any form opens.
    - Interact reaches, and a press steps toward the pressed cell.
    - `readParty` and `refresh` props feed the HUD.
    - `openDungeonEntry(entry, store)` runs the entrance.
  - `forms.tsx`: the entrance, challenge, guarded stairs, result (finds paged at `LIST_PAGE`) and leave forms.
  - `flows.ts`: `enterDungeon`, `askEngage`, `askLeave`, `showResult`, `showStairs` and `describeNotice`. A failed open stays outside. A stash had before reads "This stash is already empty this window."
  - `Hud.tsx`: the mockup's dark translucent panels.
    - Left panel: the dungeon in gold, then "Floor N" and the foes left.
    - Right panel: the locked party as level chips with health bars, then Leave.
    - The party is read again after each fight, on `game.records()`, and every 15 s, so medicine shows.
  - `FloorCanvas.tsx`: mounts `ChunkCanvas` with `readFloorBoard`'s props (underground, the look's lamp and dim, yaw 0, the floor's `facings`, `quietPeople`, `plainBoard`, `framing` 8) and the overlay canvas over it. Wide screens are about 20 cells across, so a charset stands about 2 cells tall. A phone keeps the board's close framing. A press is handed back as a floor cell.
  - `hud-text.ts`, `party.ts` (`readLockedParty`), `words.ts` (`sayDungeon` over `src/data/text/{en,ja,es}/dungeon.yaml`), and `demo.tsx` for `/demo/board`.
- `src/game/dungeon/store.ts` (dungeon-walking's code, added to this node's paths in review): `open()` answers `'failed'` when its call fails, instead of null.
- Shared `src/canvas/overworld/board.ts`: `viewFor`, `setBoardScreen` and `fitPicture` take an optional `framing` (cells round the player) for screens wider than `CLOSE_SCREEN`. It is one board's own, named with its screen each time, never kept as global state. The views are cached, so a view's identity still says it is unchanged.
- Shared `src/canvas/overworld/chunk-view/index.ts`, five optional props, each defaulting to today's board, and a placer handed up:
  - `facings?: Map<number, number>`: somebody on a cell faces that way instead of watching the player.
  - `quietPeople?: boolean`: leaves off the call-out under a person.
  - `plainBoard?: boolean`: leaves off the compass marks, the ring round the player's cell and the haze at the rim.
  - `caveAmbient?: number`: how much light reaches everywhere underground, 0 being the cave's black. A floor passes 0.28 (the mockup's 0.72 dark), or 0.08 with a Dark room, whose lamp is cut to 2 cells.
  - `framing?: number`: this board's own framing, named with its screen everywhere it projects. The floor passes `FLOOR_FRAMING` (8, in `look.ts`), so the world's board is never framed close.
  - `plainBoard` also turns off the chunk lines.
  - `onPlaced` gets a second argument, `CellPlacing`. Its `measure()` reads the board once and answers `spotOf`, `quadOf` (a cell's ground quad on its own level) and `lightAt` (0 to 1, on the page's curve like the sprites, or the cave's black past the lamp without a scene).
  - `chunk-canvas.tsx` is unchanged.
- Shared `src/components/overworld/overworld-tab/board.tsx`:
  - passes `dungeonAt(chunk, cell, Date.now())` to the interactions;
  - holds the world walk while a run is open;
  - leaves the keys to the floor;
  - runs `openDungeonEntry` on `Opening.Dungeon`;
  - mounts `DungeonLayer` with `game.setBattle`, `recheck` and `game.records()`;
  - puts the world's `ChunkCanvas` away (`Show when={!covered()}`) once the floor has faded in (`DUNGEON_FADE`, 320 ms), clearing its `spotOf`. It brings the board back the moment the run closes, under the floor fading out. `covered` starts true when the board mounts inside a run (`readCovered`), as on the way back from a fight, so the world is not built only to be put away. The walk, position and windows are the board's own stores and are untouched.
- `src/canvas/overworld/terrain-tiles.ts`: `loadTerrainTiles()` reads the pack once for every board, and forgets a read that failed.
- `src/canvas/gl/quad-batch.ts`: `dispose()` gives the context back with `WEBGL_lose_context`, as the scenes do.
- Outside the owned paths: `src/components/demo/BoardDemo.tsx`. It gets a "Dungeon" select that lays `DungeonDemoLayer` over the frame, with the mockup's walker and a stubbed six-member party. The demo's own arrows stand aside while a floor shows.
- Tests:
  - `test/canvas/dungeon/draw.test.ts` (12)
  - `test/components/dungeon/flows.test.ts` (14)
  - `test/components/dungeon/run.test.ts` (2): the replayed close, and the failed open.

## Deviations

- The camera is square on (yaw 0) on a floor, and turning is ignored.
- The HUD says "Floor N" without "of M".
- Painter files export a factory. See the change request appended to `contracts/dungeon-puzzle.change-request.md`.
- The stairs form is the guarded-stairs notice.
- The entry and the stairs are both drawn as the cave layer's mouth (`cave-exit`). The board draws a cave mouth one way underground. The mockup's `cave` on the entry would need a landmark of its own.
- The hideout is not recoloured slate. The board's terrain path has no per-look filter, so it is the volcano's grey cobbles, the nearest the sheet has. Left so by the maintainer.
- The entry and the stairs share the cave layer's mouth picture. Left so by the maintainer.
- The light is the cave layer's lamp (7.5 cells, 2 in a Dark room), with `caveAmbient` dimming past it rather than blacking it out. The no-WebGL fallback still darkens with `paintCavern`, which is black past the lamp.
- In `/demo/board` the world's board still draws under the floor. The demo is a staff tool, and only the game's board puts the world away.

## Stubs left

- No painters yet, so every puzzle tile, door and block shows the marked square.
- The Companion Trail partner is not drawn (dungeon-companion-trail).
- `fieldMoves` is none (dungeon-gimmicks-blocks).
- Gold is counted only through `settleDungeonWalk`. dungeon-fights should call it in place of `dungeonRun.fought`.
- No kind registers an entrance, so no landmark opens a dungeon in the game yet.

## Gotchas

- Painters have no depth. A painter that stands something up (a boulder, a barrier) is drawn over walls and sprites in front of it. The change request says so.
- Keep the layer free of `z-index`. With `z-[5]` it painted over the form host's dialog panel.
- The floor's framing is its chunk view's own prop, named with the screen at every projection. A layer that projects for that board has to pass the same framing, as `measure()` does.
- A floor needs its own board coordinates (`place`). The scene keeps built ground by coordinates, and two floors at one place mix their rock.
- `dungeonRun` is a module singleton, so tests that import `run.ts` share it.

## Proposed learnings

- A full-board overlay inside the board must not take a z-index, or it climbs over the form host's dialogs | the dungeon layer's `z-[5]` hid the engage form in `/demo/board` | src/components/overworld/dungeon/Layer.tsx | no (seen in screenshots only)

## Verification

- Brief verify, `pnpm exec vitest run test/canvas/dungeon test/components/dungeon`: 3 files, 32 tests, exit 0.
- check-touched (27 TypeScript files): typecheck exit 0, oxlint exit 0, related tests exit 0 (27 of 315 files, 210 tests, the chunk-view and board projection tests and `test/game/dungeon/store.test.ts` among them). Overall exit 0.
- No file under `src/canvas/dungeon/` imports Solid (lint enforces it).
- The whole-project fast check was not run, by the machine rules; the scoped typecheck and lint stand in for it.

- Screens from `/demo/board`, in `shots/`:
  - `corridor-laid-back.jpg`: a generated League floor on a wide screen, with raised rock walls and their faces, dim past the lamp, no compass or player ring, no haze in the corner, the HUD and the locked party's chips.
  - `corridor-flat.jpg`: the same floor flat, on a tall screen.
  - `ladder-laid-back.jpg`: the ladder floor laid back, its walls standing as cliff faces round the room.
  - `ladder-flat.jpg`: the ladder floor flat, with the guard on the stairs.
  - `ladder-sight.jpg`: laid back. The guard has spotted the player, shows its `!`, and the challenge form is up.
  - `puzzle-laid-back.jpg`: a puzzle room. The demo placed boulders there, and with no painter yet they show as the marked squares.
  - `lair-laid-back.jpg`: a lair floor in the volcano's earth and cliff faces. Its locked door shows the marked square.
  - `hideout-laid-back.jpg`: a hideout on grey cobbles inside stone walls, with a grunt.
  - `phone-corridor.jpg`: the corridor floor at 390x844 and device pixel ratio 3, framed 13 cells across.

## Size

- Estimated L, actual L: about 2100 source lines (with comments), 50 lines in the shared board files, and 750 test lines.
- Risk: medium. `board.tsx` is shared and its changes run for every player: the world walk's `engaged`, the key handler and `dungeonAt`. Each changes nothing while no run is open and no kind registers an entrance. Reverts alone, no stored data.
