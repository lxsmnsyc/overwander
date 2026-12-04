import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  DataTexture,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  NearestFilter,
  type Object3D,
  PlaneGeometry,
  RepeatWrapping,
  SRGBColorSpace,
  type Scene,
  type Texture,
} from 'three';
import type { Colour } from '../gl/colour';
import { MEDALLION_PIXELS, paintMedallion } from '../gate/emblem';
import {
  HALO_ALPHA,
  HALO_PIXELS,
  HALO_SPAN,
  POOL_ALPHA,
  POOL_REACH,
  RAYS_ALPHA,
  RAYS_PIXELS,
  RAYS_SPAN,
  paintHalo,
  paintRays,
} from '../gate/glow';
import {
  GATE_STEP_SHADES,
  GATE_STONE,
  GATE_WELL_DARK,
  GATE_WELL_FLOOR_DARKEN,
  type GateBox,
  type GateParts,
  gateParts,
  getBeamPulse,
  getEmblemBob,
  getGateLight,
  getGateShade,
  getRayTurn,
} from '../gate/parts';
import { type GateState, type GateStyle, getGateStyle } from '../gate/registry';
import { BRICK, SLAB, type StoneTile, readStoneTile } from '../gate/stone';

/**
 * The dungeon gates in the board's scene, as real geometry.
 *
 * Each gate is the shared model from [parts.ts](../gate/parts.ts), built once
 * per style and state and shared by every gate drawn in it. The stone is
 * flat shaded by a light from the viewer's left shoulder that turns with the
 * camera, as the board's sun does: of the two sides a gate turns to the
 * camera, the left one is lit and the right one is not. The emblem is a quad
 * standing upright and turned to the camera every frame, stretched to read
 * round, and the beam a quad turned round the upright to face it.
 */

/** Where a gate stands in the scene and what it is */
export interface ScenePlacedGate {
  /** The middle of its cell on the ground, in the scene's own cells */
  x: number;
  y: number;
  z: number;
  style: GateStyle;
  state: GateState;
  /** The light at its cell, or null for full daylight */
  light: Colour | null;
  /** How solid it is drawn, below 1 while it stands between the camera and the player */
  alpha: number;
  /**
   * How far an open gate's emblem is lifted over the night's wash, 0 by
   * day. A lit emblem is its own light, as a raid site's is, so it is drawn
   * again in front of the wash at this strength times its fade. A cleared
   * or locked emblem stands in the night
   */
  lift: number;
}

/** How the camera is looking: round the board, and how far laid back */
export interface GateView {
  yaw: number;
  /** From the upright: 60 degrees laid back, 90 flat from above, in radians */
  lean: number;
}

export interface GateMeshes {
  /**
   * Show these gates this frame. Answers whether one has a beam pulsing:
   * the caller redraws when `getBeamPulse` steps, not every frame
   */
  place: (gates: readonly ScenePlacedGate[], view: GateView, clock: number) => boolean;
  dispose: () => void;
}

/** How many pixels of stone a cell is drawn with, the same as a ground tile */
const TILE_PIXELS = 16;

type Point = readonly [x: number, y: number, z: number];

/** What a face is painted: its colour, darkened by `darken`, and which way it faces */
interface Paint {
  hex: string;
  darken: number;
  normal: Point;
}

/**
 * A list of triangles for one material, each corner placed and mapped. The
 * colours are written when the light is known, and again whenever the
 * camera turns, since the light follows the camera
 */
class Shape {
  /** Kept only until the geometry is built */
  positions: number[] = [];
  uvs: number[] = [];
  /** One per corner: the corner's colour in the page's own colours, before shading, and its normal */
  readonly bases: number[] = [];
  readonly normals: Point[] = [];
  colours: BufferAttribute | null = null;

  /** A flat four-sided face, its corners in order round it */
  quad(corners: readonly Point[], uvs: readonly (readonly [number, number])[], paint: Paint): void {
    for (const at of [0, 1, 2, 0, 2, 3]) {
      this.push(corners[at], uvs[at], paint);
    }
  }

  /** A flat three-sided face */
  triangle(corners: readonly Point[], paint: Paint): void {
    for (const corner of corners) {
      this.push(corner, [0, 0], paint);
    }
  }

