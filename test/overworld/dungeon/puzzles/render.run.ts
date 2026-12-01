import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { describe, it } from 'vitest';
import AleaRNG from '../../../../src/core/alea';
import {
  type Direction,
  type Floor,
  FloorTile,
  type FoeSpec,
  generateFloor,
  isTile,
} from '../../../../src/overworld/dungeon/floor';
import { hasKeys, turnDirection } from '../../../../src/overworld/dungeon/grid-search';
import {
  readBoulderRoom,
  readBoulderState,
} from '../../../../src/overworld/dungeon/puzzles/boulders';
import {
  readLaneDirection,
  readRidePath,
  readSpinnerFacing,
  readSpinnerTurns,
} from '../../../../src/overworld/dungeon/puzzles/conveyors';
import { readGateRoom } from '../../../../src/overworld/dungeon/puzzles/gates';
import {
  type BuiltRoom,
  type PuzzleRoomSpec,
  type PuzzleState,
  PuzzleTheme,
  getPuzzle,
  getPuzzleSize,
  getPuzzleThemes,
  isWing,
  registerPuzzle,
} from '../../../../src/overworld/dungeon/puzzles/index';
import { readLedgeRoom } from '../../../../src/overworld/dungeon/puzzles/ledges';
import {
  findClueExit,
  getClueRocks,
  readClueChain,
  readClueLinks,
} from '../../../../src/overworld/dungeon/puzzles/clues';
import { readStoneState } from '../../../../src/overworld/dungeon/puzzles/stones';
import { createSizedTestPuzzle, createWingTestPuzzle } from './fixture-themes';

/**
 * `pnpm puzzles:render <dir>`: one top-down PNG per registered puzzle
 * theme, three sample rooms side by side (depths 0, 3 and 6), with the
 * solver's route drawn from IN to OUT. A floor-level theme draws its
 * whole wing. The two stand-in themes of `fixture-themes.ts` are drawn
 * too, so the size and wing paths have a picture. Run through vitest for
 * `import.meta.glob`, with its own config (`vitest.render.ts`), so it
 * never runs with the unit tests.
 */

const OUT = process.env.PUZZLES_RENDER_DIR ?? '';
/** Depths drawn; `RENDER_DEPTHS=0,3,7` picks others */
const DEPTHS = process.env.RENDER_DEPTHS
  ? process.env.RENDER_DEPTHS.split(',').map(Number)
  : [0, 3, 6];

const NAMES: Partial<Record<number, string>> = {
  [PuzzleTheme.Plain]: 'plain',
  [PuzzleTheme.Ice]: 'ice',
  [PuzzleTheme.Boulders]: 'boulders',
  [PuzzleTheme.Gates]: 'gates',
  [PuzzleTheme.Pads]: 'pads',
  [PuzzleTheme.Conveyors]: 'conveyors',
  [PuzzleTheme.Barriers]: 'barriers',
  [PuzzleTheme.Cracked]: 'cracked',
  [PuzzleTheme.Dark]: 'dark',
  [PuzzleTheme.Ledges]: 'ledges',
  [PuzzleTheme.Stones]: 'stones',
  [PuzzleTheme.Clues]: 'clues',
  [PuzzleTheme.Currents]: 'currents',
  100: 'test-sized',
  101: 'test-wing',
};

const COLOURS: Partial<Record<FloorTile, string>> = {
  [FloorTile.Wall]: '#3a3540',
  [FloorTile.Floor]: '#e9dcc0',
  [FloorTile.Ledge]: '#c9b48a',
  [FloorTile.Ice]: '#bfe6f5',
  [FloorTile.Pit]: '#111014',
  [FloorTile.Cracked]: '#d8c49a',
  [FloorTile.Dark]: '#6d6577',
  [FloorTile.Arrow]: '#e9dcc0',
  [FloorTile.Pad]: '#e9dcc0',
  [FloorTile.Boulder]: '#e9dcc0',
  [FloorTile.Switch]: '#e9dcc0',
  [FloorTile.Barrier]: '#f2a65a',
  [FloorTile.Gate]: '#e9dcc0',
  [FloorTile.Door]: '#a0522d',
  [FloorTile.Block]: '#7a6a55',
  [FloorTile.BarrierA]: '#f28b82',
  [FloorTile.BarrierB]: '#8ab4f8',
  [FloorTile.ButtonA]: '#e9dcc0',
  [FloorTile.ButtonB]: '#e9dcc0',
  [FloorTile.Spinner]: '#e9dcc0',
  [FloorTile.Stop]: '#d98c78',
  [FloorTile.Stone]: '#e9dcc0',
  [FloorTile.Hole]: '#111014',
  [FloorTile.Current]: '#2e76b4',
  [FloorTile.Sandbar]: '#eedaa4',
};

