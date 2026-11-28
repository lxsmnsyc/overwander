# Change request: dungeon-floor v1 to v2

- From node: dungeon-floors
- Status: accepted

## Problem

The draft names types it never defines, and some of its rules needed a decision before the generator could follow them.

1. `FloorDoor`, `Rect` and `DungeonKind` are used but not defined, and `DungeonKind` comes from `src/model/dungeon-record.ts`, which dungeon-runs has not written yet.
2. `FloorPuzzle` has no way to reach the built room, but the walker needs it for `step` and `checkFloor` needs it for `solve`.
3. Nothing says when `stairs` is null.
4. The gold rule allows 2 paying room fights, but hordes are a lair's room fights and the draft caps only `room`.
5. The brief asks for a `style` input (straight or wandering) that the request does not carry.
6. `FloorTile` in `floor.ts` makes every generator file import `floor.ts` for a value while `floor.ts` imports them, which oxlint's `import/no-cycle` rejects.

## Proposed change

```ts
// src/overworld/dungeon/floor.ts
export interface FloorRequest {
  seedKey: string; floor: number;
  kind: DungeonKind;             // a number until dungeon-runs lands the enum
  theme: PuzzleTheme | null;     // null: no puzzle rooms (ladders, the Companion Trail)
  foes: FoeSpec[];               // a 'boss' marks the last floor: stairs is null and the boss stands there
  style?: 'straight' | 'wandering'; // overrides the kind's default (Lair wanders, the rest run straight)
}
export interface Rect { x: number; y: number; w: number; h: number }
export type FloorDoorKind = 'key' | 'lock' | 'cut' | 'smash' | 'surf' | 'switch' | 'barrier';
export interface FloorDoor {
  id: string; kind: FloorDoorKind;
  room: number;      // the room the door leads into, or a key's own room
  cells: number[];   // every cell the door covers (a corridor's width)
  pair: string | null; // a lock's key id, a key's lock id
}
export interface FloorPuzzle { room: number; theme: PuzzleTheme; gate: boolean; built: BuiltRoom; solved(state: PuzzleState): boolean }
export { FloorTile, Direction, moveCell, isTile, turnBack } // defined in src/data/overworld/dungeon-floors.ts, re-exported here

checkFloor(floor): { ok; steps }  // also fails a floor whose rock is not paired, or whose gate puzzle can be walked round
getFloorGoal(floor): number        // the stairs, or the boss's cell on the last floor (in solver.ts)
walkFloor(floor): Int32Array       // the solver walk's distance to every cell, -1 where unreached (in solver.ts)
hasPairedWalls(tiles, width, height): boolean // in solver.ts
```

Behaviour added:

- Defaults: a lock is closed until the walk reaches its key; cut, smash and surf blocks are closed; a key is a pickup. Switches and barriers belong to puzzle rooms.
- Hordes count toward the 2 paying room fights. Extra `room` or `horde` specs are dropped.
- At most one `guard` and one `boss` per floor, in `generateFloor`, `ladderFloor` and the fallback maze alike; extras are dropped. A `boss` still means the last floor: no separate flag.
- `kind` is a plain number for now (`FloorKind`, with `LAIR_KIND = 2` matching `DungeonKind.Lair`), to be retyped to `DungeonKind` when dungeon-runs lands it.
- The fallback maze gives every foe sight 0: they are walked into.
- A theme that is not registered yet falls back to Plain rooms. The floors drawn for that theme change when its puzzle-room node lands, which is fine before release.
- `Block` cells (cut, smash, surf) are drawn with their own sprite for the breakable obstacle, not as paired rock, so `hasPairedWalls` counts `Wall` cells only.
- A puzzle room's corridors are one cell wide where they meet it, so its rim has exactly two open cells, beside `entry` and beside `exit`.
- Every corridor opens only into its own two rooms; a floor where one would meet another corridor or room is drawn again.
- Every floor has at least one loop; locks and field-move blocks sit only on corridors into `branch` rooms.
- Stash ids are `${floor}:${room}:stash`, door ids `${floor}:${room}:${kind}`.