  private push(corner: Point, uv: readonly [number, number], paint: Paint): void {
    const base = new Color(paint.hex).getRGB({ r: 0, g: 0, b: 0 }, SRGBColorSpace);

    this.positions.push(corner[0], corner[1], corner[2]);
    this.uvs.push(uv[0], uv[1]);
    this.bases.push(base.r * paint.darken, base.g * paint.darken, base.b * paint.darken);
    this.normals.push(paint.normal);
  }

  build(): BufferGeometry {
    const geometry = new BufferGeometry();

    this.colours = new BufferAttribute(new Float32Array(this.bases.length), 3);
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(this.positions), 3));
    geometry.setAttribute('uv', new BufferAttribute(new Float32Array(this.uvs), 2));
    geometry.setAttribute('color', this.colours);
    this.positions = [];
    this.uvs = [];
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
      const shade = getGateShade(normal, towardX, towardZ);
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

const UP_NORMAL: Point = [0, 1, 0];

/** The material buckets of one model: textured stone on the sides and tops, and plain colour */
interface Shapes {
  brick: Shape;
  slab: Shape;
  paint: Shape;
}

/**
 * The four sides of a box, each with its outward normal, as corners bottom
 * left round to top left. A box written inside out, its ends swapped, is
 * the stairwell: each side then stands on the far wall and faces inward
 */
function getSides(box: GateBox): { corners: Point[]; normal: Point; width: number }[] {
  const { x0, x1, y0, y1, z0, z1 } = box;

  return [
    {
      corners: [
        [x0, y0, z1],
        [x1, y0, z1],
        [x1, y1, z1],
        [x0, y1, z1],
      ],
      normal: [0, 0, 1],
      width: x1 - x0,
    },
    {
      corners: [
        [x1, y0, z1],
        [x1, y0, z0],
        [x1, y1, z0],
        [x1, y1, z1],
      ],
      normal: [1, 0, 0],
      width: z1 - z0,
    },
    {
      corners: [
        [x1, y0, z0],
        [x0, y0, z0],
        [x0, y1, z0],
        [x1, y1, z0],
      ],
      normal: [0, 0, -1],
      width: x1 - x0,
    },
    {
      corners: [
        [x0, y0, z0],
        [x0, y0, z1],
        [x0, y1, z1],
        [x0, y1, z0],
      ],
      normal: [-1, 0, 0],
      width: z1 - z0,
    },
  ];
}

/** The sides of a box, mapped so the texture keeps its own size whatever the box's */
function addSides(into: Shape, box: GateBox, hex: string, darken = 1): void {
  const height = box.y1 - box.y0;

  for (const side of getSides(box)) {
    into.quad(
      side.corners,
      [
        [0, box.y0],
        [side.width, box.y0],
        [side.width, box.y0 + height],
        [0, box.y0 + height],
      ],
      { hex, darken, normal: side.normal },
    );
  }
}

/** A rectangle lying flat at height `y`, mapped by where it lies */
function addFlat(
  into: Shape,
  rect: { x0: number; x1: number; z0: number; z1: number },
  y: number,
  paint: Paint,
  across: number,
): void {
  const { x0, x1, z0, z1 } = rect;

  if (x1 <= x0 || z1 <= z0) {
    return;
  }
  into.quad(
    [
      [x0, y, z0],
      [x1, y, z0],
      [x1, y, z1],
      [x0, y, z1],
    ],
    [
      [x0, z0 * across],
      [x1, z0 * across],
      [x1, z1 * across],
      [x0, z1 * across],
    ],
    paint,
  );
}

/** A box's top with a rectangle cut out of it, as the four strips round the hole */
function addRing(
  into: Shape,
  outer: { x0: number; x1: number; z0: number; z1: number },
  hole: { x0: number; x1: number; z0: number; z1: number },
  y: number,
  paint: Paint,
  across: number,
): void {
  addFlat(into, { ...outer, z1: hole.z0 }, y, paint, across);
  addFlat(into, { ...outer, z0: hole.z1 }, y, paint, across);
  addFlat(into, { x0: outer.x0, x1: hole.x0, z0: hole.z0, z1: hole.z1 }, y, paint, across);
  addFlat(into, { x0: hole.x1, x1: outer.x1, z0: hole.z0, z1: hole.z1 }, y, paint, across);
}

/** How many repeats of the slab go into a cell down the page: it is half as tall as it is wide */
const SLAB_ACROSS = TILE_PIXELS / SLAB.height / (TILE_PIXELS / SLAB.width);