/** Each way's step across and down: north, east, south, west */
const STEP_X = [0, 1, 0, -1];
const STEP_Y = [-1, 0, 1, 0];

const FIGHTS: FoeSpec[] = [
  { tier: 'room', label: 'one' },
  { tier: 'horde', label: 'two' },
  { tier: 'guard', label: 'guard' },
];

/** One drawn sample: what it shows and the SVG body at its own origin */
interface Sample {
  title: string;
  width: number;
  height: number;
  body: string;
}

/** A room as the floor hands it over, built by the theme, sized from the theme's own range */
function buildSample(spec: PuzzleRoomSpec, depth: number): { built: BuiltRoom; height: number } {
  const [minW, maxW, minH, maxH] = getPuzzleSize(spec);
  const shape = new AleaRNG(`render:shape:${spec.theme}:${depth}`);
  const w = minW + Math.floor(shape.random() * (maxW - minW + 1));
  const h = minH + Math.floor(shape.random() * (maxH - minH + 1));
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

  // The doorway cells outside the room, so the picture shows where the corridors meet it
  const outside = across
    ? [room.entry - 1, room.exit + 1]
    : [room.entry - width, room.exit + width];
  for (const cell of outside) {
    tiles[cell] = FloorTile.Floor;
  }
  const built = spec.build(new AleaRNG(`render:${spec.theme}:${depth}`), room, depth, tiles, width);
  return { built, height };
}

/** The walker's states along the solver's moves, the start first */
function replayRoute(spec: PuzzleRoomSpec, built: BuiltRoom, moves: Direction[]): PuzzleState[] {
  const states = [built.start];
  for (const move of moves) {
    states.push(spec.step(built, states[states.length - 1], move).state);
  }
  return states;
}

/** Numbers stored on an `extra` under `key`, or none */
function readNumbers(extra: unknown, key: string): number[] {
  if (!hasKeys(extra, [key]) || !Array.isArray(extra[key])) {
    return [];
  }
  const numbers: number[] = [];
  for (const value of extra[key]) {
    numbers.push(Number(value));
  }
  return numbers;
}

/** Calls `read` and gives null when the room is not that theme's */
function tryRead<T>(read: () => T): T | null {
  try {
    return read();
  } catch {
    return null;
  }
}