## Affected nodes

dungeon-fights, dungeon-walking, dungeon-board, the kind nodes (dungeon-hideouts, dungeon-lairs, dungeon-elite-four, dungeon-victory-road, dungeon-frontier, dungeon-endless-stair, dungeon-companion-trail, dungeon-summit) and the puzzle-room nodes.

## Workaround in place

dungeon-floors built the proposed shape. `FloorKind` in `src/data/overworld/dungeon-floors.ts` stands in for `DungeonKind` as a plain number, with `LAIR_KIND = 2` matching `DungeonKind.Lair`.

## Decision

Accepted on 2026-11-28 after two review rounds; folded into v2. One correction: the loop rule excepts the fallback maze, which has no loops and no puzzle rooms.

---

# Change request: puzzle doorways apart, and every room in its band (from dungeon-gimmicks review, 2026-11-28)

Review found real floors whose corridors met a puzzle room at two doorways a cell or two apart. No theme fits a puzzle between them, so those rooms fell back to empty rooms or solved under their band (boulders 2 of 39, ledges 6 of 40, gates 7 of 85). Proposed for this contract's Behavior, and in place in `feat/dungeon-gimmicks`:

- A puzzle room's two doorways stand `PUZZLE_DOORS_APART` (5) cells or more apart across or down the room (`isPuzzleDoorApart` in `src/overworld/dungeon/floor.ts`, the constant in `src/data/overworld/dungeon-floors.ts`). A draw that breaks it is drawn again, like a draw that breaks the paired rock.
- `generateFloor` draws a floor again when any puzzle room's best solution falls outside `band(depth)`, so the band holds on every returned floor, not only in the contract test's rooms.
- A room entered by its exit doorway must not be able to shut the walker in either. Each Victory Road theme checks both doorways.

Generated floors change wherever a theme is requested (fine before release). Over 40 seeds for each Victory Road floor, 1 or 2 floors in 40 now fall back to the plain maze, against 0 or 1 before the rule.

## Decision

Accepted by the orchestrator, 2026-11-28, and folded into the contract as v3.

# Change request: dungeon-floor v3 to v4

Status: accepted (v4). Raised by dungeon-victory-road, 2026-11-28, as the orchestrator asked.

## Problem

dungeons.md says Victory Road's floors hold no stashes and its side branches end in trainers. `generateFloor` ends a branch in a trainer only while the floor's two room fights last (40% of the time each), and every other branch in a stash or a key. With the stashes dropped, those rooms were empty dead ends.

## Change

```ts
// src/overworld/dungeon/floor.ts
export interface FloorRequest {
  // ...
  /** 'trainers': every side branch ends in one of the floor's room fights */
  branchEnds?: 'trainers';
}

// src/overworld/dungeon/plan.ts
interface PlanOptions { /* ... */ trainerEnds?: boolean }
```

- With `branchEnds: 'trainers'`, a floor has no more side branches than it has room fights. The room behind the branch puzzle (floors at depth 2 and deeper) counts as one of them, and the branch puzzle is left out of a floor with no room fight.
- Every branch room ends in `'trainer'`. No branch holds a stash or a key, so no lock is placed. A field-move block may still close a branch, 30% of the time, with the trainer behind it.
- `placeContents` is unchanged: it seats trainer ends first, so each branch room holds one of the floor's paying room fights. The rule of at most 2 paying room fights per floor stands.
- Without `branchEnds`, the plan draws the same numbers in the same order, so every other kind's floors are unchanged.

## Affected nodes

dungeon-victory-road (the League tower passes it for floors 1 to 3). dungeon-summit may want it for its ace floors.

## Contract tests

`test/overworld/dungeon/victory-road/floors.test.ts`: on every road floor drawn (8 seeds a floor), each `branch` room holds a foe, and there is no stash, key or lock.
