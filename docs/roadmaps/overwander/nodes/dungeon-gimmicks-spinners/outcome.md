# Outcome: dungeon-gimmicks-spinners

Conveyor rooms can hold 1 to 3 spinners.

- New tile `FloorTile.Spinner = 18` (after `Toggle = 17`). The conveyor theme registers it with `Arrow`.
- State: `state.extra.turns` is a number, two bits per spinner (slot = order on `built.extra.spinners`, a flat list of cell and starting direction). A room with spinners starts at `{ turns: 0 }`; one without keeps `extra: null`.
- `step`: landing on a spinner turns it a quarter turn clockwise, then sends the walker on in the new direction as a lane does. The ride goes on through arrows and further spinners (each spinner once per ride, the ring guard stops loops). `changed` lists the spinners turned. A ride writes `arrival` as before, so the facing and the trail partner's `behind` follow it. A spinner whose new direction is blocked leaves the walker standing on it.
- Search: states are room index times 4^spinners plus the turn code, through `searchGrid` and `searchRegret`. Keep rules are unchanged (band, regret >= 4, no trap from either doorway), and `isLaneRidden` also asks that the shortest way turns a spinner when the room holds any. About half the layouts with lanes draw spinners.
- Painter: `findSpinnerMark(direction)` (violet disc, pale arrow), one mark per direction. `board-floor.ts` reads the walker's room turns (`readSpinnerRooms`) and adds them to the marks key, so the floor repaints when a spinner turns. Re-entering a room rebuilds it, so its spinners reset.
- Tests: a hand room shows one spinner sending the walker two ways on two visits; 200 seeds per depth 0 to 7 keep every rule; more than 100 of the 1600 rooms hold spinners; the painter pixels. `pads-walk.ts` now keys states by `turns` as well.

Not done: the unrelated `boulders.test.ts` "builds both goals" case timed out once at 20 s under load while the folder ran; it does not touch this code.