/** Draws a built room (or a whole floor) with its theme's pieces and the route */
function drawSample(
  spec: PuzzleRoomSpec,
  built: BuiltRoom,
  height: number,
  title: string,
  size: number,
  floor: Floor | null,
): Sample {
  const { tiles, width } = built;
  const parts: string[] = [];
  const half = size / 2;
  function getCentre(cell: number): [number, number] {
    return [(cell % width) * size + half, Math.floor(cell / width) * size + half];
  }

  // Tiles, with the ledge room's levels shaded
  const ledges = tryRead(() => readLedgeRoom(built));
  const { room } = built;
  for (let cell = 0; cell < width * height; cell++) {
    const x = (cell % width) * size;
    const y = Math.floor(cell / width) * size;
    let fill = COLOURS[tiles[cell] as FloorTile] ?? '#ff00ff';
    const rx = (cell % width) - room.x;
    const ry = Math.floor(cell / width) - room.y;
    const inside = rx >= 0 && ry >= 0 && rx < room.w && ry < room.h;
    if (ledges && inside && !isTile(tiles, cell, FloorTile.Wall)) {
      const level = ledges.levels[ry * room.w + rx] ?? 0;
      fill = level === 0 ? fill : `hsl(40, 30%, ${Math.max(35, 80 + level * 12)}%)`;
    }
    parts.push(
      `<rect x="${x}" y="${y}" width="${size}" height="${size}" fill="${fill}" stroke="#0002"/>`,
    );
    const [cx, cy] = getCentre(cell);
    if (ledges && inside && !isTile(tiles, cell, FloorTile.Wall)) {
      const level = ledges.levels[ry * room.w + rx] ?? 0;
      if (level !== 0) {
        parts.push(
          `<text x="${cx}" y="${cy + 4}" font-size="${size * 0.4}" text-anchor="middle" fill="#0008">${level}</text>`,
        );
      }
    }
    if (isTile(tiles, cell, FloorTile.BarrierA) || isTile(tiles, cell, FloorTile.BarrierB)) {
      const letter = isTile(tiles, cell, FloorTile.BarrierA) ? 'A' : 'B';
      parts.push(
        `<text x="${cx}" y="${cy + size * 0.18}" font-size="${size * 0.5}" font-weight="700" text-anchor="middle" fill="#fff">${letter}</text>`,
      );
    }
    if (isTile(tiles, cell, FloorTile.ButtonA) || isTile(tiles, cell, FloorTile.ButtonB)) {
      // A button in its set's colour, ringed in white; the start has A open, so red is drawn pressed (hollow) and blue live
      const red = isTile(tiles, cell, FloorTile.ButtonA);
      const colour = red ? '#e24c4c' : '#467ce2';
      const r = size * 0.36;
      parts.push(
        red
          ? `<circle cx="${cx}" cy="${cy}" r="${r}" fill="#ffffff" stroke="${colour}" stroke-width="3"/><circle cx="${cx}" cy="${cy}" r="${r * 0.4}" fill="${colour}" opacity="0.45"/>`
          : `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${colour}" stroke="#fff" stroke-width="2.5"/><circle cx="${cx}" cy="${cy}" r="${r + 1.5}" fill="none" stroke="#222" stroke-width="1.5"/>`,
      );
    }
    if (isTile(tiles, cell, FloorTile.Switch)) {
      parts.push(
        `<rect x="${cx - size * 0.25}" y="${cy - size * 0.25}" width="${size * 0.5}" height="${size * 0.5}" rx="3" fill="#d4a017" stroke="#5a4500"/>`,
      );
    }
    if (isTile(tiles, cell, FloorTile.Cracked)) {
      parts.push(
        `<path d="M${cx - half * 0.6},${cy - half * 0.5} L${cx},${cy} L${cx - half * 0.2},${cy + half * 0.6} M${cx},${cy} L${cx + half * 0.6},${cy - half * 0.2}" stroke="#7a5a2a" fill="none"/>`,
      );
    }
  }

  // Ramps of a ledge room
  for (const cell of ledges?.ramps ?? []) {
    const [cx, cy] = getCentre(cell);
    parts.push(
      `<text x="${cx}" y="${cy + size * 0.18}" font-size="${size * 0.45}" font-weight="700" text-anchor="middle" fill="#2e7d32">R</text>`,
    );
  }

  // Stops carry a small square, so they read as stops and not as shade
  for (let cell = 0; cell < tiles.length; cell++) {
    if (isTile(tiles, cell, FloorTile.Stop)) {
      const [cx, cy] = getCentre(cell);
      parts.push(
        `<rect x="${cx - size * 0.18}" y="${cy - size * 0.18}" width="${size * 0.36}" height="${size * 0.36}" fill="#fff6e8" stroke="#7a3b2e" stroke-width="1.5"/>`,
      );
    }
  }

  // Arrows and spinners point the way they send the walker
  for (let cell = 0; cell < tiles.length; cell++) {
    const spin = isTile(tiles, cell, FloorTile.Spinner);
    let facing: Direction | null = null;
    if (spin) {
      facing = tryRead(() => readSpinnerFacing(built, cell, 0));
    } else if (isTile(tiles, cell, FloorTile.Arrow)) {
      facing = tryRead(() => readLaneDirection(built, cell));
    }
    if (facing === null) {
      continue;
    }
    const [cx, cy] = getCentre(cell);
    if (spin) {
      parts.push(
        `<circle cx="${cx}" cy="${cy}" r="${half * 0.85}" fill="none" stroke="#c0392b" stroke-width="2"/>`,
      );
    }
    parts.push(
      `<path d="M${cx - half * 0.5},${cy + half * 0.45} L${cx},${cy - half * 0.55} L${cx + half * 0.5},${cy + half * 0.45} Z" fill="${spin ? '#c0392b' : '#e67e22'}" transform="rotate(${facing * 90} ${cx} ${cy})"/>`,
    );
  }

  // Pads, each pair joined by a dashed curve; the pairs the solution lands on are drawn bold, the rest faint
  const links = built.theme === PuzzleTheme.Clues ? [] : readNumbers(built.extra, 'links');
  const chain = new Set<number>();
  const chainMoves = spec.solve(built);
  if (chainMoves) {
    for (const landed of replayRoute(spec, built, chainMoves)) {
      chain.add(landed.player);
    }
  }
  for (let at = 0; at + 1 < links.length; at += 2) {
    const [ax, ay] = getCentre(links[at]);
    const [bx, by] = getCentre(links[at + 1]);
    if (links[at] < links[at + 1]) {
      const mx = (ax + bx) / 2 + (by - ay) * 0.2;
      const my = (ay + by) / 2 - (bx - ax) * 0.2;
      const bold = chain.has(links[at]) || chain.has(links[at + 1]);
      parts.push(
        `<path d="M${ax},${ay} Q${mx},${my} ${bx},${by}" fill="none" stroke="#8a4fd0" stroke-width="${bold ? 2.5 : 1}" stroke-opacity="${bold ? 1 : 0.5}" stroke-dasharray="5 4"/>`,
      );
    }
  }
  for (let cell = 0; cell < tiles.length; cell++) {
    if (isTile(tiles, cell, FloorTile.Pad)) {
      const [cx, cy] = getCentre(cell);
      parts.push(
        `<circle cx="${cx}" cy="${cy}" r="${half * 0.7}" fill="#8a4fd0" stroke="#e5d3ff" stroke-width="2"/>`,
      );
    }
  }

  // A clue wing: each rock, and every exit labelled with where it leads
  if (built.theme === PuzzleTheme.Clues && isWing(room)) {
    const clues = readClueChain(built);
    const table = readClueLinks(built);
    const compass = ['N', 'E', 'S', 'W'];

    for (const [index, clue] of clues.rooms.entries()) {
      const wingRoom = room.rooms[clue.room];
      const last = index + 1 === clues.rooms.length;

      for (const cell of clue.rocks) {
        const [cx, cy] = getCentre(cell);
        parts.push(
          `<circle cx="${cx}" cy="${cy}" r="${half * 0.78}" fill="#8d6e63" stroke="#4e342e" stroke-width="2"/>`,
        );
      }
      parts.push(
        `<text x="${(wingRoom.x + 0.3) * size}" y="${(wingRoom.y - 0.3) * size}" font-size="${size * 0.9}" font-weight="700" fill="#f4e8d0">room ${index + 1}: ${getClueRocks(clue.right)} rocks = ${compass[clue.right]}</text>`,
      );
      for (const direction of [0, 1, 2, 3] as const) {
        const pad = findClueExit(wingRoom, direction, width);
        let where = '1';

        if (direction === clue.right) {
          where = last ? 'OUT' : String(index + 2);
        } else if (direction === (clue.right + 2) % 4) {
          where = room.rooms[clue.end].role;
        }
        const [px, py] = getCentre(pad);
        parts.push(
          `<text x="${px}" y="${py + size * 0.3}" font-size="${size * 0.8}" font-weight="700" text-anchor="middle" fill="#fff" stroke="#3b1d6e" stroke-width="3" paint-order="stroke">${where}</text>`,
        );
      }
    }
    // Each landing cell as a small dot
    for (const landing of table.values()) {
      const [lx, ly] = getCentre(landing);
      parts.push(`<circle cx="${lx}" cy="${ly}" r="${half * 0.3}" fill="#e67e22" stroke="#fff"/>`);
    }

    // The lobby's pad leads to room 1, and a dead end's pad leads back
    for (const pad of table.keys()) {
      const px = pad % width;
      const py = Math.floor(pad / width);
      const host = room.rooms.find(
        (one) => px >= one.x && px < one.x + one.w && py >= one.y && py < one.y + one.h,
      );

      if (host?.role === 'entry' || host?.role === 'stash' || host?.role === 'fight') {
        const [cx, cy] = getCentre(pad);
        parts.push(
          `<text x="${cx}" y="${cy + size * 0.3}" font-size="${size * 0.8}" font-weight="700" text-anchor="middle" fill="#fff" stroke="#3b1d6e" stroke-width="3" paint-order="stroke">${host.role === 'entry' ? '1' : 'back'}</text>`,
        );
      }
    }
  }

  // Boulders where they start, and a boulder room's barriers
  const boulders = tryRead(() => readBoulderState(built, null));
  const boulderRoom = tryRead(() => readBoulderRoom(built));
  for (const cell of boulderRoom?.barriers ?? []) {
    const [cx, cy] = getCentre(cell);
    parts.push(
      `<rect x="${cx - half}" y="${cy - half * 0.3}" width="${size}" height="${half * 0.6}" fill="#f2a65a"/>`,
    );
  }
  for (const cell of boulders?.boulders ?? []) {
    const [cx, cy] = getCentre(cell);
    parts.push(
      `<circle cx="${cx}" cy="${cy}" r="${half * 0.8}" fill="#8d6e63" stroke="#4e342e" stroke-width="2"/>`,
    );
  }

  // Gates: the post and each arm as placed
  const gates = tryRead(() => readGateRoom(built));
  for (const gate of gates?.gates ?? []) {
    const [px, py] = getCentre(gate.pivot);
    for (const arm of gate.arms) {
      const way = turnDirection(arm, 0);
      const dx = STEP_X[way] * size;
      const dy = STEP_Y[way] * size;
      parts.push(
        `<line x1="${px}" y1="${py}" x2="${px + dx}" y2="${py + dy}" stroke="#2f6fd6" stroke-width="${size * 0.3}" stroke-linecap="round"/>`,
      );
    }
    parts.push(`<circle cx="${px}" cy="${py}" r="${half * 0.5}" fill="#1c3f7a"/>`);
  }

  // A wing's foes and stashes
  for (const foe of floor?.foes ?? []) {
    const [cx, cy] = getCentre(foe.cell);
    const letter = { room: 'T', horde: 'H', guard: 'G', boss: 'B' }[foe.tier];
    parts.push(
      `<circle cx="${cx}" cy="${cy}" r="${half * 0.8}" fill="#455a64"/><text x="${cx}" y="${cy + size * 0.17}" font-size="${size * 0.5}" font-weight="700" text-anchor="middle" fill="#fff">${letter}</text>`,
    );
  }
  for (const stash of floor?.stashes ?? []) {
    const [cx, cy] = getCentre(stash.cell);
    parts.push(
      `<rect x="${cx - half * 0.7}" y="${cy - half * 0.55}" width="${size * 0.7}" height="${size * 0.55}" fill="#f1c40f" stroke="#7d6608" stroke-width="2"/>`,
    );
  }

  // A conveyor room's route follows each ride cell by cell, bends and all, and numbers each landing
  if (built.theme === PuzzleTheme.Conveyors || built.theme === PuzzleTheme.Currents) {
    const ridden = spec.solve(built);
    let state = built.start;

    for (const [at, move] of (ridden ?? []).entries()) {
      const cells = readRidePath(built, state.player, move, readSpinnerTurns(state));
      const points: string[] = [];

      for (const cell of cells) {
        const [cx, cy] = getCentre(cell);
        points.push(`${cx},${cy}`);
      }
      state = spec.step(built, state, move).state;
      parts.push(
        `<polyline points="${points.join(' ')}" fill="none" stroke="#1e9e4a" stroke-width="4" stroke-linejoin="round" stroke-opacity="0.85"/>`,
      );

      const [lx, ly] = getCentre(state.player);
      parts.push(
        `<circle cx="${lx}" cy="${ly}" r="${half * 0.45}" fill="#1e9e4a" stroke="#fff" stroke-width="1.5"/><text x="${lx}" y="${ly + size * 0.13}" font-size="${size * 0.36}" font-weight="700" text-anchor="middle" fill="#fff">${at + 1}</text>`,
      );
    }
  }

  // A stone room: each stone where it starts, then the walker's route with the pushes numbered
  if (built.theme === PuzzleTheme.Stones) {
    const stones = tryRead(() => readStoneState(built, null));
    for (const cell of stones?.stones ?? []) {
      const [cx, cy] = getCentre(cell);
      parts.push(
        `<circle cx="${cx}" cy="${cy}" r="${half * 0.8}" fill="#8d6e63" stroke="#4e342e" stroke-width="2"/>`,
      );
    }
    const walked = spec.solve(built);
    let state = built.start;
    let push = 0;
    const path: string[] = [];
    const marks: string[] = [];
    for (const move of walked ?? []) {
      const next = spec.step(built, state, move);
      const [wx, wy] = getCentre(next.state.player);
      path.push(`${wx},${wy}`);
      if (next.changed.length > 0) {
        // A push: the stone left the walker's new cell and came to rest on the other changed cell
        push++;
        const [sx, sy] = getCentre(next.changed[0]);
        const [lx, ly] = getCentre(next.changed[1]);
        marks.push(
          `<line x1="${sx}" y1="${sy}" x2="${lx}" y2="${ly}" stroke="#e67e22" stroke-width="5" stroke-linecap="round"/>`,
          `<circle cx="${lx}" cy="${ly}" r="${half * 0.5}" fill="#e67e22" stroke="#fff" stroke-width="1.5"/><text x="${lx}" y="${ly + size * 0.14}" font-size="${size * 0.4}" font-weight="700" text-anchor="middle" fill="#fff">${push}</text>`,
        );
      }
      state = next.state;
    }
    parts.push(
      `<polyline points="${path.join(' ')}" fill="none" stroke="#1e9e4a" stroke-width="2.5" stroke-opacity="0.7" stroke-linejoin="round"/>`,
      ...marks,
    );
  }

  // A current room: each current cell shows a chevron pointing the way it flows; the shortest
  // way is drawn by the ride branch above
  if (built.theme === PuzzleTheme.Currents) {
    for (let cell = 0; cell < tiles.length; cell++) {
      const way = isTile(tiles, cell, FloorTile.Current)
        ? tryRead(() => readLaneDirection(built, cell))
        : null;

      if (way == null) {
        continue;
      }

      const [cx, cy] = getCentre(cell);

      parts.push(
        `<path d="M${cx - half * 0.5},${cy + half * 0.3} L${cx},${cy - half * 0.35} L${cx + half * 0.5},${cy + half * 0.3}" fill="none" stroke="#d6f0fc" stroke-width="${size * 0.1}" stroke-linecap="round" stroke-linejoin="round" transform="rotate(${way * 90} ${cx} ${cy})"/>`,
      );
    }
  }

  // The route: a line through each step's cell. A move that lands off its own row and column, or
  // on a pad, is a jump or a ride and is drawn dashed; a slide along a line stays solid
  const moves = spec.solve(built);
  if (
    moves &&
    built.theme !== PuzzleTheme.Conveyors &&
    built.theme !== PuzzleTheme.Stones &&
    built.theme !== PuzzleTheme.Currents
  ) {
    const states = replayRoute(spec, built, moves);
    for (let at = 1; at < states.length; at++) {
      const from = states[at - 1].player;
      const to = states[at].player;
      if (from === to) {
        continue;
      }
      const [ax, ay] = getCentre(from);
      const [bx, by] = getCentre(to);
      const inLine =
        from % width === to % width || Math.floor(from / width) === Math.floor(to / width);
      const jump = !inLine || isTile(tiles, to, FloorTile.Pad);
      const dash = jump ? ' stroke-dasharray="4 4"' : '';
      parts.push(
        `<line x1="${ax}" y1="${ay}" x2="${bx}" y2="${by}" stroke="#1e9e4a" stroke-width="3"${dash}/>`,
      );
      parts.push(`<circle cx="${bx}" cy="${by}" r="3" fill="#1e9e4a"/>`);
    }
  }

  // IN and OUT
  for (const [cell, label, fill] of [
    [room.entry, 'IN', '#1e9e4a'],
    [room.exit, 'OUT', '#b71c1c'],
  ] as const) {
    const [cx, cy] = getCentre(cell);
    parts.push(
      `<circle cx="${cx}" cy="${cy}" r="${half * 0.9}" fill="${fill}" stroke="#fff" stroke-width="2"/><text x="${cx}" y="${cy + size * 0.15}" font-size="${size * (label === 'IN' ? 0.45 : 0.34)}" font-weight="700" text-anchor="middle" fill="#fff">${label}</text>`,
    );
  }
  const length = moves ? `${moves.length} moves` : 'unsolved';
  return {
    title: `${title} · ${length}`,
    width: width * size,
    height: height * size,
    body: parts.join('\n'),
  };
}

