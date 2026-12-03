import {
  SKIN_BASE,
  type Terrain,
  type TerrainRole,
  addTerrainSource,
} from '../../overworld/terrain-tiles';
import { type Rgb, shadeRgb } from './pixels';
import { type RimSpec, drawRimTerrain } from './rim';
import type { SkinSpec } from './types';

/**
 * The dungeon looks, handed to the board as drawn terrains.
 *
 * A look is three terrains under three ids: the floor, the rock round it
 * and the low ground of a ledge room's trench. A country has its terrains
 * in the board's sheet; these are made from the look's materials the first
 * time the board asks, and the board draws their edges, cliffs and wall
 * faces as it does a country's
 */

/** The ids a look answers to: its floor, its rock and its trench, in a row */
export interface FloorSkin {
  ground: number;
  rock: number;
  low: number;
  spec: SkinSpec;
}

const IDS_EACH = 3;
const specs: SkinSpec[] = [];
const known = new Map<string, FloorSkin>();

/**
 * The ids of a look, which a look keeps for as long as the page lives. The
 * material is drawn only the first time its name is asked for
 */
export function registerSkin(name: string, draw: () => SkinSpec): FloorSkin {
  const kept = known.get(name);

  if (kept != null) {
    return kept;
  }

  const spec = draw();
  const base = SKIN_BASE + specs.length * IDS_EACH;
  const skin: FloorSkin = { ground: base, rock: base + 1, low: base + 2, spec };

  specs.push(spec);
  known.set(name, skin);
  return skin;
}

/** The colour between a material's middle and its lit and shaded edge, for a step's rim */
function readMiddle(spec: SkinSpec): Rgb {
  return spec.floor(8, 8);
}

/** The rim of the floor, which a step in it (a ledge) is worked in */
function readFloorRim(spec: SkinSpec, part: 'floor' | 'low' = 'floor'): RimSpec {
  return {
    name: `${spec.name}-${part}`,
    top: part === 'floor' ? spec.floor : spec.low,
    face: (x, y) => shadeRgb(spec.floor(x, y), -0.38),
    lip: shadeRgb(readMiddle(spec), -0.6),
    lipLit: shadeRgb(readMiddle(spec), 0.18),
  };
}

/** The rim of the rock: its top, its face and its edge */
function readRockRim(spec: SkinSpec): RimSpec {
  return {
    name: `${spec.name}-rock`,
    top: spec.top,
    face: spec.face,
    lip: spec.lip,
    lipLit: spec.lipLit,
  };
}

/** The terrain a drawn id answers to for a role, or null where the look draws nothing */
function drawSkinTerrain(biome: number, role: TerrainRole): Terrain | null {
  const index = Math.floor((biome - SKIN_BASE) / IDS_EACH);
  if (index < 0 || index >= specs.length) {
    return null;
  }

  const spec = specs[index];

  const part = (biome - SKIN_BASE) % IDS_EACH;

  if (part === 0) {
    if (role === 'ground' || role === 'face') {
      return drawRimTerrain(readFloorRim(spec), biome, role, spec.floor);
    }
    if (role === 'paving' && spec.carpet != null) {
      const { field, trim, trimLit } = spec.carpet;

      return drawRimTerrain(
        { name: `${spec.name}-carpet`, top: field, face: null, lip: trim, lipLit: trimLit },
        biome,
        role,
        field,
      );
    }
    return null;
  }
  if (part === 1) {
    // An upright wall's face stands on its own, so its top is trimmed on the south side too
    if (role === 'top') {
      return drawRimTerrain({ ...readRockRim(spec), face: null }, biome, role, spec.top);
    }
    return role === 'ground' || role === 'face' || role === 'wall'
      ? drawRimTerrain(readRockRim(spec), biome, role, spec.top)
      : null;
  }
  return role === 'ground'
    ? drawRimTerrain(readFloorRim(spec, 'low'), biome, role, spec.low)
    : null;
}

addTerrainSource(drawSkinTerrain);
