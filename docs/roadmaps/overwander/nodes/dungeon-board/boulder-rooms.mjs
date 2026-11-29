// Boulder rooms: generate, then prove with an exact search over push states.
// A room is a grid of cells. '#' rock, '.' floor, 'O' hole, 'B' boulder, 'E' entry, 'X' exit.
// The player cannot walk into a hole. A boulder pushed into a hole fills it and the cell becomes floor.

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ROCK = 0, FLOOR = 1, HOLE = 2;

// Rock is drawn from paired tiles, so every rock cell must sit in some 2x2 square of rock.
// Cells outside the grid count as rock.
export function pairedWalls(tiles, W, H) {
  const rock = (x, y) => x < 0 || y < 0 || x >= W || y >= H || tiles[y * W + x] === ROCK;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (!rock(x, y)) continue;
    let held = false;
    for (const [dx, dy] of [[0, 0], [-1, 0], [0, -1], [-1, -1]]) {
      if (rock(x + dx, y + dy) && rock(x + dx + 1, y + dy) && rock(x + dx, y + dy + 1) && rock(x + dx + 1, y + dy + 1)) held = true;
    }
    if (!held) return false;
  }
  return true;
}

// Build a room: walls around, chasm walls two cells thick with one gap each (a hole on the
// entry side, floor beyond), rocks as 2x2 blocks, and boulders on the entry side.
export function buildRoom(random, spec) {
  const { w, h, entry, exit, chasms, boulders, rocks } = spec;
  const W = w + 2, H = h + 2;
  const tiles = new Uint8Array(W * H).fill(ROCK);
  for (let y = 1; y <= h; y++) for (let x = 1; x <= w; x++) tiles[y * W + x] = FLOOR;
  const start = entry[1] * W + entry[0];
  const goal = exit[1] * W + exit[0];
  tiles[start] = FLOOR;
  tiles[goal] = FLOOR;
  for (const [x, y] of spec.open ?? []) tiles[y * W + x] = FLOOR;
  const holes = [];
  for (const cx of chasms) {
    const gap = 1 + Math.floor(random() * h);
    for (let y = 1; y <= h; y++) {
      tiles[y * W + cx] = y === gap ? HOLE : ROCK;
      tiles[y * W + cx + 1] = y === gap ? FLOOR : ROCK;
    }
    holes.push(gap * W + cx);
  }
  const near = (c) => [c, c + 1, c - 1, c + W, c - W];
  const keep = new Set([...near(start), ...near(goal)]);
  for (const hole of holes) for (const c of [...near(hole), ...near(hole + 1), hole + 2]) keep.add(c);
  const open = (c) => tiles[c] === FLOOR && !keep.has(c);
  for (let i = 0; i < rocks; i++) {
    for (let t = 0; t < 60; t++) {
      const x = 1 + Math.floor(random() * (w - 1)), y = 1 + Math.floor(random() * (h - 1));
      const block = [y * W + x, y * W + x + 1, (y + 1) * W + x, (y + 1) * W + x + 1];
      if (block.every(open)) { for (const c of block) tiles[c] = ROCK; break; }
    }
  }
  const placed = [];
  // Boulders start on the entry's side of the first chasm, so every one used beyond it is carried through
  for (let i = 0; i < boulders; i++) {
    for (let t = 0; t < 200; t++) {
      const x = 1 + Math.floor(random() * (chasms[0] - 1)), y = 1 + Math.floor(random() * h);
      const c = y * W + x;
      if (open(c)) { placed.push(c); keep.add(c); break; }
    }
  }
  return { W, H, tiles, start, goal, holes, boulders: placed.sort((a, b) => a - b) };
}