/** Three samples of a theme side by side, each under its title */
function composeSheet(name: string, samples: Sample[]): string {
  const gap = 24;
  let width = gap;
  let height = 0;
  for (const sample of samples) {
    width += sample.width + gap;
    height = Math.max(height, sample.height);
  }
  const parts: string[] = [];
  let x = gap;
  for (const sample of samples) {
    parts.push(`<text x="${x}" y="52" font-size="15" font-weight="700">${sample.title}</text>`);
    parts.push(`<g transform="translate(${x},64)">${sample.body}</g>`);
    x += sample.width + gap;
  }
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height + 64 + gap}" font-family="system-ui, sans-serif">`,
    `<rect width="100%" height="100%" fill="#fff"/>`,
    `<text x="${gap}" y="26" font-size="20" font-weight="700">${name}</text>`,
    ...parts,
    '</svg>',
  ].join('\n');
}

/** A theme's three samples: rooms, or for a floor-level theme whole wings */
function drawTheme(spec: PuzzleRoomSpec): Sample[] {
  const samples: Sample[] = [];
  for (const depth of DEPTHS) {
    if (spec.wing) {
      const floor = generateFloor({
        seedKey: `render:${spec.theme}`,
        floor: depth,
        kind: 1,
        theme: spec.theme,
        foes: FIGHTS,
      });
      const puzzle = floor.puzzles.at(0);
      if (puzzle) {
        samples.push(drawSample(spec, puzzle.built, floor.height, `depth ${depth}`, 14, floor));
      }
      continue;
    }
    const { built, height } = buildSample(spec, depth);
    samples.push(drawSample(spec, built, height, `depth ${depth}`, 30, null));
  }
  return samples;
}

