# Outcome: puzzle-wing-closer-rooms

## Built

- **Rooms drawn around the entry.** `drawWing` in `src/overworld/dungeon/floor.ts` takes a random leaf for the entry, then a pool of the free leaves nearest to it (the kept leaves of a theme with its own size first, and enough leaves that hold the theme's room size). The exit takes the pool's nearest leaf that no theme room needs. Theme rooms and dead ends take the pool in order, nearest first. Before, the exit took the farthest free leaf of the whole floor.
- **Rooms toward each other and larger.** `placeRoom` in `layout.ts` takes an optional `anchor`. With it, a room stands on the side of its leaf nearest the anchor (the mean centre of the picked leaves) and is rolled 3 to 8 cells past its theme's largest size, capped by the leaf. Wider rooms mean more of the walk is room, and rooms hugging the middle mean corridors of 4 to 9 cells. Without an anchor `placeRoom` is unchanged, so no other floor moves.
- Larger rooms than +8 cells (or filling the leaf) leave no room for a corridor with its rock, and the floor falls back to a maze, so the growth is capped.
- `barriers.ts`, `pads.ts` and `clues.ts` are untouched.

## Corridor share of the shortest way

Barriers, mean over 15 seeds per depth, a move counting as corridor when it ends outside every room.

| depth | moves before | share before | moves after | share after |
| ----- | ------------ | ------------ | ----------- | ----------- |
| 0     | 99           | 0.54         | 68          | 0.27        |
| 3     | 153          | 0.53         | 105         | 0.28        |
| 5     | 195          | 0.55         | 147         | 0.31        |
| 7     | 186          | 0.49         | 165         | 0.30        |

Depths 1, 2, 4, 6 after: 0.28, 0.31, 0.30, 0.30. Worst 0.311, under the 1/3 asked. Pads and clues walks are teleport hops inside rooms (corridor share 0 before and after); their moves changed (pads 10, 23, 29, 36 to 14, 26, 37, 44 at depths 0, 3, 5, 7; clues 30, 42, 49, 50 to 37, 48, 56, 56).

## Digests

Changed: '4' (pads), '6' (barriers), '11' (clues, also built by `drawWing`). Every other digest is byte-identical.

## Tests

`barriers.test.ts` gains a test: mean corridor share at most a third, 15 seeds, depths 0 to 7. Pads, barriers, clues, groundwork and floor-digests pass.

## Renders

`renders-wing/barriers.png`, `pads.png`, `clues.png` (depths 0, 3, 6, 7), not committed.
