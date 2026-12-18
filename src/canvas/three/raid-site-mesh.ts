import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DataTexture,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  NearestFilter,
  PlaneGeometry,
  SRGBColorSpace,
  type Scene,
} from 'three';
import type { Colour } from '../gl/colour';
import { getGateLight, getGateShade } from '../gate/parts';
import {
  type RaidBeacon,
  type RaidBlock,
  type RaidLight,
  type RaidPixels,
  type RaidSiteParts,
  type RaidStone,
  getRaidLightSize,
  getRaidPoolSize,
  getRaidPulse,
  getRaidSiteParts,
  getRaidTime,
  paintRaidLight,
  paintRaidPool,
} from '../overworld/beacon';

/**
 * The raid sites in the board's scene, as real geometry, built the way the
 * dungeon gate is ([gate-mesh.ts](./gate-mesh.ts)).
 *
 * The rocks, the stones and the floor are flat shaded by the same light
 * from the viewer's left shoulder that turns with the camera, and stand in
 * the light at their cell. Each standing light (the pillar, the aura, a
 * brazier's flame, an Alpha's eyes or a crystal's glints) is a quad turned
 * round the upright to face the camera, painted one texel per sprite pixel and
 * repainted only when the sprite clock steps. It and the light on the
 * ground are painted light drawn after the night's wash, so a site carries
 * its own light at night. Seen from straight above, the standing light is
 * a line and is left out; the light on the ground stays.
 */

/** Where a raid site stands in the scene and what it is */
export interface ScenePlacedRaidSite {
  /** The middle of its cell on the ground, in the scene's own cells */
  x: number;
  y: number;
  z: number;
  beacon: RaidBeacon;
  /** The light at its cell, or null for full daylight */
  light: Colour | null;
}

/** How the camera is looking: round the board, and how far laid back */
export interface RaidSiteView {
  yaw: number;
  /** From the upright: 60 degrees laid back, 90 flat from above, in radians */
  lean: number;
}

export interface RaidSiteMeshes {
  /** Show these sites this frame. Answers whether one has a light that moves */
  place: (sites: readonly ScenePlacedRaidSite[], view: RaidSiteView, clock: number) => boolean;
  dispose: () => void;
}

/** The glass, the night's wash among it, is drawn at render order 3, so a site's light comes after it */
const LIGHT_ORDER = 3.5;

/** What a site's light is called in the scene, for finding it */
export const RAID_LIGHT = 'raid-light';

/** How bright the light on the ground is drawn at full pulse */
const POOL_ALPHA = 0.55;

type Point = readonly [x: number, y: number, z: number];

/** A list of triangles in plain colour, each corner keeping its colour and normal for shading */
export class RaidShape {
  positions: number[] = [];
  readonly bases: number[] = [];
  readonly normals: Point[] = [];
  /** Whether each corner gives its own light, so it is never shaded */
  readonly glowing: boolean[] = [];
  colours: BufferAttribute | null = null;

  triangle(corners: readonly Point[], hex: string, normal: Point, glowing = false): void {
    const base = new Color(hex).getRGB({ r: 0, g: 0, b: 0 }, SRGBColorSpace);

    for (const corner of corners) {
      this.positions.push(corner[0], corner[1], corner[2]);
      this.bases.push(base.r, base.g, base.b);
      this.normals.push(normal);
      this.glowing.push(glowing);
    }
  }

  quad(corners: readonly Point[], hex: string, normal: Point): void {
    this.triangle([corners[0], corners[1], corners[2]], hex, normal);
    this.triangle([corners[0], corners[2], corners[3]], hex, normal);
  }

  build(): BufferGeometry {
    const geometry = new BufferGeometry();

    this.colours = new BufferAttribute(new Float32Array(this.bases.length), 3);
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(this.positions), 3));
    geometry.setAttribute('color', this.colours);
    this.positions = [];
    return geometry;
  }

  /** Shade every face for light coming from `toward`, across the ground */
  light(towardX: number, towardZ: number): void {
    const colours = this.colours;

    if (colours == null) {
      return;
    }
    const colour = new Color();

    for (const [corner, normal] of this.normals.entries()) {
      const shade = this.glowing[corner] ? 1 : getGateShade(normal, towardX, towardZ);
      const at = corner * 3;

      colour.setRGB(
        this.bases[at] * shade,
        this.bases[at + 1] * shade,
        this.bases[at + 2] * shade,
        SRGBColorSpace,
      );
      colours.setXYZ(corner, colour.r, colour.g, colour.b);
    }
    colours.needsUpdate = true;
  }
}

