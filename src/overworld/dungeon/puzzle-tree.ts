import type AleaRNG from '../../core/alea';

/**
 * The shapes a reworked puzzle is drawn from before any tile is laid
 * (docs/strategy/dungeon-puzzles.md, "Direction"): a tree of places the
 * walker can stand, rooted at the entrance with one leaf as the exit; a
 * list, the tree with no branches; and a dense path through a rectangle
 * of cells, for thin ice. Each is pure and draws only from the `AleaRNG`
 * it is handed.
 */

/** A tree over nodes 0 to n - 1, rooted at node 0 */
export interface PuzzleTree {
  /** Each node's parent, -1 for the root */
  parent: number[];
  /** Each node's children, in the order they were attached */
  children: number[][];
  /** The leaf the solution ends at */
  exit: number;
  /** The nodes from the root to the exit, both included: the solution */
  path: number[];
}

/**
 * How many nodes of each kind a tree holds. They are numbered in this
 * order: the spine first (0 the root, `spine - 1` the exit), then the
 * branches, then the leaves.
 */
export interface TreeShape {
  /** Nodes on the way from the root to the exit, both included */
  spine: number;
  /** Nodes off the way that may grow children of their own */
  branches?: number;
  /** Nodes off the way that stay leaves, such as a dead end holding a stash */
  leaves?: number;
}

/**
 * A random tree of `shape`: the spine is the solution, and every other
 * node hangs off a spine node or a branch, never off the exit, so the
 * exit stays a leaf.
 */
export function drawTree(rng: AleaRNG, shape: TreeShape): PuzzleTree {
  const branches = shape.branches ?? 0;
  const leaves = shape.leaves ?? 0;
  const count = shape.spine + branches + leaves;
  if (shape.spine < 1 || (shape.spine < 2 && count > 1)) {
    throw new Error('A tree with nodes off its spine needs a spine of two nodes or more');
  }
  const parent: number[] = [];
  const children: number[][] = [];
  for (let node = 0; node < count; node++) {
    parent.push(-1);
    children.push([]);
  }

  // The spine runs from the root to the exit in order
  const exit = shape.spine - 1;
  const path: number[] = [];
  for (let node = 0; node < shape.spine; node++) {
    path.push(node);
    if (node > 0) {
      parent[node] = node - 1;
      children[node - 1].push(node);
    }
  }

  // Branches hang off any node already in the tree but the exit, so they can chain
  const hosts: number[] = path.slice(0, exit);
  for (let node = shape.spine; node < shape.spine + branches; node++) {
    const host = hosts[Math.floor(rng.random() * hosts.length)];
    parent[node] = host;
    children[host].push(node);
    hosts.push(node);
  }

  // Leaves hang off a spine node or a branch and take no children
  for (let node = shape.spine + branches; node < count; node++) {
    const host = hosts[Math.floor(rng.random() * hosts.length)];
    parent[node] = host;
    children[host].push(node);
  }
  return { parent, children, exit, path };
}

/** The degenerate tree: `count` nodes in one line, the last the exit */
export function drawList(count: number): PuzzleTree {
  const parent: number[] = [];
  const children: number[][] = [];
  const path: number[] = [];
  for (let node = 0; node < count; node++) {
    parent.push(node - 1);
    children.push(node + 1 < count ? [node + 1] : []);
    path.push(node);
  }
  return { parent, children, exit: count - 1, path };
}

/** Whether a node of a tree has no children */
export function isLeaf(tree: PuzzleTree, node: number): boolean {
  return tree.children[node].length === 0;
}

export interface DensePathOptions {
  /**
   * The most cells the path may run in one straight line. A long straight
   * run is a thin corridor: the walker has no turn to get wrong along it.
   * By default `getDenseStraight(w, h)`.
   */
  straight?: number;
  /** Paths drawn before giving up */
  tries?: number;
}

/**
 * The longest straight run a dense path through a `w` by `h` rectangle
 * allows by default: 5 cells, or one more than a third of the longer
 * side in a large room, where a random path through every cell rarely
 * keeps under 5
 */
export function getDenseStraight(w: number, h: number): number {
  return Math.max(5, Math.ceil(Math.max(w, h) / 3) + 1);
}

/**
 * A self-avoiding path through every cell of a `w` by `h` rectangle, from
 * `start` to `end` (cells as `y * w + x`), turning often: no straight run
 * passes `options.straight` cells. Null when no such path exists (the
 * grid's colouring rules it out) or none was found within the tries.
 *
 * It starts from a snake through the rows and reshapes it with backbite
 * moves, each of which joins an end of the path to a cell beside it and
 * reverses the stretch between, then walks each end onto its doorway.
 */
