# Outcome: dungeon-trail-follower

The Companion Trail partner now walks behind the player.

- `FloorWalk.behind` (rules.ts) holds the cell last left. Each step that moves the walker sets it, including a step inside a puzzle room (a boulder push moves the walker, so it counts). A turn in place or a refused step leaves it alone. A new floor starts it on the cell below the entry, or on the entry where that cell is not plain walkable floor (rock, a pit, a gate, a door, a foe, a stash, the stairs or a puzzle room).
- `placePartner` is gone. `readFloorBoard` hands `follower: { at, sheet }` to the board on trail runs only; other kinds get null.
- `ChunkCanvas` takes an optional `follower` prop. It eases a sprite toward `at` with the player's own `slideGain`, walks it in its own sheet's walking frames, faces the way it last moved, and snaps on a floor change. It is drawn through the crowd path, so it sorts by depth with the people on the board. Without the prop nothing changes in the overworld.
- `/demo/board` gains a "Companion Trail floor" option (finds the nearest trail gate for a real key) so the walk can be judged by eye.

Not done: no test drives the canvas easing itself (it needs a browser canvas); it was checked by eye in `/demo/board`. The brief now says `behind` follows the walker on a boulder push, since the walker moves.