const UP: Point = [0, 1, 0];

/** The normal of a side running from `one` to `two` round a prism, tilted by its taper, turned away from `centre` */
function getSideNormal(one: Point, two: Point, top: Point, centre: Point): Point {
  const ax = two[0] - one[0];
  const ay = two[1] - one[1];
  const az = two[2] - one[2];
  const bx = top[0] - one[0];
  const by = top[1] - one[1];
  const bz = top[2] - one[2];
  const nx = ay * bz - az * by;
  const ny = az * bx - ax * bz;
  const nz = ax * by - ay * bx;
  // Whichever way the corners ran, the normal points out of the prism
  const outX = (one[0] + two[0]) / 2 - centre[0];
  const outZ = (one[2] + two[2]) / 2 - centre[2];
  const flip = nx * outX + nz * outZ < 0 ? -1 : 1;
  const length = (Math.hypot(nx, ny, nz) || 1) * flip;

  return [nx / length, ny / length, nz / length];
}

/** One rock, stone, crystal or bowl: its sides, then its flat or pointed top */
function addStone(into: RaidShape, stone: RaidStone): void {
  const base = stone.base ?? 0;
  const rise = stone.height - base;
  // A leaning stone's top is carried across the ground with its height
  const shiftX = (stone.lean?.[0] ?? 0) * rise;
  const shiftZ = (stone.lean?.[1] ?? 0) * rise;
  const foot: Point[] = [];
  const waist: Point[] = [];

  for (let at = 0; at < stone.sides; at++) {
    // Counter-clockwise seen from above, so each side's normal points out
    const angle = stone.turn - (at / stone.sides) * Math.PI * 2;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);

    foot.push([stone.x + cos * stone.foot, base, stone.z + sin * stone.foot]);
    waist.push([
      stone.x + shiftX + cos * stone.waist,
      stone.height,
      stone.z + shiftZ + sin * stone.waist,
    ]);
  }
  const centre: Point = [stone.x, base, stone.z];
  const facets = stone.facets ?? [stone.colour];

  // The sides, foot to waist, each in its facet's colour
  for (let at = 0; at < stone.sides; at++) {
    const next = (at + 1) % stone.sides;
    const normal = getSideNormal(foot[at], foot[next], waist[at], centre);

    into.quad([foot[at], foot[next], waist[next], waist[at]], facets[at % facets.length], normal);
  }

  // The top: a fan round the middle, raised to a point where it has one
  const peak: Point = [
    stone.x + shiftX * (1 + stone.apex / Math.max(rise, 0.01)),
    stone.height + stone.apex,
    stone.z + shiftZ * (1 + stone.apex / Math.max(rise, 0.01)),
  ];
  const top: Point = [stone.x + shiftX, stone.height, stone.z + shiftZ];

  for (let at = 0; at < stone.sides; at++) {
    const next = (at + 1) % stone.sides;
    const normal = stone.apex > 0 ? getSideNormal(waist[at], waist[next], peak, top) : UP;

    into.triangle([waist[at], waist[next], peak], facets[(at + 1) % facets.length], normal);
  }
}

/** A box square to the cell: its four sides and its top */
function addBlock(into: RaidShape, block: RaidBlock): void {
  const west = block.x - block.width / 2;
  const east = block.x + block.width / 2;
  const north = block.z - block.depth / 2;
  const south = block.z + block.depth / 2;
  const { bottom, top, colour } = block;

  into.quad(
    [
      [west, bottom, south],
      [east, bottom, south],
      [east, top, south],
      [west, top, south],
    ],
    colour,
    [0, 0, 1],
  );
  into.quad(
    [
      [east, bottom, north],
      [west, bottom, north],
      [west, top, north],
      [east, top, north],
    ],
    colour,
    [0, 0, -1],
  );
  into.quad(
    [
      [east, bottom, south],
      [east, bottom, north],
      [east, top, north],
      [east, top, south],
    ],
    colour,
    [1, 0, 0],
  );
  into.quad(
    [
      [west, bottom, north],
      [west, bottom, south],
      [west, top, south],
      [west, top, north],
    ],
    colour,
    [-1, 0, 0],
  );
  into.quad(
    [
      [west, top, south],
      [east, top, south],
      [east, top, north],
      [west, top, north],
    ],
    colour,
    UP,
  );
  // Its underside shows where it is a beam held up off the ground
  if (bottom > 0.1) {
    into.quad(
      [
        [west, bottom, north],
        [east, bottom, north],
        [east, bottom, south],
        [west, bottom, south],
      ],
      colour,
      [0, -1, 0],
    );
  }
}