/** A cap's solid of revolution, flat faced, in its own colour */
function addCap(into: Shape, base: Point, cap: GateParts['caps'][number]): void {
  const { sides, turn, rings } = cap.cap;

  function getRingPoint(height: number, radius: number, side: number): Point {
    const angle = turn + (side / sides) * Math.PI * 2;

    return [
      base[0] + Math.cos(angle) * radius,
      base[1] + height,
      base[2] + Math.sin(angle) * radius,
    ];
  }

  for (let band = 0; band + 1 < rings.length; band += 1) {
    const [lowY, lowR] = rings[band];
    const [highY, highR] = rings[band + 1];

    for (let side = 0; side < sides; side += 1) {
      const a = getRingPoint(lowY, lowR, side);
      const b = getRingPoint(lowY, lowR, side + 1);
      const c = getRingPoint(highY, highR, side + 1);
      const d = getRingPoint(highY, highR, side);
      // The face's normal: out through the middle of its side, tipped up by its slope
      const angle = turn + ((side + 0.5) / sides) * Math.PI * 2;
      const slope = Math.atan2(lowR - highR, highY - lowY);
      const paint: Paint = {
        hex: cap.colour,
        darken: 1,
        normal: [
          Math.cos(angle) * Math.cos(slope),
          Math.sin(slope),
          Math.sin(angle) * Math.cos(slope),
        ],
      };

      if (highR === 0) {
        into.triangle([a, b, c], paint);
      } else if (lowR === 0) {
        into.triangle([a, c, d], paint);
      } else {
        into.quad(
          [a, b, c, d],
          [
            [0, 0],
            [0, 0],
            [0, 0],
            [0, 0],
          ],
          paint,
        );
      }
    }
  }
}

/** Build every solid part of a gate into its material buckets */
function buildModel(parts: GateParts): Shapes {
  const shapes: Shapes = { brick: new Shape(), slab: new Shape(), paint: new Shape() };
  const well = parts.stairwell;
  const top: Paint = { hex: GATE_STONE, darken: 1, normal: UP_NORMAL };

  // The dais: brick sides, slab tops with the stairwell cut through both
  for (const step of parts.dais) {
    addSides(shapes.brick, step, GATE_STONE);
    addRing(shapes.slab, step, well, step.y1, top, SLAB_ACROSS);
  }

  // The stairwell: dark walls inside the hole, a dark floor, and the steps going down
  const inner = {
    x0: well.x1,
    x1: well.x0,
    y0: well.bottom,
    y1: well.top,
    z0: well.z1,
    z1: well.z0,
  };

  addSides(shapes.paint, inner, GATE_WELL_DARK);
  addFlat(
    shapes.paint,
    well,
    well.bottom,
    { hex: GATE_WELL_DARK, darken: GATE_WELL_FLOOR_DARKEN, normal: UP_NORMAL },
    1,
  );
  for (const [index, step] of well.steps.entries()) {
    const darken = GATE_STEP_SHADES[index] ?? GATE_STEP_SHADES[GATE_STEP_SHADES.length - 1];

    addSides(shapes.brick, step, GATE_STONE, darken);
    addFlat(
      shapes.slab,
      step,
      step.y1,
      { hex: GATE_STONE, darken, normal: UP_NORMAL },
      SLAB_ACROSS,
    );
  }

  // The pillars and the lintels: brick sides and slab tops
  for (const box of [...parts.pillars, ...parts.lintel]) {
    addSides(shapes.brick, box, GATE_STONE);
    addFlat(shapes.slab, box, box.y1, top, SLAB_ACROSS);
  }

  // The trim: the band's sides, and the rim round its top where it has one
  for (const band of parts.bands) {
    addSides(shapes.paint, band.box, parts.trim);
    if (band.rim > 0) {
      const { x0, x1, z0, z1, y1 } = band.box;

      addRing(
        shapes.paint,
        { x0, x1, z0, z1 },
        { x0: x0 + band.rim, x1: x1 - band.rim, z0: z0 + band.rim, z1: z1 - band.rim },
        y1,
        { hex: parts.trim, darken: 1, normal: UP_NORMAL },
        1,
      );
    }
  }

  // A cap on every pillar
  for (const cap of parts.caps) {
    addCap(shapes.paint, [cap.x, cap.y, cap.z], cap);
  }
  return shapes;
}