// Exact search over push states: (boulders, filled holes, the player's region).
export function solve(room, cap = 300000) {
  const { W, tiles, start, goal, holes } = room;
  const DIRS = [-W, 1, W, -1];
  const holeIndex = new Map(holes.map((c, i) => [c, i]));
  const isDoor = (c) => c === start || c === goal;

  function walkable(c, bset, filled) {
    if (bset.has(c)) return false;
    const t = tiles[c];
    if (t === FLOOR) return true;
    if (t === HOLE) return (filled >> holeIndex.get(c)) & 1;
    return false;
  }
  function region(from, bset, filled) {
    const seen = new Set([from]);
    const stack = [from];
    let min = from;
    while (stack.length) {
      const c = stack.pop();
      for (const d of DIRS) {
        const n = c + d;
        if (n < 0 || n >= tiles.length || seen.has(n)) continue;
        if (!walkable(n, bset, filled)) continue;
        seen.add(n); stack.push(n); if (n < min) min = n;
      }
    }
    return { seen, min };
  }
  const key = (b, f, m) => `${b.join(',')}|${f}|${m}`;
  const first = region(start, new Set(room.boulders), 0);
  if (first.seen.has(goal)) return { solvable: true, pushes: [], states: 1, trivial: true };
  const startState = { b: room.boulders, f: 0, at: start, min: first.min };
  const seen = new Map([[key(startState.b, 0, first.min), null]]);
  let frontier = [startState];
  let states = 1;
  while (frontier.length) {
    const next = [];
    for (const s of frontier) {
      const bset = new Set(s.b);
      const reach = region(s.at, bset, s.f).seen;
      for (const b of s.b) {
        for (const d of DIRS) {
          const from = b - d, to = b + d;
          if (!reach.has(from)) continue;
          if (isDoor(to) || bset.has(to)) continue;
          const t = tiles[to];
          let nb, nf = s.f;
          if (t === FLOOR || (t === HOLE && (s.f >> holeIndex.get(to)) & 1)) {
            nb = s.b.map((x) => (x === b ? to : x)).sort((x, y) => x - y);
          } else if (t === HOLE) {
            nb = s.b.filter((x) => x !== b);
            nf = s.f | (1 << holeIndex.get(to));
          } else continue;
          const r = region(b, new Set(nb), nf);
          const k = key(nb, nf, r.min);
          if (seen.has(k)) continue;
          const state = { b: nb, f: nf, at: b, min: r.min, push: { boulder: b, dir: d, from }, prev: s };
          seen.set(k, s);
          states++;
          if (states > cap) return { solvable: false, capped: true, states };
          if (r.seen.has(goal)) {
            const pushes = [];
            for (let p = state; p.push; p = p.prev) pushes.unshift(p.push);
            return { solvable: true, pushes, states };
          }
          next.push(state);
        }
      }
    }
    frontier = next;
  }
  return { solvable: false, states };
}

// Count direction changes per boulder and how many boulders the solution moves.
export function shape(pushes, W) {
  const track = new Map();
  let turns = 0;
  for (const p of pushes) {
    // follow a boulder by where it now stands
    let id = null;
    for (const [k, v] of track) if (v.at === p.boulder) id = k;
    if (id == null) { id = track.size; track.set(id, { at: p.boulder, dir: null }); }
    const t = track.get(id);
    if (t.dir != null && t.dir !== p.dir) turns++;
    t.dir = p.dir; t.at = p.boulder + p.dir;
  }
  return { moved: track.size, turns };
}

export function pick(spec, band, seeds) {
  let best = null, tried = 0, solvableCount = 0;
  for (let seed = 1; seed <= seeds; seed++) {
    tried++;
    const room = buildRoom(rng(seed * 7919 + spec.salt), spec);
    if (room.boulders.length < spec.boulders) continue;
    if (!pairedWalls(room.tiles, room.W, room.H)) continue;
    const result = solve(room);
    if (!result.solvable || result.trivial) continue;
    solvableCount++;
    const n = result.pushes.length;
    if (n < band.min || n > band.max) continue;
    const s = shape(result.pushes, room.W);
    if (s.moved < band.moved || s.turns < band.turns) continue;
    const score = band.target ? -Math.abs(n - band.target.pushes) * 2 - Math.abs(s.turns - band.target.turns) * 3 : s.turns * 3 + n;
    if (!best || score > best.score) best = { seed, room, result, shape: s, score };
  }
  return { best, tried, solvableCount };
}