/** How many sides a disc on the ground is drawn with */
const DISC_SIDES = 16;

/** A flat disc on the ground as a fan of triangles, facing up */
function addDisc(into: RaidShape, radius: number, y: number, hex: string, glowing: boolean): void {
  const middle: Point = [0, y, 0];

  for (let at = 0; at < DISC_SIDES; at++) {
    const from = -(at / DISC_SIDES) * Math.PI * 2;
    const to = -((at + 1) / DISC_SIDES) * Math.PI * 2;

    into.triangle(
      [
        middle,
        [Math.cos(from) * radius, y, Math.sin(from) * radius],
        [Math.cos(to) * radius, y, Math.sin(to) * radius],
      ],
      hex,
      UP,
      glowing,
    );
  }
}

/** A flat ring on the ground between two radii */
function addRing(into: RaidShape, ring: NonNullable<RaidSiteParts['ring']>): void {
  for (let at = 0; at < DISC_SIDES * 2; at++) {
    const from = -(at / (DISC_SIDES * 2)) * Math.PI * 2;
    const to = -((at + 1) / (DISC_SIDES * 2)) * Math.PI * 2;

    into.quad(
      [
        [Math.cos(from) * ring.inner, ring.y, Math.sin(from) * ring.inner],
        [Math.cos(from) * ring.outer, ring.y, Math.sin(from) * ring.outer],
        [Math.cos(to) * ring.outer, ring.y, Math.sin(to) * ring.outer],
        [Math.cos(to) * ring.inner, ring.y, Math.sin(to) * ring.inner],
      ],
      ring.colour,
      UP,
    );
  }
}

/** A trial floor's slab: its rim as sides, standing from the ground to the floor's top */
function addSlabSides(into: RaidShape, radius: number, height: number, hex: string): void {
  const sides = 8;

  for (let at = 0; at < sides; at++) {
    const from = -(at / sides) * Math.PI * 2 + Math.PI / 8;
    const to = -((at + 1) / sides) * Math.PI * 2 + Math.PI / 8;
    const one: Point = [Math.cos(from) * radius, 0, Math.sin(from) * radius];
    const two: Point = [Math.cos(to) * radius, 0, Math.sin(to) * radius];
    const up: Point = [one[0], height, one[2]];

    into.quad(
      [one, two, [two[0], height, two[2]], up],
      hex,
      getSideNormal(one, two, up, [0, 0, 0]),
    );
  }
}

/**
 * The solid parts of a kind, as one shape: the floor or the hole, the ring
 * and the stones. Each part says what it is made of, so this is the only
 * place that knows how each is drawn
 */
export function buildRaidSiteShape(parts: RaidSiteParts): RaidShape {
  const shape = new RaidShape();

  for (const disc of parts.discs) {
    if (disc.y > 0.02) {
      addSlabSides(shape, disc.radius, disc.y, disc.colour);
    }
    addDisc(shape, disc.radius, disc.y, disc.colour, disc.lit);
  }
  if (parts.ring != null) {
    addRing(shape, parts.ring);
  }
  for (const stone of parts.stones) {
    addStone(shape, stone);
  }
  for (const block of parts.blocks) {
    addBlock(shape, block);
  }
  return shape;
}