/**
 * Draw a solid material at `alpha`, blended while below 1. A fading material
 * writes no depth, so what stands behind it (the player) still draws and
 * shows through. Switching to and from blending recompiles the material, so
 * it is switched only on a change
 */
function fadeMaterial(material: MeshBasicMaterial, alpha: number): void {
  const fading = alpha < 1;

  material.opacity = alpha;
  if (material.transparent !== fading) {
    material.transparent = fading;
    material.depthWrite = !fading;
    material.needsUpdate = true;
  }
}

/** The board's sprites are drawn at render order 1, so a fading gate is drawn after them, over them */
const FADING_ORDER = 2;

/** The glass, the night's wash among it, is drawn at render order 3, so a lifted emblem comes after it */
const LIFT_ORDER = 4;

/** The light a lit emblem throws is drawn after the glass, and before the lifted emblem itself */
const LIGHT_ORDER = 3.5;

/** What each piece of a lit emblem's light is called in the scene, for finding it */
export const GATE_LIGHT = 'gate-light';

/** What the lifted emblem is called in the scene, for finding it */
export const EMBLEM_LIFT = 'gate-emblem-lift';

/** How dark the shadow under a solid gate is */
const SHADOW_ALPHA = 0.28;

/** A small texture from RGBA bytes, kept to its pixels */
function createPixels(
  bytes: Uint8Array,
  width: number,
  height: number,
  repeat: boolean,
): DataTexture {
  const texture = new DataTexture(bytes, width, height);

  texture.colorSpace = SRGBColorSpace;
  texture.magFilter = NearestFilter;
  texture.minFilter = NearestFilter;
  texture.generateMipmaps = false;
  if (repeat) {
    texture.wrapS = RepeatWrapping;
    texture.wrapT = RepeatWrapping;
  }
  texture.needsUpdate = true;
  return texture;
}

function createStone(tile: StoneTile): DataTexture {
  return createPixels(readStoneTile(tile), tile.width, tile.height, true);
}

/** White fading up a column: the beam, strongest where it reaches the stairwell */
function createFade(): DataTexture {
  const steps = 8;
  const bytes = new Uint8Array(steps * 4);

  for (let row = 0; row < steps; row += 1) {
    bytes.set([255, 255, 255, Math.round(255 * (0.75 - (row / (steps - 1)) * 0.6))], row * 4);
  }
  return createPixels(bytes, 1, steps, false);
}

/** A round patch in pixels, solid to `edge` of the way out and fading past it */
function createDisc(pixels: number, edge: number): DataTexture {
  const bytes = new Uint8Array(pixels * pixels * 4);
  const middle = pixels / 2;

  for (let y = 0; y < pixels; y += 1) {
    for (let x = 0; x < pixels; x += 1) {
      const reach = Math.hypot(x + 0.5 - middle, y + 0.5 - middle) / middle;
      let alpha = 0.5;

      if (reach > 1) {
        alpha = 0;
      } else if (reach < edge) {
        alpha = 1;
      }

      bytes.set([255, 255, 255, Math.round(alpha * 255)], (y * pixels + x) * 4);
    }
  }
  return createPixels(bytes, pixels, pixels, false);
}

/** A smooth round patch, opaque in the middle and fading to nothing at its edge */
function createSoft(): CanvasTexture {
  const canvas = document.createElement('canvas');

  canvas.width = 64;
  canvas.height = 64;

  const paint = canvas.getContext('2d');

  if (paint != null) {
    const fade = paint.createRadialGradient(32, 32, 0, 32, 32, 32);

    fade.addColorStop(0, 'rgba(255, 255, 255, 1)');
    fade.addColorStop(0.5, 'rgba(255, 255, 255, 0.55)');
    fade.addColorStop(1, 'rgba(255, 255, 255, 0)');
    paint.fillStyle = fade;
    paint.fillRect(0, 0, 64, 64);
  }

  const texture = new CanvasTexture(canvas);

  texture.colorSpace = SRGBColorSpace;
  return texture;
}

/** The material of a light drawn as added glow, over everything and hiding nothing */
function createLightLook(map: Texture): MeshBasicMaterial {
  return new MeshBasicMaterial({
    map,
    transparent: true,
    blending: AdditiveBlending,
    depthTest: false,
    depthWrite: false,
  });
}

