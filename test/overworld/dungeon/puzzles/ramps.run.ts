import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { describe, it } from 'vitest';
import { FloorTile } from '../../../../src/data/overworld/dungeon-floors';
import type { DungeonRunRecord } from '../../../../src/model/dungeon-record';
import { type LedgeRamp, readLedgeRoom } from '../../../../src/overworld/dungeon/puzzles/ledges';
import { PuzzleTheme, getPuzzle } from '../../../../src/overworld/dungeon/puzzles/index';
import { drawRunFloor } from '../../../../src/overworld/dungeon/run-floor';

/** Scratch: samples of the ramp rooms (phase 1 of puzzle-ramps); `RAMP_KS=1,2 RAMP_OUT=dir` writes diagrams */
const BASE = 1796256000000;

function drawWindow(k: number) {
  const key = '2:3:0:0,0:13';
  const run = {
    id: 'x',
    ref: { kind: 3, key, cell: 13, windowAt: BASE + k },
    floor: 1,
    status: 'active',
    party: [],
    partner: null,
    seedKey: `${key}:${BASE + k}`,
    startedAt: 0,
    updatedAt: 0,
    beaten: [],
  } as unknown as DungeonRunRecord;
  const floor = drawRunFloor(run);
  return floor.puzzles.find((q) => q.theme === PuzzleTheme.Ledges) ?? null;
}

const CELL = 44;
const NAMES = ['north', 'east', 'south', 'west'];

function arrow(x: number, y: number, facing: number, colour: string, size = 14): string {
  const angle = facing * 90;
  return `<g transform="translate(${x} ${y}) rotate(${angle})"><path d="M0 ${-size} L${size * 0.8} ${size * 0.6} L0 ${size * 0.15} L${-size * 0.8} ${size * 0.6} Z" fill="${colour}" stroke="#fff" stroke-width="1.5"/></g>`;
}

function describeBranch(x: ReturnType<typeof readLedgeRoom>, decoy: LedgeRamp): string {
  // Follow the branch's ramps until a chain piece is reached
  const steps: string[] = [];
  let at = decoy.to;
  let guard = 0;
  while (x.pieces[at].order < 0 && guard++ < 12) {
    steps.push(`branch piece ${at}${x.pieces[at].reward ? ' (reward)' : ''}`);
    const out = x.ramps.find((r) => r.from === at && r.kind !== 'chain' && r.kind !== 'decoy');
    if (!out) break;
    at = out.to;
  }
  const end = x.pieces[at];
  const where = end.order === 0 ? 'the start' : `chain piece ${end.order}`;
  return `${steps.length ? steps.map((q) => q.replace('branch piece ', 'b')).join(' > ') + ' > ' : ''}back to ${where}`;
}

describe('checks', () => {
  it('forces the chain, strands nobody, times a room', () => {
    const spec = getPuzzle(PuzzleTheme.Ledges);
    let rooms = 0,
      bad = 0;
    for (let k = 0; k < 200; k++) {
      const p = drawWindow(k);
      if (!p) continue;
      const x = readLedgeRoom(p.built);
      if (x.pieces.length === 0) continue;
      rooms++;
      const { room, width } = p.built;
      const idx = (c: number) => (Math.floor(c / width) - room.y) * room.w + (c % width) - room.x;
      // reachability over cells
      const n = room.w * room.h;
      const nbr: number[][] = Array.from({ length: n }, () => []);
      for (let i = 0; i < n; i++) {
        const cell = (room.y + Math.floor(i / room.w)) * width + room.x + (i % room.w);
        for (const d of [0, 1, 2, 3] as const) {
          const to = spec.step(p.built, { player: cell, extra: null }, d).state.player;
          if (to !== cell) nbr[i].push(idx(to));
        }
      }
      const entry = idx(room.entry),
        exit = idx(room.exit);
      const seen = new Set([entry]);
      const q = [entry];
      while (q.length) {
        const c = q.pop()!;
        for (const m of nbr[c])
          if (!seen.has(m)) {
            seen.add(m);
            q.push(m);
          }
      }
      // reverse reach to entry
      const rev = new Set([entry]);
      let grew = true;
      while (grew) {
        grew = false;
        for (const c of seen)
          if (!rev.has(c) && nbr[c].some((m) => rev.has(m))) {
            rev.add(c);
            grew = true;
          }
      }
      const exitPiece = x.pieces[x.chain.length - 1];
      const exitCells = new Set(exitPiece.cells);
      let stranded = 0;
      for (const c of seen) if (!rev.has(c) && !exitCells.has(c)) stranded++;
      // the shortest solution crosses chain ramps in order
      const moves = spec.solve(p.built) ?? [];
      let state = p.built.start;
      const crossed: number[] = [];
      const byCell = new Map(x.ramps.map((r) => [r.cell, r]));
      for (const m of moves) {
        const nx = spec.step(p.built, state, m).state;
        const dx = [0, 1, 0, -1][m],
          dy = [-1, 0, 1, 0][m];
        const here = idx(state.player);
        const mid = (Math.floor(here / room.w) + dy) * room.w + (here % room.w) + dx;
        const r = byCell.get(mid);
        if (r && idx(nx.player) !== mid) crossed.push(r.kind === 'chain' ? r.order : -1);
        state = nx;
      }
      const chainRamps = x.ramps.filter((r) => r.kind === 'chain').length;
      const ordered = crossed.length === chainRamps && crossed.every((v, i) => v === i + 1);
      if (!seen.has(exit) || stranded > 0 || !ordered) {
        bad++;
        console.log('BAD', k, { reach: seen.has(exit), stranded, crossed });
      }
    }
    console.log('checked', rooms, 'bad', bad);
    // build time of the room alone
    let total = 0,
      worst = 0,
      count = 0;
    for (let k = 0; k < 120; k++) {
      const p = drawWindow(k);
      if (!p) continue;
      const { room, width, tiles } = p.built;
      const t = performance.now();
      spec.build(
        {
          random: (() => {
            let a = k + 1;
            return () => {
              a = (a * 16807) % 2147483647;
              return a / 2147483647;
            };
          })(),
        } as never,
        { ...room },
        1,
        new Uint8Array(tiles.length),
        width,
      );
      const dt = performance.now() - t;
      total += dt;
      worst = Math.max(worst, dt);
      count++;
    }
    console.log('build ms avg', (total / count).toFixed(2), 'worst', worst.toFixed(2), 'n', count);
  });
});