export function drawDensePath(
  rng: AleaRNG,
  w: number,
  h: number,
  start: number,
  end: number,
  options: DensePathOptions = {},
): number[] | null {
  const size = w * h;
  const straight = options.straight ?? getDenseStraight(w, h);
  const tries = options.tries ?? 64;
  if (!canCoverBetween(w, h, start, end)) {
    return null;
  }

  // The snake: left to right on even rows, right to left on odd ones
  const path: number[] = [];
  for (let y = 0; y < h; y++) {
    for (let step = 0; step < w; step++) {
      path.push(y * w + (y % 2 === 0 ? step : w - 1 - step));
    }
  }
  // A backbite move keeps each end's colour, so the head starts on the colour of `start`
  if (getColour(path[0], w) !== getColour(start, w)) {
    path.reverse();
  }
  const place = new Int32Array(size);
  for (let at = 0; at < size; at++) {
    place[path[at]] = at;
  }
  const walk = { rng, w, h, path, place };

  for (let attempt = 0; attempt < tries; attempt++) {
    // Mix the path, then walk the head onto `start` and the tail onto `end`; a tail move keeps the head.
    // Later tries start from a path already mixed, so they mix less
    for (let move = 0; move < size * (attempt === 0 ? 8 : 2); move++) {
      biteBack(walk, rng.random() < 0.5);
    }
    if (!steerEnd(walk, true, start, size * 40) || !steerEnd(walk, false, end, size * 40)) {
      continue;
    }
    if (measureStraightRun(path) <= straight) {
      return [...path];
    }
  }
  return null;
}

/** The most cells a path through a grid runs in one straight line. A path of one cell runs one. */
export function measureStraightRun(path: readonly number[]): number {
  let longest = Math.min(path.length, 1);
  let run = 1;
  let heading = 0;
  for (let at = 1; at < path.length; at++) {
    const step = path[at] - path[at - 1];
    run = at > 1 && step === heading ? run + 1 : 2;
    heading = step;
    longest = Math.max(longest, run);
  }
  return longest;
}

/**
 * Whether the colouring of a `w` by `h` grid lets a path through every
 * cell run from `start` to `end`. Colour the cells like a chessboard: an
 * even count needs ends of two colours, an odd count needs both on the
 * colour of the corners.
 */
function canCoverBetween(w: number, h: number, start: number, end: number): boolean {
  const size = w * h;
  if (start < 0 || end < 0 || start >= size || end >= size) {
    return false;
  }
  if (size === 1) {
    return start === end;
  }
  const one = getColour(start, w);
  const two = getColour(end, w);
  if (size % 2 === 0) {
    return one !== two;
  }
  return one === 0 && two === 0 && start !== end;
}

/** A cell's colour on the chessboard colouring, 0 on the corner cell 0 */
function getColour(cell: number, w: number): number {
  return ((cell % w) + Math.floor(cell / w)) % 2;
}

/** Each way's step across and down: north, east, south, west */
const STEP_X = [0, 1, 0, -1];
const STEP_Y = [-1, 0, 1, 0];

interface PathWalk {
  rng: AleaRNG;
  w: number;
  h: number;
  path: number[];
  /** Each cell's place along `path` */
  place: Int32Array;
}

/**
 * One backbite move at the head or the tail: a cell beside that end is
 * joined to it, and the stretch between them is reversed, so another
 * cell becomes the end. Every cell stays on the path once.
 */
function biteBack(walk: PathWalk, head: boolean): void {
  const { rng, w, h, path, place } = walk;
  const last = path.length - 1;
  const tip = head ? path[0] : path[last];
  const x = tip % w;
  const y = Math.floor(tip / w);

  // A neighbour on the grid, drawn among the four ways; off the grid the move is lost
  const way = Math.floor(rng.random() * 4);
  const nx = x + STEP_X[way];
  const ny = y + STEP_Y[way];
  if (nx < 0 || ny < 0 || nx >= w || ny >= h) {
    return;
  }
  const at = place[ny * w + nx];

  // The head reverses everything before the neighbour; the tail everything after it
  const [from, to] = head ? [0, at - 1] : [at + 1, last];
  for (let one = from, two = to; one < two; one++, two--) {
    const kept = path[one];
    path[one] = path[two];
    path[two] = kept;
    place[path[one]] = one;
    place[path[two]] = two;
  }
}

/** Backbite moves at one end until it stands on `cell`, within `budget` moves */
function steerEnd(walk: PathWalk, head: boolean, cell: number, budget: number): boolean {
  const last = walk.path.length - 1;
  for (let move = 0; move < budget; move++) {
    if ((head ? walk.path[0] : walk.path[last]) === cell) {
      return true;
    }
    biteBack(walk, head);
  }
  return (head ? walk.path[0] : walk.path[last]) === cell;
}
