# Outcome: dungeon-gimmicks-blocks

Already there before this node: the plan and generator place cut, smash and surf blocks on stash and trainer branches and one key plus lock pair per floor (`plan.ts`, `contents.ts`); the solver treats blocks as solid and opens locks from keys; the walker (`rules.ts`) picks a key up on its cell and opens a `Door` or `Block` cell from `keys` or `fieldMoves`. No change to `floor.ts` or the contract was needed.

Added:
- `src/overworld/dungeon/doors/index.ts`: `BLOCK_MOVES` (Cut, Rock Smash, Surf), `canClearBlock(party, move)` (any member can learn the move, known or not; false until the learn sets are loaded), `readClearableBlocks`, `isBlockKind`, `getBlockMove`, `mapDoorCells`.
- Wiring: `readPartyBlocks` in `components/overworld/dungeon/party.ts` reads the locked party like `readPartySight`; `run.ts` passes it (cached per run) in place of the `NO_FIELD_MOVES` stub. `DungeonDeps.fieldMoves` may now return a promise: the floor stands with blocks shut until it settles and stays shut if the read fails.
- Drawing: `painters/doors.ts` (bush, cracked rock, water, steel lock plate, key) laid as floor marks by `board-floor.ts`; a key vanishes once taken, a cleared block is not drawn, an opened lock shows as an outline.
- Tests: `test/overworld/dungeon/doors/doors.test.ts` (500 seeds at each of 8 depths: blocks and locks only on branch rooms, goal reached with no key and no move, every key reached before its lock and opening it, steps refused then taken) and a store test for the promise.

Design choices:
- `FIELD_MOVES` in `field-moves.ts` is unchanged: adding Cut and Rock Smash there would add world buttons. The block moves live in `doors/index.ts` with the same learnable rule.
- Keys live on the walk only (not stored by the server), so leaving and re-entering a floor starts with keys unpicked; the key branch never holds a door, so it is always reachable. Blocks follow the party, not the server.
- No notice is said on picking up a key or clearing a block (the mark changing is the feedback); no refused-step message for a shut block.