describe('ramps', () => {
  it('samples', async () => {
    const spec = getPuzzle(PuzzleTheme.Ledges);
    const ks = (process.env.RAMP_KS ?? '').split(',').filter(Boolean).map(Number);
    if (ks.length === 0) {
      let total = 0,
        worst = 0,
        rooms = 0;
      for (let k = 0; k < 80; k++) {
        const t = performance.now();
        const p = drawWindow(k);
        const dt = performance.now() - t;
        if (!p) continue;
        const x = readLedgeRoom(p.built);
        if (x.pieces.length === 0) continue;
        rooms++;
        total += dt;
        worst = Math.max(worst, dt);
        const decoys = x.ramps.filter((r) => r.kind === 'decoy').length;
        console.log(
          k,
          `${p.built.room.w}x${p.built.room.h}`,
          'chain',
          x.chain.length - 1,
          'pieces',
          x.pieces.length,
          'ramps',
          x.ramps.length,
          'decoys',
          decoys,
          'rewards',
          x.rewards.length,
          'sol',
          spec.solve(p.built)?.length,
          `${dt.toFixed(0)}ms`,
        );
      }
      console.log({ rooms, avg: total / rooms, worst });
      return;
    }
    const out = process.env.RAMP_OUT ?? '.';
    mkdirSync(out, { recursive: true });
    for (const [n, k] of ks.entries()) {
      const p = drawWindow(k);
      if (!p) throw new Error(`no room at ${k}`);
      const x = readLedgeRoom(p.built);
      const { room, tiles, width } = p.built;
      const moves = spec.solve(p.built) ?? [];
      const W = room.w * CELL,
        H = room.h * CELL;
      const top = 50,
        left = 20;
      const parts: string[] = [];
      const at = (index: number) => ({
        x: left + (index % room.w) * CELL,
        y: top + Math.floor(index / room.w) * CELL,
      });
      for (let i = 0; i < room.w * room.h; i++) {
        const cell = (room.y + Math.floor(i / room.w)) * width + room.x + (i % room.w);
        const tile = tiles[cell] as FloorTile;
        const { x: px, y: py } = at(i);
        if (tile === FloorTile.Void)
          parts.push(`<rect x="${px}" y="${py}" width="${CELL}" height="${CELL}" fill="#2a2630"/>`);
        else if (tile === FloorTile.Plank)
          parts.push(
            `<rect x="${px}" y="${py}" width="${CELL}" height="${CELL}" fill="#d8b878" stroke="#b8975c" stroke-width="1"/>`,
          );
        else
          parts.push(`<rect x="${px}" y="${py}" width="${CELL}" height="${CELL}" fill="#7a6a55"/>`);
      }
      // piece ids
      for (const [id, piece] of x.pieces.entries()) {
        const first = piece.cells[0];
        const { x: px, y: py } = at(first);
        const label = piece.order >= 0 ? `P${piece.order}` : `b${id}`;
        parts.push(
          `<text x="${px + 3}" y="${py + 12}" font-size="11" font-weight="700" fill="#4a3a20">${label}</text>`,
        );
        if (piece.reward) {
          const c = at(x.rewards[x.pieces.filter((q, qi) => qi < id && q.reward).length] ?? first);
          parts.push(
            `<circle cx="${c.x + CELL / 2}" cy="${c.y + CELL / 2}" r="13" fill="#f0be32" stroke="#96681a" stroke-width="2"/><text x="${c.x + CELL / 2}" y="${c.y + CELL / 2 + 5}" text-anchor="middle" font-size="14" font-weight="800" fill="#6b4a0c">R</text>`,
          );
        }
      }
      // ramps
      let decoyNo = 0;
      const notes: string[] = [];
      for (const r of x.ramps) {
        const { x: px, y: py } = at(r.cell);
        const cx = px + CELL / 2,
          cy = py + CELL / 2;
        let colour = '#8e55c4';
        let label = '';
        if (r.kind === 'chain') {
          colour = '#1f63d6';
          label = String(r.order);
        } else if (r.kind === 'decoy') {
          colour = '#e88a1a';
          label = `D${++decoyNo}`;
        }
        parts.push(
          `<rect x="${px + 3}" y="${py + 3}" width="${CELL - 6}" height="${CELL - 6}" rx="6" fill="#fff6dc" stroke="${colour}" stroke-width="3"/>`,
        );
        parts.push(arrow(cx, cy, r.facing, colour));
        if (label)
          parts.push(
            `<text x="${px + CELL - 4}" y="${py + 13}" text-anchor="end" font-size="13" font-weight="800" fill="${colour}" stroke="#fff" stroke-width="3" paint-order="stroke">${label}</text>`,
          );
        if (r.kind === 'decoy') {
          const from = x.pieces[r.from];
          notes.push(
            `D${decoyNo}: leaves ${from.order === 0 ? 'the start' : `chain piece ${from.order}`}, facing ${NAMES[r.facing]}. ${describeBranch(x, r)}.`,
          );
        }
      }
      // doorways
      const entry = room.entry,
        exit = room.exit;
      for (const [cell, label, colour] of [
        [entry, 'IN', '#1f9d55'],
        [exit, 'OUT', '#c0392b'],
      ] as const) {
        const i = (Math.floor(cell / width) - room.y) * room.w + (cell % width) - room.x;
        const { x: px, y: py } = at(i);
        parts.push(
          `<rect x="${px + 4}" y="${py + CELL / 2 - 10}" width="${CELL - 8}" height="20" rx="10" fill="${colour}" stroke="#fff" stroke-width="2"/><text x="${px + CELL / 2}" y="${py + CELL / 2 + 5}" text-anchor="middle" font-size="13" font-weight="800" fill="#fff">${label}</text>`,
        );
      }
      const chainNotes: string[] = [];
      for (const r of x.ramps.filter((q) => q.kind === 'chain')) {
        chainNotes.push(`${r.order} (${NAMES[r.facing]})`);
      }
      const height = top + H + 40 + (notes.length + 3) * 20;
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.max(W + left * 2, 1040)}" height="${height}" font-family="system-ui, sans-serif">
<rect width="100%" height="100%" fill="#f8f4ea"/>
<text x="${left}" y="30" font-size="20" font-weight="700" fill="#222">Sample ${n + 1}: ${room.w} x ${room.h} ramp room, chain of ${x.chain.length - 1} ramps</text>
${parts.join('\n')}
<text x="${left}" y="${top + H + 28}" font-size="14" fill="#1f63d6" font-weight="700">True chain, in order: ${chainNotes.join(', then ')}. Solution: ${moves.length} moves.</text>
${notes.map((line, i) => `<text x="${left}" y="${top + H + 50 + i * 20}" font-size="13" fill="#444">${line.replace(/&/g, '&amp;')}</text>`).join('\n')}
<text x="${left}" y="${top + H + 50 + notes.length * 20 + 6}" font-size="12" fill="#666">Blue: true chain (numbered). Orange: decoy ramp (D). Purple: ramps inside a branch and its return. Gold R: reward platform. Dark: void.</text>
<text x="${left}" y="${top + H + 50 + notes.length * 20 + 24}" font-size="12" fill="#666">Arrows point the way each ramp is crossed; it is shut from every other side. Piece labels: P = chain piece, b = branch piece.</text>
</svg>`;
      await sharp(Buffer.from(svg))
        .png()
        .toFile(join(out, `sample-${n + 1}-diagram.png`));
      console.log(
        `sample ${n + 1} (k=${k}): ${room.w}x${room.h} chain ${x.chain.length - 1} decoys ${notes.length} solution ${moves.length}`,
      );
      for (const line of notes) console.log('  ' + line);
    }
  });
});
