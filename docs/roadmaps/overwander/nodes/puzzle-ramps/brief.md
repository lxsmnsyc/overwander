---
id: puzzle-ramps
title: Ledge rooms as Bell Tower ramp walks
status: done
priority: must
type: feature
outline: false
milestone: later
size: M
spike: false
gate: false
added: 2026-12-03
risk: medium
verify: pnpm exec vitest run
owns:
  - src/overworld/dungeon/puzzles/ledges.ts src/canvas/dungeon/painters/ledges.ts src/components/overworld/dungeon/demo.tsx test/overworld/dungeon/puzzles/
shared: []
provides: []
depends_on: []
---

# Ledge rooms as Bell Tower ramp walks

## Goal

The ledge room becomes the puzzle of the Bell Tower in HeartGold and SoulSilver (Tin Tower in Gold, Silver and Crystal). The room is a set of walkways linked by one-way ramps. The puzzle is finding the order of ramps that reaches the ladder. A wrong order sends the player back to the start or to the nearest safe point.

## Why the last two versions failed

- Both were built from the outdoor route ledge (a one-way lip on open ground, used as a shortcut) and not from the core-series dungeon puzzle. Nobody researched the dungeon puzzle first.
- `puzzle-ledges-rework` used pits and ramps over varying heights. `puzzle-ledges-mainline` used hop lips on open ground between rock bands, placed by a random search scored on path length. Neither has walkways, and neither makes the order of ramps the puzzle.
- In the samples, a wrong hop led to a pocket. In the reference, a wrong ramp feeds back to the start or a safe point.

## Reference and essence

Confirmed by the maintainer, 2026-12-03:
- One level. There is no change in height.
- The place is filled with one-way ramps.
- The goal is to find the order that reaches the ladder.
- A wrong order forces the player back to the start or to the nearest safe point.

From sources (Serebii floor listing and in-game shots of Bell Tower 3F to 9F, plus walkthrough snippets):
- Each floor is a wooden scaffold. Plank walkways and platforms sit over a lattice or void around a central pillar.
- Short plank ramps with low rails join the walkway pieces. Ramps face all four ways.
- Items sit on side platforms, which tempts the player onto a wrong ramp.
- The ladder to the next floor sits on a platform edge.

## Design

- **Pieces.** The room is a directed graph of walkway pieces: narrow plank paths and small platforms over a void the walker cannot enter. Each edge is a one-way ramp tile, crossed in the direction it faces and shut the other way.
- **Built from a graph.** The generator builds the graph first, then lays it out. It is not a random search.
  - One true chain of pieces runs from the entry to the exit or ladder, with 3 to 6 ramps at depth.
  - Each piece on the chain also offers decoy ramps. A decoy leads to a branch whose only ramps lead back to the entry piece or to an earlier safe piece. Some branches end at a platform holding the room's reward.
  - Every piece can reach the entry piece, so the room never softlocks.
- **Readable.** The whole room is visible. Each ramp shows its direction with rails and a slope. Walkways read as planks over a dark void, in each kind's palette.
- **Theme id.** The theme keeps its id, so stored runs and theme rolls are unchanged. Only the Ledges digests change.

## Acceptance

- [x] Samples first: 3 or 4 rooms rendered in the real game with its UI, each with a diagram marking the true chain, the decoys and where each decoy returns the player. The maintainer approves them before the generator is finished.
- [x] Rooms are one level of walkways over void, joined by one-way ramps facing any of the four ways.
- [x] The only way to the exit is the true order of ramps. Every decoy returns to the entry or an earlier safe piece. No softlock is possible.
- [x] Tests over 30 seeds per depth cover solvable rooms, no softlock, decoys that return, chain length growing with depth, and no change in height.
- [x] A floor generates in under 50 ms. The walls, stairs and puzzle-state tests are back to their normal run times.
- [x] Ledges digests are listed old and new. Every other digest is unchanged.

## Follow-up: ramp shape (maintainer, 2026-12-03)

"The ramps don't look one way to me because you also raised the landing tile, when it's not how it looks like in HGSS. A ramp is supposed to be like a right triangle."

- [ ] Each ramp's profile is a right triangle. It rises in a straight slope from the walkway level where it is entered to its highest point at the far edge. From there a sheer vertical face drops straight to the landing.
- [ ] The landing, the planks and every cell beyond the ramp stay at walkway level. The rise must not bleed into neighbouring cells through shared corner heights.
- [ ] Both renderers show the slope and the vertical face, and the one-way direction reads from the shape alone.
- [ ] Before and after shots in the real game with its UI, zoomed on a ramp from the side the camera sees (crossed north, south, east and west), at 1440x900 and 390x844.
