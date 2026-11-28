import { type Floor, FloorTile, ladderFloor } from '../../src/overworld/dungeon/floor';

/** A 9x9 one-room floor: the entry at the foot, one `guard` foe before the stairs at the head. */
export function ladderFixture(): Floor {
  return ladderFloor({
    seedKey: 'fixture',
    floor: 0,
    kind: 3,
    theme: null,
    foes: [{ tier: 'guard', label: 'fixture-guard' }],
  });
}

/**
 * Two 5x5 rooms joined by a corridor one cell wide. The entry is in the first room; the second
 * holds one `room` foe at its doorway looking down the corridor, one stash and the stairs.
 */
export function corridorFixture(): Floor {
  const width = 20;
  const height = 9;
  const tiles = new Uint8Array(width * height);
  for (let y = 2; y < 7; y++) {
    for (let x = 2; x < 7; x++) {
      tiles[y * width + x] = FloorTile.Floor;
      tiles[y * width + x + 11] = FloorTile.Floor;
    }
  }
  for (let x = 7; x < 13; x++) {
    tiles[4 * width + x] = FloorTile.Floor;
  }
  return {
    id: 'fixture:0',
    width,
    height,
    tiles,
    entry: 4 * width + 2,
    stairs: 6 * width + 17,
    rooms: [
      { id: 0, x: 2, y: 2, w: 5, h: 5, role: 'entry' },
      { id: 1, x: 13, y: 2, w: 5, h: 5, role: 'guard' },
    ],
    foes: [
      {
        id: '0:1:0',
        tier: 'room',
        label: 'fixture-trainer',
        room: 1,
        cell: 4 * width + 13,
        facing: 3,
        sight: 4,
      },
    ],
    stashes: [{ id: '0:1:stash', room: 1, cell: 2 * width + 17, branch: false }],
    puzzles: [],
    doors: [],
  };
}
