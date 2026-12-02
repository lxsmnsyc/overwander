import { createIconEmblem } from '../../../canvas/gate/emblems';
import {
  GateStyle,
  createPointCap,
  hasGateStyle,
  registerGateStyle,
} from '../../../canvas/gate/registry';
import { FOYER_ROWS, HALL_ROWS, SUMMIT_STAIRS } from '../../../data/overworld/dungeon-approaches';
import {
  LEGEND_FLOOR,
  SUMMIT_CHANCE,
  SUMMIT_GATE_LABEL,
  drawSummitThemes,
  listSummitFoes,
} from '../../../data/overworld/dungeon-summit';
import Landmark from '../../../data/overworld/landmark';
import { DungeonKind, type DungeonRunRecord } from '../../../model/dungeon-record';
import { Depth } from '../../depth';
import { type KindEntrance, createEntranceRef } from '../entrances';
import { buildApproach } from '../approach';
import { type Floor, generateFloor } from '../floor';
import { getPuzzleThemes } from '../puzzles/index';
import type { RunFloorSpec } from '../run-floor';

/**
 * The Summit's floors and its gate. Floors 0 to 3 are generated floors,
 * each with one puzzle theme drawn for the run, two ace trainers in its
 * rooms and an ace on its stairs. Floor 4 is a foyer, one long wide
 * staircase and the room of the window's legend alone. The gate stands
 * out in the country, placed by a draw of its own in about one chunk in
 * forty.
 */

/**
 * A puzzle floor: its theme's rooms on the way to the stairs, and its
 * side branches each ending in a room fight. The Summit holds no stash,
 * so the fallback maze's stashes are dropped too
 */
function drawPuzzleFloor(run: DungeonRunRecord): Floor {
  const themes = drawSummitThemes(run.seedKey, getPuzzleThemes());
  const floor = generateFloor({
    seedKey: run.seedKey,
    floor: run.floor,
    kind: DungeonKind.Summit,
    theme: themes[run.floor] ?? null,
    foes: listSummitFoes(run.floor),
    branchEnds: 'trainers',
  });

  return { ...floor, stashes: [] };
}

function drawSummitFloor(run: DungeonRunRecord): Floor {
  if (run.floor < LEGEND_FLOOR) {
    return drawPuzzleFloor(run);
  }
  return buildApproach(
    {
      seedKey: run.seedKey,
      floor: LEGEND_FLOOR,
      kind: DungeonKind.Summit,
      theme: null,
      foes: listSummitFoes(LEGEND_FLOOR),
    },
    { halls: [FOYER_ROWS, HALL_ROWS], flights: [SUMMIT_STAIRS], sealed: false },
  );
}

/**
 * The Summit gate's look: slate-blue trim, snow-white points and a peak
 * with a flag. Approved by the maintainer (2026-11-29)
 */
function registerSummitGateStyle(): void {
  if (!hasGateStyle(GateStyle.Summit)) {
    registerGateStyle(GateStyle.Summit, {
      trim: '#7d8ea6',
      caps: createPointCap('#e6ecf3'),
      emblem: createIconEmblem('summit'),
    });
  }
}

/** The Summit's gates: one site per country chunk, which stands in about one in forty */
export function createEntrance(): KindEntrance {
  registerSummitGateStyle();
  return {
    kind: DungeonKind.Summit,
    resolve: (chunk, cell, landmark) =>
      landmark === Landmark.DungeonGate ? createEntranceRef(chunk, cell, DungeonKind.Summit) : null,
    plan: (chunk) =>
      chunk.world.depth === Depth.Surface
        ? [{ label: SUMMIT_GATE_LABEL, chance: SUMMIT_CHANCE }]
        : [],
    style: GateStyle.Summit,
  };
}

export default function createSummitFloors(): RunFloorSpec {
  return { kind: DungeonKind.Summit, draw: drawSummitFloor };
}