describe.skipIf(OUT === '')('puzzle renders', () => {
  registerPuzzle(createSizedTestPuzzle());
  registerPuzzle(createWingTestPuzzle());
  mkdirSync(OUT, { recursive: true });

  for (const theme of getPuzzleThemes()) {
    const name = NAMES[theme] ?? `theme-${theme}`;
    it(`draws ${name}`, async () => {
      const svg = composeSheet(name, drawTheme(getPuzzle(theme)));
      await sharp(Buffer.from(svg), { density: 144 })
        .png()
        .toFile(join(OUT, `${name}.png`));

      // A current room also gets its depth 3 room drawn large, and the sheet as an overview
      if (theme === PuzzleTheme.Currents) {
        const spec = getPuzzle(theme);
        const { built, height } = buildSample(spec, 3);
        const big = drawSample(spec, built, height, 'depth 3', 44, null);

        await sharp(Buffer.from(composeSheet('currents, depth 3', [big])), { density: 96 })
          .png()
          .toFile(join(OUT, 'depth3.png'));
        await sharp(Buffer.from(svg), { density: 96 }).png().toFile(join(OUT, 'overview.png'));
      }

      // A clue wing also gets one floor at depth 3, drawn large enough to read each label
      if (theme === PuzzleTheme.Clues) {
        const spec = getPuzzle(theme);
        const floor = generateFloor({
          seedKey: `render:${theme}`,
          floor: 3,
          kind: 1,
          theme,
          foes: FIGHTS,
        });
        const [puzzle] = floor.puzzles;
        const big = drawSample(spec, puzzle.built, floor.height, 'depth 3', 28, floor);

        await sharp(Buffer.from(composeSheet(`${name}, depth 3`, [big])), { density: 96 })
          .png()
          .toFile(join(OUT, `${name}-depth3.png`));
      }
    });
  }
});