/** A painted light as a smooth texture */
function createLight(
  paintLight: (target: CanvasRenderingContext2D, colour: string) => void,
  size: number,
  colour: string,
): CanvasTexture {
  const canvas = document.createElement('canvas');

  canvas.width = size;
  canvas.height = size;

  const paint = canvas.getContext('2d');

  if (paint != null) {
    paintLight(paint, colour);
  }

  const texture = new CanvasTexture(canvas);

  texture.colorSpace = SRGBColorSpace;
  return texture;
}

/** The beam as a trapezoid standing on the upright, its top narrower than its foot */
function createBeamShape(parts: GateParts): BufferGeometry {
  const beam = parts.beam;
  const shape = new BufferGeometry();

  if (beam == null) {
    return shape;
  }
  const top = beam.topWidth / 2;
  const foot = beam.bottomWidth / 2;

  shape.setAttribute(
    'position',
    new BufferAttribute(
      new Float32Array([
        -foot,
        beam.bottom,
        0,
        foot,
        beam.bottom,
        0,
        top,
        beam.top,
        0,
        -top,
        beam.top,
        0,
      ]),
      3,
    ),
  );
  shape.setAttribute('uv', new BufferAttribute(new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), 2));
  shape.setIndex([0, 1, 2, 0, 2, 3]);
  return shape;
}

/** One style and state, built once and shared by every gate drawn in it */
interface Model {
  parts: GateParts;
  shapes: Shapes;
  /** The camera turn its faces were last shaded for */
  litFor: number | null;
  brick: BufferGeometry;
  slab: BufferGeometry;
  paint: BufferGeometry;
  medallion: CanvasTexture;
  /** The lit emblem's halo and rays, painted in its own light, or null while it is dark */
  halo: CanvasTexture | null;
  rays: CanvasTexture | null;
  emblem: PlaneGeometry;
  haloShape: PlaneGeometry;
  raysShape: PlaneGeometry;
  poolShape: PlaneGeometry;
  beam: BufferGeometry;
  pool: PlaneGeometry;
  shadow: PlaneGeometry;
}

/** One gate on the board: its own materials, so each can stand in its own light */
interface Standing {
  group: Group;
  stone: MeshBasicMaterial[];
  shadow: MeshBasicMaterial;
  emblem: Mesh;
  emblemLook: MeshBasicMaterial;
  /** The open emblem again, drawn after the night's wash, or null for an unlit one */
  lifted: Mesh | null;
  liftLook: MeshBasicMaterial | null;
  beam: Mesh | null;
  beamLook: MeshBasicMaterial | null;
  pool: MeshBasicMaterial | null;
  /** The light a lit emblem throws, each drawn after the glass */
  halo: Mesh | null;
  haloLook: MeshBasicMaterial | null;
  rays: Mesh | null;
  raysLook: MeshBasicMaterial | null;
  cast: MeshBasicMaterial | null;
  lights: Object3D[];
}

/** The textures every gate shares, made the first time a gate is drawn */
interface Shared {
  brick: Texture;
  slab: Texture;
  fade: Texture;
  pool: Texture;
  shadow: Texture;
  /** A smooth round patch, for the light and the shade a lit emblem casts down */
  soft: Texture;
}