/** A small texture kept to its pixels, and the pixels a painter writes into it, top row first */
function createPixels(width: number, height: number): { texture: DataTexture; pixels: RaidPixels } {
  const data = new Uint8ClampedArray(width * height * 4);
  const texture = new DataTexture(data, width, height);

  texture.colorSpace = SRGBColorSpace;
  texture.magFilter = NearestFilter;
  texture.minFilter = NearestFilter;
  texture.generateMipmaps = false;
  texture.flipY = false;
  return { texture, pixels: { width, height, data } };
}

/** One standing light of a kind: its quad, and its picture with the size and step it was painted at */
interface ModelLight {
  def: RaidLight;
  shape: BufferGeometry;
  texture: DataTexture | null;
  pixels: RaidPixels | null;
  size: string;
  paintedAt: number | null;
}

/** One kind, built once and shared by every site of it */
interface Model {
  parts: RaidSiteParts;
  shape: RaidShape;
  solid: BufferGeometry;
  /** The camera turn its faces were last shaded for */
  litFor: number | null;
  lights: ModelLight[];
  pool: DataTexture | null;
  poolShape: PlaneGeometry | null;
}

/** One site on the board: its own materials, so each stands in its own light */
interface Standing {
  group: Group;
  solid: MeshBasicMaterial;
  /** One mesh and look per light of the kind, in the same order */
  lights: { mesh: Mesh; look: MeshBasicMaterial }[];
  poolLook: MeshBasicMaterial | null;
}

/** The standing light as a quad on the upright, its foot at its own spot */
function createLightShape(width: number, height: number): BufferGeometry {
  const half = width / 2;
  const shape = new BufferGeometry();

  shape.setAttribute(
    'position',
    new BufferAttribute(
      new Float32Array([-half, 0, 0, half, 0, 0, half, height, 0, -half, height, 0]),
      3,
    ),
  );
  // The picture's top row is its first, so the top of the quad reads row 0
  shape.setAttribute('uv', new BufferAttribute(new Float32Array([0, 1, 1, 1, 1, 0, 0, 0]), 2));
  shape.setIndex([0, 1, 2, 0, 2, 3]);
  return shape;
}

