import AleaRNG from '../../../../src/core/alea';
import { type Direction, FloorTile } from '../../../../src/overworld/dungeon/floor';
import { hasKeys } from '../../../../src/overworld/dungeon/grid-search';
import type {
  BuiltRoom,
  PuzzleRoomSpec,
  PuzzleState,
} from '../../../../src/overworld/dungeon/puzzles/index';

/**
 * Walking a built room through the theme's own `step`, for the three
 * hideout themes' tests: every state the walker can reach, whether any is
 * a trap, and the worst wrong choice, all read off `step` rather than a
 * theme's private search, so the two cannot drift apart.
 */

/** A room as the floor would hand it over: a rectangle of open floor with a doorway on two sides */
export function drawTestRoom(
  spec: PuzzleRoomSpec,
  depth: number,
  seed: number,
  name: string,
): BuiltRoom {
  const shape = new AleaRNG(`${name}:shape:${depth}:${seed}`);
  const w = 8 + Math.floor(shape.random() * 4);
  const h = 7 + Math.floor(shape.random() * 3);
  const width = w + 4;
  const height = h + 4;
  const across = shape.random() < 0.5;
  const room = {
    x: 2,
    y: 2,
    w,
    h,
    entry: across ? (2 + (h >> 1)) * width + 2 : 2 * width + 2 + (w >> 1),
    exit: across ? (2 + (h >> 1)) * width + 1 + w : (1 + h) * width + 2 + (w >> 1),
  };
  const tiles = new Uint8Array(width * height);

  for (let y = room.y; y < room.y + h; y++) {
    tiles.fill(FloorTile.Floor, y * width + room.x, y * width + room.x + w);
  }
  return spec.build(new AleaRNG(`${name}:${depth}:${seed}`), room, depth, tiles, width);
}

/** What a state is named by: its cell and the theme's own state, never the arrival that only says how it was reached */
function readKey(state: PuzzleState): string {
  const open = hasKeys(state.extra, ['open']) ? String(state.extra.open) : '';

  const turns = hasKeys(state.extra, ['turns']) ? String(state.extra.turns) : '';

  return `${state.player}|${open}|${turns}`;
}

export interface RoomWalk {
  /** States the walker can reach from `start` */
  states: number;
  /** Reachable states from which neither doorway can be reached again */
  trapped: number;
  /** The shortest way to the exit from `start`, or -1 */
  length: number;
  /** The most steps one move adds to the way still to go, over states that can still finish */
  regret: number;
}

/** Walk every state a room reaches from `start` through `spec.step` */
export function walkRoom(spec: PuzzleRoomSpec, built: BuiltRoom, start: PuzzleState): RoomWalk {
  const { room } = built;
  const keys = new Map<string, number>([[readKey(start), 0]]);
  const states: PuzzleState[] = [start];
  const edges: [number, number][] = [];

  for (let at = 0; at < states.length; at++) {
    for (const move of [0, 1, 2, 3] as Direction[]) {
      const next = spec.step(built, states[at], move).state;
      let found = keys.get(readKey(next));

      if (found == null) {
        found = states.length;
        keys.set(readKey(next), found);
        states.push(next);
      }
      edges.push([at, found]);
    }
  }

  // Backwards from a set of states: how many moves each is from one of them
  const reach = (from: (state: PuzzleState) => boolean): Int32Array => {
    const before: number[][] = states.map(() => []);
    const dist = new Int32Array(states.length).fill(-1);
    const queue: number[] = [];

    for (const [a, b] of edges) {
      before[b].push(a);
    }
    for (const [at, state] of states.entries()) {
      if (from(state)) {
        dist[at] = 0;
        queue.push(at);
      }
    }
    for (let head = 0; head < queue.length; head++) {
      for (const back of before[queue[head]]) {
        if (dist[back] < 0) {
          dist[back] = dist[queue[head]] + 1;
          queue.push(back);
        }
      }
    }
    return dist;
  };
  const toExit = reach((state) => state.player === room.exit);
  const toDoor = reach((state) => state.player === room.exit || state.player === room.entry);
  let regret = 0;

  for (const [a, b] of edges) {
    if (toExit[a] >= 0 && toExit[b] >= 0) {
      regret = Math.max(regret, toExit[b] - toExit[a]);
    }
  }
  return {
    states: states.length,
    trapped: toDoor.filter((steps) => steps < 0).length,
    length: toExit[0],
    regret,
  };
}

/** The same room entered by its exit doorway */
export function enterFromExit(built: BuiltRoom): PuzzleState {
  return { player: built.room.exit, extra: built.start.extra };
}