export default function createGateMeshes(scene: Scene): GateMeshes {
  const models = new Map<string, Model>();
  const standing = new Map<string, Standing[]>();
  let shared: Shared | null = null;

  function getShared(): Shared {
    shared ??= {
      brick: createStone(BRICK),
      slab: createStone(SLAB),
      fade: createFade(),
      pool: createDisc(16, 0.6),
      shadow: createDisc(16, 0.75),
      soft: createSoft(),
    };
    return shared;
  }

  function getModel(style: GateStyle, state: GateState): Model {
    const key = `${style}|${state}`;
    const known = models.get(key);

    if (known != null) {
      return known;
    }

    // The solid parts, then the medallion painted for this state
    const parts = gateParts(style, state);
    const shapes = buildModel(parts);
    const canvas = document.createElement('canvas');

    canvas.width = MEDALLION_PIXELS;
    canvas.height = MEDALLION_PIXELS;

    const paint = canvas.getContext('2d');
    const look = getGateStyle(style);

    if (paint != null) {
      paintMedallion(paint, parts.emblem, look.emblem, look.trim);
    }
    const medallion = new CanvasTexture(canvas);

    medallion.colorSpace = SRGBColorSpace;
    medallion.magFilter = NearestFilter;
    medallion.minFilter = NearestFilter;
    medallion.generateMipmaps = false;

    // The flat pieces: the pool lies on the stairwell's mouth, the shadow on the ground
    const pool = new PlaneGeometry((parts.beam?.pool ?? 0) * 2, (parts.beam?.pool ?? 0) * 2);
    const shadow = new PlaneGeometry(parts.shadow * 2, parts.shadow * 2);

    pool.rotateX(-Math.PI / 2);
    shadow.rotateX(-Math.PI / 2);

    // The light a lit emblem throws, in its own colour
    const lit = parts.emblem.glow;
    const poolShape = new PlaneGeometry(POOL_REACH * 2, POOL_REACH * 2);

    poolShape.rotateX(-Math.PI / 2);

    const model: Model = {
      parts,
      shapes,
      litFor: null,
      brick: shapes.brick.build(),
      slab: shapes.slab.build(),
      paint: shapes.paint.build(),
      medallion,
      halo: lit == null ? null : createLight(paintHalo, HALO_PIXELS, lit),
      rays: lit == null ? null : createLight(paintRays, RAYS_PIXELS, lit),
      emblem: new PlaneGeometry(parts.emblem.size, parts.emblem.size),
      haloShape: new PlaneGeometry(parts.emblem.size * HALO_SPAN, parts.emblem.size * HALO_SPAN),
      raysShape: new PlaneGeometry(parts.emblem.size * RAYS_SPAN, parts.emblem.size * RAYS_SPAN),
      poolShape,
      beam: createBeamShape(parts),
      pool,
      shadow,
    };

    models.set(key, model);
    return model;
  }

  function createStanding(model: Model): Standing {
    const textures = getShared();
    const group = new Group();
    const stone: MeshBasicMaterial[] = [];

    // The solid stone and paint, each lit by the gate's own light
    for (const [geometry, map] of [
      [model.brick, textures.brick],
      [model.slab, textures.slab],
      [model.paint, null],
    ] as const) {
      const material = new MeshBasicMaterial({ map, vertexColors: true, side: DoubleSide });
      const mesh = new Mesh(geometry, material);

      mesh.frustumCulled = false;
      group.add(mesh);
      stone.push(material);
    }

    // The shadow under it, laid on the ground and drawn over it
    const shade = new MeshBasicMaterial({
      map: textures.shadow,
      color: 0x000000,
      transparent: true,
      opacity: SHADOW_ALPHA,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -4,
    });
    const shadow = new Mesh(model.shadow, shade);

    shadow.position.y = 0.002;
    shadow.frustumCulled = false;
    group.add(shadow);

    // The emblem, cut out of its medallion by alpha
    const emblemLook = new MeshBasicMaterial({
      map: model.medallion,
      alphaTest: 0.5,
      side: DoubleSide,
    });
    const emblem = new Mesh(model.emblem, emblemLook);

    emblem.position.set(model.parts.emblem.x, model.parts.emblem.y, model.parts.emblem.z);
    emblem.frustumCulled = false;
    group.add(emblem);

    // A lit emblem again, in front of the night's wash on the glass
    let lifted: Mesh | null = null;
    let liftLook: MeshBasicMaterial | null = null;

    if (model.parts.emblem.glow != null) {
      liftLook = new MeshBasicMaterial({
        map: model.medallion,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        side: DoubleSide,
      });
      lifted = new Mesh(model.emblem, liftLook);
      lifted.name = EMBLEM_LIFT;
      lifted.position.copy(emblem.position);
      lifted.frustumCulled = false;
      lifted.renderOrder = LIFT_ORDER;
      lifted.visible = false;
      group.add(lifted);
    }

    // The beam and its pool, added light rather than paint
    let beam: Mesh | null = null;
    let beamLook: MeshBasicMaterial | null = null;
    let poolLook: MeshBasicMaterial | null = null;
    const lit = model.parts.beam;

    if (lit != null) {
      beamLook = new MeshBasicMaterial({
        map: textures.fade,
        color: lit.colour,
        transparent: true,
        blending: AdditiveBlending,
        depthWrite: false,
        side: DoubleSide,
      });
      beam = new Mesh(model.beam, beamLook);
      beam.frustumCulled = false;
      group.add(beam);

      poolLook = new MeshBasicMaterial({
        map: textures.pool,
        color: lit.colour,
        transparent: true,
        opacity: 0.45,
        blending: AdditiveBlending,
        depthWrite: false,
      });

      const pool = new Mesh(model.pool, poolLook);

      pool.position.y = model.parts.stairwell.top + 0.004;
      pool.frustumCulled = false;
      group.add(pool);
    }

    // The light a lit emblem throws: rays and a halo square to the screen, and a pool on the dais
    const lights: Object3D[] = [];
    let halo: Mesh | null = null;
    let haloLook: MeshBasicMaterial | null = null;
    let rays: Mesh | null = null;
    let raysLook: MeshBasicMaterial | null = null;
    let cast: MeshBasicMaterial | null = null;

    if (model.halo != null && model.rays != null) {
      haloLook = createLightLook(model.halo);
      halo = new Mesh(model.haloShape, haloLook);
      raysLook = createLightLook(model.rays);
      rays = new Mesh(model.raysShape, raysLook);
      cast = new MeshBasicMaterial({
        map: textures.soft,
        color: model.parts.emblem.glow ?? '#ffffff',
        transparent: true,
        blending: AdditiveBlending,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -8,
      });

      const spill = new Mesh(model.poolShape, cast);

      spill.position.y = model.parts.dais[1].y1 + 0.006;
      for (const light of [rays, halo, spill]) {
        light.name = GATE_LIGHT;
        light.frustumCulled = false;
        light.renderOrder = LIGHT_ORDER;
        group.add(light);
        lights.push(light);
      }
    }
    scene.add(group);
    return {
      halo,
      haloLook,
      rays,
      raysLook,
      cast,
      lights,
      group,
      stone,
      shadow: shade,
      emblem,
      emblemLook,
      lifted,
      liftLook,
      beam,
      beamLook,
      pool: poolLook,
    };
  }

  function place(gates: readonly ScenePlacedGate[], view: GateView, clock: number): boolean {
    const used = new Map<string, number>();
    const pulse = getBeamPulse(clock);
    // Seen from straight above, a beam standing upright is a line: it is left to its pool
    const upright = Math.abs(view.lean - Math.PI / 2) > 0.01;
    let pulsing = false;

    // The light comes from the viewer's left shoulder, so it turns with the camera
    const [towardX, towardZ] = getGateLight(view.yaw);

    // Each gate takes the next free one of its style and state, made the first time it is wanted
    for (const gate of gates) {
      const key = `${gate.style}|${gate.state}`;
      const model = getModel(gate.style, gate.state);

      if (model.litFor !== view.yaw) {
        model.shapes.brick.light(towardX, towardZ);
        model.shapes.slab.light(towardX, towardZ);
        model.shapes.paint.light(towardX, towardZ);
        model.litFor = view.yaw;
      }
      const index = used.get(key) ?? 0;
      let list = standing.get(key);

      if (list == null) {
        list = [];
        standing.set(key, list);
      }
      used.set(key, index + 1);

      const one = list[index] ?? createStanding(model);

      list[index] = one;
      one.group.visible = true;
      one.group.position.set(gate.x, gate.y, gate.z);

      // The stone stands in the light at its cell; a lit emblem gives its own
      const light = gate.light;

      for (const material of one.stone) {
        if (light == null) {
          material.color.setRGB(1, 1, 1);
        } else {
          material.color.setRGB(light[0], light[1], light[2]);
        }
        fadeMaterial(material, gate.alpha);
      }
      if (model.parts.emblem.glow == null && light != null) {
        one.emblemLook.color.setRGB(light[0], light[1], light[2]);
      } else {
        one.emblemLook.color.setRGB(1, 1, 1);
      }
      fadeMaterial(one.emblemLook, gate.alpha);
      // The cut-out is tested against the faded alpha, so it is lowered with it
      one.emblemLook.alphaTest = 0.5 * gate.alpha;
      one.shadow.opacity = SHADOW_ALPHA * gate.alpha;

      // While it fades the whole gate is drawn after the sprites, so they show through it
      const order = gate.alpha < 1 ? FADING_ORDER : 0;

      for (const part of one.group.children) {
        if (one.lights.includes(part)) {
          continue;
        }
        part.renderOrder = part === one.lifted ? LIFT_ORDER : order;
      }

      // The emblem stands upright, turned to the camera, so its own up is the world's and it
      // leans with the board's perspective as the pillars under it do. A plane standing
      // upright is drawn `cos(lean)` as tall as one facing the camera, so it is stretched by
      // as much again and still reads round. Seen from straight above, it lies facing up
      if (upright) {
        one.emblem.rotation.set(0, view.yaw, 0, 'YXZ');
        one.emblem.scale.set(1, 1 / Math.cos(view.lean), 1);
      } else {
        one.emblem.rotation.set(-view.lean, view.yaw, 0, 'YXZ');
        one.emblem.scale.set(1, 1, 1);
      }
      // A lit one floats, rising and falling on the beam's pulse
      one.emblem.position.y =
        model.parts.emblem.y + (model.parts.emblem.glow == null ? 0 : getEmblemBob(clock));

      // Its light follows it, the halo and rays standing as it does
      if (one.halo != null && one.haloLook != null) {
        one.halo.position.copy(one.emblem.position);
        one.halo.rotation.copy(one.emblem.rotation);
        one.halo.scale.copy(one.emblem.scale);
        one.haloLook.opacity = HALO_ALPHA * pulse * gate.alpha;
        pulsing = true;
      }
      if (one.rays != null && one.raysLook != null) {
        one.rays.position.copy(one.emblem.position);
        one.rays.rotation.copy(one.emblem.rotation);
        one.rays.scale.copy(one.emblem.scale);
        // Turned in the picture rather than the plane, so the stretch does not skew the spin
        if (one.raysLook.map != null) {
          one.raysLook.map.center.set(0.5, 0.5);
          one.raysLook.map.rotation = getRayTurn(clock);
        }
        one.raysLook.opacity = RAYS_ALPHA * pulse * gate.alpha;
      }
      if (one.cast != null) {
        one.cast.opacity = POOL_ALPHA * pulse * gate.alpha;
      }

      // Lifted over the night as far as the gate is solid
      if (one.lifted != null && one.liftLook != null) {
        const strength = Math.min(1, Math.max(0, gate.lift)) * gate.alpha;

        one.lifted.visible = strength > 0;
        one.lifted.rotation.copy(one.emblem.rotation);
        one.lifted.scale.copy(one.emblem.scale);
        one.lifted.position.copy(one.emblem.position);
        one.liftLook.opacity = strength;
      }

      // The beam turns round the upright to face the camera and breathes on the sprite clock
      if (one.beam != null && one.beamLook != null) {
        one.beam.visible = upright;
        one.beam.rotation.set(0, view.yaw, 0);
        one.beamLook.opacity = pulse * gate.alpha;
        pulsing = true;
      }
      if (one.pool != null) {
        one.pool.opacity = 0.45 * pulse * gate.alpha;
      }
    }

    // Whatever was not wanted this frame is hidden, kept for the next
    for (const [key, list] of standing) {
      const count = used.get(key) ?? 0;

      for (let index = count; index < list.length; index += 1) {
        list[index].group.visible = false;
      }
    }
    return pulsing;
  }

  function dispose(): void {
    // Every gate's materials, then the shared models and textures
    for (const list of standing.values()) {
      for (const one of list) {
        scene.remove(one.group);
        for (const material of one.stone) {
          material.dispose();
        }
        one.shadow.dispose();
        one.emblemLook.dispose();
        one.liftLook?.dispose();
        one.beamLook?.dispose();
        one.pool?.dispose();
        one.haloLook?.dispose();
        one.raysLook?.dispose();
        one.cast?.dispose();
      }
    }
    standing.clear();
    for (const model of models.values()) {
      model.brick.dispose();
      model.slab.dispose();
      model.paint.dispose();
      model.medallion.dispose();
      model.emblem.dispose();
      model.halo?.dispose();
      model.rays?.dispose();
      model.haloShape.dispose();
      model.raysShape.dispose();
      model.poolShape.dispose();
      model.beam.dispose();
      model.pool.dispose();
      model.shadow.dispose();
    }
    models.clear();
    if (shared != null) {
      shared.brick.dispose();
      shared.slab.dispose();
      shared.fade.dispose();
      shared.pool.dispose();
      shared.shadow.dispose();
      shared.soft.dispose();
      shared = null;
    }
  }

  return { place, dispose };
}
