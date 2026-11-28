import { beforeAll, describe, expect, it } from 'vitest';
import { EMBLEM_PATHS } from '../../../../src/canvas/gate/emblems';
import { GateStyle, getGateStyle, hasGateStyle } from '../../../../src/canvas/gate/registry';
import { getFoeSheet } from '../../../../src/canvas/dungeon/look';
import registerGameData from '../../../../src/data/index';
import Biome from '../../../../src/data/ids/biome';
import { Items } from '../../../../src/data/ids/items';
import { Species } from '../../../../src/data/ids/species';
import { COMPANION_TRAINER_GOLD, getDungeonPurse } from '../../../../src/data/overworld/dungeon';
import {
  PARTNERS,
  TRAIL_FLOORS_MAX,
  TRAIL_FLOORS_MIN,
  TRAIL_PARTNERS,
  TRAIL_TRAINER_LABEL,
  TrailPartner,
  countTrailFloors,
  drawTrailTrainer,
  findChunkPartner,
  getTrailTrainerSeed,
  getTrailTrainerSheet,
  isTrailHealDue,
} from '../../../../src/data/overworld/dungeon-trail';
import Landmark from '../../../../src/data/overworld/landmark';
import { TRAINER_CHARSETS } from '../../../../src/data/overworld/trainers/classes';
import { getTrainerPool } from '../../../../src/data/overworld/trainers/parties';
import {
  DungeonKind,
  type DungeonRunRecord,
  asDungeonRunRecord,
} from '../../../../src/model/dungeon-record';
import getWorld from '../../../../src/overworld/current';
import { Depth } from '../../../../src/overworld/depth';
import { getEntranceStyle } from '../../../../src/overworld/dungeon/entrances';
import { stageDungeonFoe } from '../../../../src/overworld/dungeon/fights';
import { drawRunFloor, getRunFloorKinds } from '../../../../src/overworld/dungeon/run-floor';
import { checkFloor } from '../../../../src/overworld/dungeon/solver';
import { getPartnerNpc } from '../../../../src/overworld/npcs/partners';
import { type TrailGate, findTrailGates } from './gates';

let gates: Map<TrailPartner, TrailGate>;

beforeAll(() => {
  registerGameData();
  gates = findTrailGates(getWorld(), TRAIL_PARTNERS);
  // The farthest partner stands about 35 rings out, a few seconds of chunks
}, 120_000);

/** A run at one of the gates found, on a floor, in a window */
function createRun(gate: TrailGate, floor: number, window = 1): DungeonRunRecord {
  return asDungeonRunRecord({
    id: `run-${window}`,
    ref: { ...gate.ref, windowAt: window * 10800000 },
    floor,
    status: 'active',
    party: ['a'],
    partner: gate.partner,
  });
}

function getGate(partner: TrailPartner): TrailGate {
  const gate = gates.get(partner);

  if (gate == null) {
    throw new Error(`no gate for partner ${partner}`);
  }
  return gate;
}

describe('the partner roster', () => {
  it('holds the five DPPt partners with their pokemon, gifts and sheets', () => {
    expect(TRAIL_PARTNERS).toHaveLength(5);
    expect(PARTNERS[TrailPartner.Cheryl]).toMatchObject({
      species: Species.Chansey,
      gift: { item: Items.LuckyEgg },
    });
    expect(PARTNERS[TrailPartner.Mira]).toMatchObject({
      species: Species.Kadabra,
      gift: { item: Items.TwistedSpoon },
    });
    expect(PARTNERS[TrailPartner.Riley]).toMatchObject({
      species: Species.Lucario,
      gift: { egg: Species.Riolu },
    });
    expect(PARTNERS[TrailPartner.Buck]).toMatchObject({
      species: Species.Claydol,
      gift: { item: Items.FlameOrb },
    });
    expect(PARTNERS[TrailPartner.Marley]).toMatchObject({
      species: Species.Arcanine,
      gift: { item: Items.QuickClaw },
    });
    for (const partner of TRAIL_PARTNERS) {
      const npc = getPartnerNpc(partner);

      expect(npc.partner).toBe(partner);
      expect(npc.sheet).toBe(`characters/dppt/${npc.label}`);
      expect(npc.name).toBe(`partner_${npc.label}`);
      // Every trainer their trail fields has a pool and a coat
      for (const trainer of npc.trainers) {
        expect(getTrainerPool(trainer).length).toBeGreaterThan(0);
        expect(TRAINER_CHARSETS[trainer].length).toBeGreaterThan(0);
      }
    }
  });

  it('stands each partner in their own country, Mira beside a cave mouth', () => {
    const none = new Map<number, Landmark>();

    expect(findChunkPartner(Biome.TemperateForest, none)).toBe(TrailPartner.Cheryl);
    expect(findChunkPartner(Biome.Ocean, none)).toBe(TrailPartner.Riley);
    expect(findChunkPartner(Biome.Volcano, none)).toBe(TrailPartner.Buck);
    expect(findChunkPartner(Biome.Badlands, none)).toBe(TrailPartner.Marley);
    expect(findChunkPartner(Biome.Grassland, none)).toBeNull();
    expect(findChunkPartner(Biome.Grassland, new Map([[40, Landmark.CaveMouth]]))).toBe(
      TrailPartner.Mira,
    );

    // A gate of each in the world, on the surface, drawn in the trail's style
    for (const partner of TRAIL_PARTNERS) {
      const gate = getGate(partner);

      expect(gate.chunk.world.depth).toBe(Depth.Surface);
      expect(getEntranceStyle(gate.chunk, gate.cell)).toBe(GateStyle.CompanionTrail);
    }
    expect(hasGateStyle(GateStyle.CompanionTrail)).toBe(true);
    expect(getGateStyle(GateStyle.CompanionTrail).trim).toBe('#3d9a5b');
    expect(EMBLEM_PATHS.trail.length).toBeGreaterThan(0);
  });
});