export default function createRaidSiteMeshes(scene: Scene): RaidSiteMeshes {
  const models = new Map<RaidBeacon, Model>();
  const standing = new Map<RaidBeacon, Standing[]>();

  function getModel(beacon: RaidBeacon): Model {
    const known = models.get(beacon);

    if (known != null) {
      return known;
    }
    const parts = getRaidSiteParts(beacon);
    const shape = buildRaidSiteShape(parts);
    let pool: DataTexture | null = null;
    let poolShape: PlaneGeometry | null = null;

    // The light on the ground is painted once: only its strength moves
    if (parts.pool > 0) {
      const size = getRaidPoolSize(parts);
      const made = createPixels(size, size);

      paintRaidPool(made.pixels);
      pool = made.texture;
      pool.needsUpdate = true;
      poolShape = new PlaneGeometry(parts.pool * 2, parts.pool * 2);
      poolShape.rotateX(-Math.PI / 2);
    }

    // Each standing light gets its own quad, painted when it is first shown
    const lights: ModelLight[] = [];

    for (const def of parts.lights) {
      lights.push({
        def,
        shape: createLightShape(def.width, def.height),
        texture: null,
        pixels: null,
        size: '',
        paintedAt: null,
      });
    }

    const model: Model = {
      parts,
      shape,
      solid: shape.build(),
      litFor: null,
      lights,
      pool,
      poolShape,
    };

    models.set(beacon, model);
    return model;
  }

  /** A standing light's picture at this moment, repainted only on a new step or a new size */
  function paintLight(
    model: Model,
    light: ModelLight,
    view: RaidSiteView,
    clock: number,
  ): DataTexture {
    const size = getRaidLightSize(light.def, view.lean);
    const sized = `${size.width}x${size.height}`;

    if (light.texture == null || light.pixels == null || light.size !== sized) {
      const made = createPixels(size.width, size.height);

      light.texture?.dispose();
      light.texture = made.texture;
      light.pixels = made.pixels;
      light.size = sized;
      light.paintedAt = null;
    }
    const time = getRaidTime(clock);

    if (light.paintedAt !== time) {
      paintRaidLight(light.pixels, model.parts.beacon, light.def, clock);
      light.texture.needsUpdate = true;
      light.paintedAt = time;
    }
    return light.texture;
  }

  function createStanding(model: Model): Standing {
    const group = new Group();
    const solid = new MeshBasicMaterial({ vertexColors: true, side: DoubleSide });
    const mesh = new Mesh(model.solid, solid);

    // The solid parts are given for one tile and grown here; the lights already are
    mesh.scale.setScalar(model.parts.scale);
    mesh.frustumCulled = false;
    group.add(mesh);

    // The standing lights and the light on the ground, drawn after the night's wash so they carry
    const lights: Standing['lights'] = [];
    let poolLook: MeshBasicMaterial | null = null;

    for (const light of model.lights) {
      const look = new MeshBasicMaterial({
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
      });
      const quad = new Mesh(light.shape, look);

      quad.name = RAID_LIGHT;
      quad.frustumCulled = false;
      quad.renderOrder = LIGHT_ORDER;
      quad.position.set(light.def.x, light.def.y, light.def.z);
      group.add(quad);
      lights.push({ mesh: quad, look });
    }
    if (model.pool != null && model.poolShape != null) {
      poolLook = new MeshBasicMaterial({
        map: model.pool,
        color: model.parts.glow,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -8,
      });

      const pool = new Mesh(model.poolShape, poolLook);

      pool.name = RAID_LIGHT;
      pool.position.y = 0.01;
      pool.frustumCulled = false;
      pool.renderOrder = LIGHT_ORDER;
      group.add(pool);
    }
    scene.add(group);
    return { group, solid, lights, poolLook };
  }

  function place(
    sites: readonly ScenePlacedRaidSite[],
    view: RaidSiteView,
    clock: number,
  ): boolean {
    const used = new Map<RaidBeacon, number>();
    // Seen from straight above, a light standing upright is a line: it is left to the ground's
    const upright = Math.abs(view.lean - Math.PI / 2) > 0.01;
    const [towardX, towardZ] = getGateLight(view.yaw);
    let moving = false;

    // Each site takes the next free one of its kind, made the first time it is wanted
    for (const site of sites) {
      const model = getModel(site.beacon);

      if (model.litFor !== view.yaw) {
        model.shape.light(towardX, towardZ);
        model.litFor = view.yaw;
      }
      const index = used.get(site.beacon) ?? 0;
      let list = standing.get(site.beacon);

      if (list == null) {
        list = [];
        standing.set(site.beacon, list);
      }
      used.set(site.beacon, index + 1);

      const one = list[index] ?? createStanding(model);

      list[index] = one;
      one.group.visible = true;
      one.group.position.set(site.x, site.y, site.z);

      // The stone stands in the light at its cell
      if (site.light == null) {
        one.solid.color.setRGB(1, 1, 1);
      } else {
        one.solid.color.setRGB(site.light[0], site.light[1], site.light[2]);
      }

      // Each standing light faces the camera and moves on the sprite clock
      for (const [at, light] of one.lights.entries()) {
        const picture = upright ? paintLight(model, model.lights[at], view, clock) : null;

        light.mesh.visible = picture != null;
        light.mesh.rotation.set(0, view.yaw, 0);
        if (light.look.map !== picture) {
          light.look.map = picture;
          light.look.needsUpdate = true;
        }
        moving = true;
      }
      if (one.poolLook != null) {
        one.poolLook.opacity = POOL_ALPHA * getRaidPulse(site.beacon, clock);
        moving = true;
      }
    }

    // Whatever was not wanted this frame is hidden, kept for the next
    for (const [beacon, list] of standing) {
      const count = used.get(beacon) ?? 0;

      for (let index = count; index < list.length; index += 1) {
        list[index].group.visible = false;
      }
    }
    return moving;
  }

  function dispose(): void {
    for (const list of standing.values()) {
      for (const one of list) {
        scene.remove(one.group);
        one.solid.dispose();
        for (const light of one.lights) {
          light.look.dispose();
        }
        one.poolLook?.dispose();
      }
    }
    standing.clear();
    for (const model of models.values()) {
      model.solid.dispose();
      for (const light of model.lights) {
        light.texture?.dispose();
        light.shape.dispose();
      }
      model.pool?.dispose();
      model.poolShape?.dispose();
    }
    models.clear();
  }

  return { place, dispose };
}