describe('the trail', () => {
  it('runs 3 to 5 plain floors of trainers, ending in a trainer and no stairs', () => {
    expect(getRunFloorKinds()).toContain(DungeonKind.CompanionTrail);

    const gate = getGate(TrailPartner.Cheryl);
    const lengths = new Set<number>();

    for (let window = 1; window <= 30; window++) {
      const floors = countTrailFloors(createRun(gate, 0, window).seedKey);

      lengths.add(floors);
      expect(floors).toBeGreaterThanOrEqual(TRAIL_FLOORS_MIN);
      expect(floors).toBeLessThanOrEqual(TRAIL_FLOORS_MAX);
    }
    expect(lengths.size).toBeGreaterThan(1);

    const floors = countTrailFloors(createRun(gate, 0).seedKey);

    for (let floor = 0; floor < floors; floor++) {
      const drawn = drawRunFloor(createRun(gate, floor));
      const tiers = drawn.foes.map((foe) => foe.tier).sort();
      const last = floor === floors - 1;

      expect(checkFloor(drawn).ok).toBe(true);
      expect(drawn.puzzles).toEqual([]);
      expect(drawn.stashes).toEqual([]);
      expect(tiers).toEqual([last ? 'boss' : 'guard', 'room', 'room']);
      expect(drawn.stairs == null).toBe(last);
      for (const foe of drawn.foes) {
        expect(foe.label).toBe(TRAIL_TRAINER_LABEL);
      }
    }
  });

  it('dresses the pair’s first trainer in a coat of a class from the partner’s route', () => {
    const gate = getGate(TrailPartner.Buck);
    const run = createRun(gate, 0);
    const floor = drawRunFloor(run);

    for (const foe of floor.foes) {
      const seed = getTrailTrainerSeed(run.seedKey, foe.id, 0);
      const trainer = drawTrailTrainer(TrailPartner.Buck, seed);

      expect(PARTNERS[TrailPartner.Buck].trainers).toContain(trainer);
      expect(getFoeSheet(DungeonKind.CompanionTrail, floor, foe)).toBe(
        getTrailTrainerSheet(trainer, seed),
      );
    }
  });

  it('pays a little gold per trainer and nothing for the end, raised at the party’s levels', () => {
    expect(getDungeonPurse(DungeonKind.CompanionTrail, 'room', 0)).toEqual(COMPANION_TRAINER_GOLD);
    expect(getDungeonPurse(DungeonKind.CompanionTrail, 'guard', 0)).toEqual([2500, 7500]);
    expect(getDungeonPurse(DungeonKind.CompanionTrail, 'boss', 4)).toBeNull();
    // From the party's strongest down five, never under level 1
    expect(stageDungeonFoe(DungeonKind.CompanionTrail, 'room', 0, 18).levels).toEqual([13, 18]);
    expect(stageDungeonFoe(DungeonKind.CompanionTrail, 'room', 0, 3).levels).toEqual([1, 3]);
    expect(stageDungeonFoe(DungeonKind.CompanionTrail, 'boss', 2).shadow).toBe(false);
  });
});

describe('the heal cadence', () => {
  it('heals after every second won fight of the run, never before the first two', () => {
    const due: number[] = [];

    for (let won = 0; won <= 9; won++) {
      if (isTrailHealDue(won)) {
        due.push(won);
      }
    }
    expect(due).toEqual([2, 4, 6, 8]);
  });
});
