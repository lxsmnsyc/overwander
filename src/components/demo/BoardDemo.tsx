import type { JSX } from '@solidjs/web';
import { createMemo, createSignal, onSettled } from 'solid-js';
import { atClockHour } from '../../data/day-clock';
import { Badge, Button, Row, Select } from '../styled';
import type Biome from '../../data/ids/biome';
import BiomeId from '../../data/ids/biome';
import { BIOME_NAMES } from '../../data/biome';
import type Decoration from '../../data/overworld/decoration';
import Weather, { DARK_DAY_LAMP_CELLS, WEATHER_NAMES } from '../../data/overworld/weather';
import ChunkCanvas from '../overworld/chunk-canvas';
import DungeonDemoLayer, {
  DEMO_FLOOR_OPTIONS,
  DemoFloor,
} from '../overworld/dungeon/demo';
import { CellAura, type SpawnCoat, rankOf } from '../../canvas/overworld/scenery';
import { BOARD_CELLS, BOARD_CENTER, boardIndexOf, viewFor } from '../../canvas/overworld/board';
import { SLIDE_PACE } from '../../canvas/overworld/metrics';
import { findPathNear } from '../../overworld/path';
import { boardMargin } from '../../game/overworld/board-metrics';
import settings, { type BoardEdge, setSetting } from '../app/settings';
import World, { Generation } from '../../overworld/world';
import { WORLD_SEED } from '../../overworld/current';
import { CHUNK_CELLS, chunkOfCell, worldCell } from '../../overworld/chunk';
import { Depth } from '../../overworld/depth';
import { nearestMouth } from '../../overworld/cave';
import { CAVE_DARK_CELLS, CAVE_LAMP_CELLS } from '../../data/overworld/cave';
import { ILLUMINATE_LAMP_CELLS } from '../../overworld/abilities/gen-1';
import { type BoardGround, readBoardGround } from '../../overworld/board/ground';
import { isLavaAt, readGround } from '../../overworld/terrain/ground';
import { isRouteAt, routesNear } from '../../overworld/route';
import { blocksWalk } from '../../overworld/terrain/cliff';
import { levelAt, terraceTop } from '../../overworld/terrain/terrace';
import { Species } from '../../data/ids/species';
import Landmark from '../../data/overworld/landmark';
import ChunkSnapshot from '../../overworld/chunk-snapshot';
import { isGigantamaxBoss } from '../../overworld/raid';
import { RaidBeacon } from '../../canvas/overworld/beacon';
import { type BoardGate, GateState, getGateStyles } from '../../canvas/gate/registry';
import registerDemoGateStyles from '../../canvas/gate/demo-styles';

/**
 * The board on its own, at whatever shape of screen you like.
 *
 * The country under it is the world's own: the same fields the game
 * generates from, read through the same window the overworld tab
 * reads, so a lake, a road, a terrace and a border are whatever the
 * seed says they are rather than shapes written out to look like some.
 * What is worth looking at is how the tilesets answer real ground:
 * where a shore runs, where a cliff stands, and whether a step reads
 * as a step.
 *
 * The chunk is drawn two ways: laid back under the camera where there
 * is room across the screen, and flat from straight above where there
 * is not. Which one the game picks is decided by the shape of the
 * window, so seeing both in the real game means resizing it. This
 * stands the same board in a frame of any shape instead.
 */

/** The frames the board can be stood in, and what each is meant to be */
const FRAMES = [
  { label: 'Phone, upright', width: 390, height: 720 },
  { label: 'Phone, on its side', width: 720, height: 390 },
  { label: 'Tablet, upright', width: 560, height: 760 },
  { label: 'Desktop', width: 960, height: 560 },
] as const;

/** The two ways the ground can be read, so the second can be walked beside the first */
const GENERATION_OPTIONS: { value: Generation; label: string }[] = [
  { value: Generation.First, label: 'First (live)' },
  { value: Generation.Second, label: 'Second' },
];

const FRAME_OPTIONS = ((): { value: number; label: string }[] => {
  const options: { value: number; label: string }[] = [];

  for (const [index, entry] of FRAMES.entries()) {
    options.push({ value: index, label: entry.label });
  }
  return options;
})();

/** A name table turned into select options, keyed by its numeric ids */
function optionsOf(names: Record<number, string>): { value: number; label: string }[] {
  const options: { value: number; label: string }[] = [];

  for (const [key, label] of Object.entries(names)) {
    options.push({ value: Number(key), label });
  }
  return options;
}

/**
 * The scene as the board sees it: whatever of it is inside the window
 * the player is standing in the middle of
 */
function windowed<T>(
  scene: [at: [number, number], what: T][],
  at: [number, number],
): Map<number, T> {
  const seen = new Map<number, T>();

  for (const [where, what] of scene) {
    const index = boardIndexOf({
      x: BOARD_CENTER + where[0] - at[0],
      y: BOARD_CENTER + where[1] - at[1],
    });

    if (index != null) {
      seen.set(index, what);
    }
  }

  return seen;
}

/** Nothing to draw, but the board asks for all of them */
const NOTHING_MAPPED = new Map<number, never>();
const NOTHING_SET = new Set<number>();

/**
 * What the player is carrying, which is what the dark gives way to.
 * The two are the game's own reaches rather than numbers for the
 * page: unaided underground, and the same again with an Illuminate
 * buddy or a lamp in the bag
 */
const enum Carrying {
  Nothing = 0,
  Illuminate = 1,
}

const LIGHT_OPTIONS: { value: Carrying; label: string }[] = [
  { value: Carrying.Nothing, label: 'Unaided' },
  { value: Carrying.Illuminate, label: 'Illuminate' },
];

/** Where the search for a country starts, and how far it reaches */
const START: [number, number] = [0, 0];
const SEARCH_STEP = CHUNK_CELLS;
const SEARCH_RINGS = 128;

/**
 * How far out the level is read, in cells, to find a step nearby. Well
 * inside the picture: the board draws forty cells but frames about
 * twenty of them, so a step twenty cells out is one nobody can see
 */
const STEP_REACH = 6;

/**
 * Whether the ground round here changes level, which is where a cliff
 * is drawn. Read at five spots rather than over the window: the field
 * is smooth, and a step inside a board has to cross one of them
 */
function stepped(world: World, x: number, y: number): boolean {
  const here = levelAt(world, x, y);

  return (
    levelAt(world, x - STEP_REACH, y) !== here ||
    levelAt(world, x + STEP_REACH, y) !== here ||
    levelAt(world, x, y - STEP_REACH) !== here ||
    levelAt(world, x, y + STEP_REACH) !== here
  );
}

/** The cells the hand-placed gates take, from the spot they are placed at: three across, rows going north */
function gateCells(anchor: [number, number], rows: number): [number, number][] {
  const cells: [number, number][] = [];

  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < 3; column += 1) {
      cells.push([anchor[0] + (column - 1) * 2, anchor[1] - 2 - row * 2]);
    }
  }
  return cells;
}

/**
 * The nearest spot to stand at where every gate cell, and the ring round
 * each, is open dry ground on one level, since a gate stands on a flat cell
 */
function findGateSpot(world: World, from: [number, number], rows: number): [number, number] {
  for (let reach = 0; reach <= 24; reach += 1) {
    for (let dy = -reach; dy <= reach; dy += 1) {
      for (let dx = -reach; dx <= reach; dx += 1) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== reach) {
          continue;
        }
        const anchor: [number, number] = [from[0] + dx, from[1] + dy];
        const level = levelAt(world, anchor[0], anchor[1]);
        let flat = true;

        for (const [x, y] of [anchor, ...gateCells(anchor, rows)]) {
          for (let oy = -1; oy <= 1 && flat; oy += 1) {
            for (let ox = -1; ox <= 1 && flat; ox += 1) {
              flat =
                levelAt(world, x + ox, y + oy) === level &&
                readGround(world, x + ox, y + oy).role === 'ground';
            }
          }
        }
        if (flat) {
          return anchor;
        }
      }
    }
  }
  return from;
}

/**
 * The nearest cell of a country, searched outward a chunk at a time.
 *
 * A biome is a field over the world rather than a place in a list, so
 * the only way to stand in one is to go looking for it. Coarse on
 * purpose: a country is many chunks wide, and sampling every cell to
 * find one would walk a million of them.
 *
 * `step` asks for a spot where the ground changes level, so the board
 * lands somewhere with a cliff on it rather than in the middle of a
 * plain: about half the world's windows hold a step, and the flat ones
 * say nothing about how a country's rock is drawn
 */
function findCountry(
  world: World,
  biome: Biome,
  from: [number, number],
  onAStep: boolean,
): [number, number] | null {
  for (let ring = 0; ring <= SEARCH_RINGS; ring += 1) {
    const reach = ring * SEARCH_STEP;

    for (let step = -ring; step <= ring; step += 1) {
      const along = step * SEARCH_STEP;
      // The ring's own four sides, which is every cell this far out
      // without walking the middle again
      const spots: [number, number][] =
        ring === 0
          ? [from]
          : [
              [from[0] + along, from[1] - reach],
              [from[0] + along, from[1] + reach],
              [from[0] - reach, from[1] + along],
              [from[0] + reach, from[1] + along],
            ];

      for (const spot of spots) {
        if (
          world.getCellBiome(spot[0], spot[1]) === biome &&
          readGround(world, spot[0], spot[1]).role !== 'wall' &&
          (!onAStep || stepped(world, spot[0], spot[1]))
        ) {
          return spot;
        }
      }
    }
  }
  return null;
}

/** The first point of a route's line on dry ground, rounded to its cell */
function dryPointOn(
  world: World,
  line: Iterable<readonly [number, number]>,
): [number, number] | null {
  for (const [x, y] of line) {
    if (isRouteAt(world, x, y) && readGround(world, x, y).role === 'ground') {
      return [Math.round(x), Math.round(y)];
    }
  }
  return null;
}

/** The nearest dry cell a route runs over, searched the same coarse way as a country */
function findRoute(world: World, from: [number, number]): [number, number] | null {
  for (let ring = 0; ring <= SEARCH_RINGS; ring += 1) {
    const reach = ring * SEARCH_STEP;

    for (let step = -ring; step <= ring; step += 1) {
      const along = step * SEARCH_STEP;
      const spots: [number, number][] =
        ring === 0
          ? [from]
          : [
              [from[0] + along, from[1] - reach],
              [from[0] + along, from[1] + reach],
              [from[0] - reach, from[1] + along],
              [from[0] + reach, from[1] + along],
            ];

      for (const spot of spots) {
        for (const route of routesNear(world, spot[0], spot[1])) {
          const dry = dryPointOn(world, route.line);

          if (dry != null) {
            return dry;
          }
        }
      }
    }
  }
  return null;
}

/** Where the pokemon stand, in cells from wherever the player landed */
const SPAWN_SPOTS: [number, number][] = [
  [-3, -4],
  [0, -3],
  [3, -2],
  [-2, 2],
  [4, 1],
  [-5, 0],
  [1, 4],
  [5, -4],
  [-5, 4],
  [2, -5],
];

/**
 * What stands about: one of each mark the board can put on a pokemon,
 * and the pairs of them worth looking at together.
 *
 * A legendary of the day's featured family is the loudest a cell ever
 * gets, and it is the one case nobody can stage on purpose: a wild
 * legendary is rare, and the day has to be its family's. Each is its
 * own species, so which is which is legible from the sprites
 */
const SHOWN: { species: Species; shiny?: boolean; featured?: boolean }[] = [
  { species: Species.Bulbasaur },
  { species: Species.Charmander, shiny: true },
  { species: Species.Squirtle, featured: true },
  { species: Species.Pikachu, shiny: true, featured: true },
  { species: Species.Articuno },
  { species: Species.Zapdos, featured: true },
  { species: Species.Moltres, shiny: true, featured: true },
  { species: Species.Mew },
  { species: Species.Celebi, featured: true },
  { species: Species.Jirachi, shiny: true, featured: true },
];

/**
 * The pokemon standing about, in every combination of marks. They keep
 * to dry open ground, since the country is the world's now and the
 * spots above are as likely to be lake as meadow
 */
function standing(world: World, at: [number, number]): [at: [number, number], coat: SpawnCoat][] {
  const placed: [at: [number, number], coat: SpawnCoat][] = [];

  for (const [dx, dy] of SPAWN_SPOTS) {
    const spot: [number, number] = [at[0] + dx, at[1] + dy];

    if (placed.length >= SHOWN.length) {
      break;
    }
    if (readGround(world, spot[0], spot[1]).role !== 'ground' || blocksWalk(world, ...spot)) {
      continue;
    }
    const shown = SHOWN[placed.length];

    placed.push([
      spot,
      // The window names what it publishes, and the name is what the
      // board keeps a sheet under while the ground slides past. Named
      // for where it stands, so every burst plays again wherever the
      // page lands
      {
        id: `demo-${placed.length}-${spot[0]},${spot[1]}`,
        species: shown.species,
        shiny: shown.shiny === true,
        female: false,
        featured: shown.featured === true,
        rank: rankOf(shown.species),
      },
    ]);
  }
  return placed;
}

/**
 * The scenery over the window, carried out of the chunks it belongs
 * to. It is the chunk seed's own answer, so it needs no window from
 * the server: the trees are where they will be when somebody walks
 * here for real
 */
function scenery(world: World, originX: number, originY: number): Map<number, Decoration> {
  const seen = new Map<number, Decoration>();

  for (let y = chunkOfCell(originY); y <= chunkOfCell(originY + BOARD_CELLS - 1); y += 1) {
    for (let x = chunkOfCell(originX); x <= chunkOfCell(originX + BOARD_CELLS - 1); x += 1) {
      const shiftX = x * CHUNK_CELLS - originX;
      const shiftY = y * CHUNK_CELLS - originY;

      for (const [cell, what] of world.getChunk(x, y).getDecorationCells()) {
        const bx = (cell % CHUNK_CELLS) + shiftX;
        const by = Math.floor(cell / CHUNK_CELLS) + shiftY;

        if (bx >= 0 && by >= 0 && bx < BOARD_CELLS && by < BOARD_CELLS) {
          seen.set(by * BOARD_CELLS + bx, what);
        }
      }
    }
  }
  return seen;
}

/**
 * The landmarks over the window, carried out of their chunks the way
 * the scenery is, how each Max Raid's pillar burns at this moment, and
 * the aura over each Alpha, Noble and Tera boss at home
 */
function landmarksOver(
  world: World,
  originX: number,
  originY: number,
  now: number,
): {
  landmarks: Map<number, Landmark>;
  beacons: Map<number, RaidBeacon>;
  auras: Map<number, CellAura>;
} {
  const landmarks = new Map<number, Landmark>();
  const beacons = new Map<number, RaidBeacon>();
  const auras = new Map<number, CellAura>();

  for (let y = chunkOfCell(originY); y <= chunkOfCell(originY + BOARD_CELLS - 1); y += 1) {
    for (let x = chunkOfCell(originX); x <= chunkOfCell(originX + BOARD_CELLS - 1); x += 1) {
      const chunk = world.getChunk(x, y);
      const shiftX = x * CHUNK_CELLS - originX;
      const shiftY = y * CHUNK_CELLS - originY;
      const snapshot = new ChunkSnapshot(chunk, now);
      const raids = snapshot.getMaxRaids();
      const alphas = snapshot.getAlphaRaids();
      const nobles = snapshot.getNobleRaids();
      const teras = snapshot.getTeraRaids();

      for (const [cell, what] of chunk.getLandmarkCells()) {
        const bx = (cell % CHUNK_CELLS) + shiftX;
        const by = Math.floor(cell / CHUNK_CELLS) + shiftY;

        if (bx < 0 || by < 0 || bx >= BOARD_CELLS || by >= BOARD_CELLS) {
          continue;
        }
        landmarks.set(by * BOARD_CELLS + bx, what);
        if (alphas.has(cell)) {
          auras.set(by * BOARD_CELLS + bx, CellAura.Fight);
        }
        if (nobles.has(cell)) {
          auras.set(by * BOARD_CELLS + bx, CellAura.Legend);
        }
        if (teras.has(cell)) {
          auras.set(by * BOARD_CELLS + bx, CellAura.Fight);
        }

        const roll = raids.get(cell);

        if (roll != null) {
          beacons.set(
            by * BOARD_CELLS + bx,
            isGigantamaxBoss(roll.species) ? RaidBeacon.Gigantamax : RaidBeacon.Max,
          );
        }
      }
    }
  }
  return { landmarks, beacons, auras };
}

/** The raid sites the demo can go looking for */
const enum Site {
  MaxRaid = 0,
  Gigantamax = 1,
  Totem = 2,
  Alpha = 3,
  Noble = 4,
  Tera = 5,
}

const SITE_OPTIONS: { value: Site; label: string }[] = [
  { value: Site.MaxRaid, label: 'Max Raid' },
  { value: Site.Gigantamax, label: 'Gigantamax Max Raid' },
  { value: Site.Totem, label: 'Totem' },
  { value: Site.Alpha, label: 'Alpha' },
  { value: Site.Noble, label: 'Noble Arena' },
  { value: Site.Tera, label: 'Tera crystal' },
];

/** The landmark each site stands on; a Gigantamax is a Max Raid's */
const SITE_LANDMARKS: Record<Site, Landmark> = {
  [Site.MaxRaid]: Landmark.MaxRaid,
  [Site.Gigantamax]: Landmark.MaxRaid,
  [Site.Totem]: Landmark.Totem,
  [Site.Alpha]: Landmark.AlphaRaid,
  [Site.Noble]: Landmark.NobleArena,
  [Site.Tera]: Landmark.TeraRaid,
};

/** How far out, in chunks, the search for a raid site reaches */
const SITE_RINGS = 96;

/**
 * The nearest raid site of this kind in this country (any country,
 * for a Gigantamax), as the world cell it stands on, searched outward
 * a chunk at a time
 */
function findSite(world: World, biome: Biome, site: Site, now: number): [number, number] | null {
  const kind = SITE_LANDMARKS[site];

  for (let ring = 0; ring <= SITE_RINGS; ring += 1) {
    for (let y = -ring; y <= ring; y += 1) {
      for (let x = -ring; x <= ring; x += 1) {
        if (Math.max(Math.abs(x), Math.abs(y)) !== ring) {
          continue;
        }
        const chunk = world.getChunk(x, y);

        for (const [cell, what] of chunk.getLandmarkCells()) {
          const spot: [number, number] = [
            worldCell(x, cell % CHUNK_CELLS),
            worldCell(y, Math.floor(cell / CHUNK_CELLS)),
          ];

          // A Gigantamax is rare enough to be looked for in any country
          if (
            what !== kind ||
            (site !== Site.Gigantamax && world.getCellBiome(spot[0], spot[1]) !== biome)
          ) {
            continue;
          }
          if (site === Site.Gigantamax) {
            const roll = new ChunkSnapshot(chunk, now).getMaxRaids().get(cell);

            if (roll == null || !isGigantamaxBoss(roll.species)) {
              continue;
            }
          }
          return spot;
        }
      }
    }
  }
  return null;
}

/** Which way a key steps, in cells across and back */
const STEPS = new Map<string, [number, number]>([
  ['ArrowUp', [0, -1]],
  ['ArrowDown', [0, 1]],
  ['ArrowLeft', [-1, 0]],
  ['ArrowRight', [1, 0]],
  ['w', [0, -1]],
  ['s', [0, 1]],
  ['a', [-1, 0]],
  ['d', [1, 0]],
]);

/** Not an hour at all: the board is left on the player's own clock */
const LIVE_HOUR = -1;

/**
 * The hours worth stopping at. Sunrise and sunset are at six and
 * eighteen, so the pairs either side of them are where the light is
 * changing fastest
 */
const HOUR_OPTIONS: { value: number; label: string }[] = [
  { value: LIVE_HOUR, label: 'Now' },
  { value: 0, label: 'Midnight' },
  { value: 4, label: '4am, small hours' },
  { value: 6, label: '6am, sunrise' },
  { value: 8, label: '8am, morning' },
  { value: 12, label: 'Noon' },
  { value: 16, label: '4pm, afternoon' },
  { value: 18, label: '6pm, sunset' },
  { value: 20, label: '8pm, dusk' },
  { value: 22, label: '10pm, night' },
];

const EDGE_OPTIONS: { value: BoardEdge; label: string }[] = [
  { value: 'haze', label: 'Haze' },
  { value: 'full', label: 'Full board' },
  { value: 'plain', label: 'Plain' },
];

export default function BoardDemo(): JSX.Element {
  const [frame, setFrame] = createSignal(0);
  const [wanted, setWanted] = createSignal<Biome>(BiomeId.TemperateForest);
  const [weather, setWeather] = createSignal<Weather>(Weather.Clear);
  /** The hour the board is lit at, or LIVE_HOUR for the player's own clock */
  const [hour, setHour] = createSignal<number>(LIVE_HOUR);
  const [carrying, setCarrying] = createSignal<Carrying>(Carrying.Nothing);
  const [seed, setSeed] = createSignal(WORLD_SEED);
  const [generation, setGeneration] = createSignal(Generation.First);
  const [depth, setDepth] = createSignal<Depth>(Depth.Surface);
  /** A dungeon floor laid over the board, or none */
  const [floor, setFloor] = createSignal<DemoFloor>(DemoFloor.None);

  /** How far the light carries, which is what a cave and a dark day are worth */
  const lampCells = (): number => {
    if (carrying() === Carrying.Illuminate) {
      return depth() === Depth.Cave ? CAVE_LAMP_CELLS : ILLUMINATE_LAMP_CELLS;
    }
    return depth() === Depth.Cave ? CAVE_DARK_CELLS : DARK_DAY_LAMP_CELLS;
  };
  /** Whether the caves are drawn dark, the way the game draws them */
  const [dark, setDark] = createSignal(false);
  const [yaw, setYaw] = createSignal(0);
  const [at, setAt] = createSignal<[number, number]>(START);
  const [facing, setFacing] = createSignal<[number, number]>([0, 1]);
  const [spawns, setSpawns] = createSignal<[at: [number, number], coat: SpawnCoat][]>([]);
  /**
   * The walk in hand, in world cells and in order. A press is a route
   * rather than a step here, the way it is in the game: the way is
   * found once and then walked a cell at a time
   */
  const [queued, setQueued] = createSignal<[number, number][]>([]);

  const shape = (): (typeof FRAMES)[number] => FRAMES[frame()];
  const mode = (): string => viewFor(shape().width, shape().height).mode;
  /** The world itself, rebuilt only when another one is asked for */
  const surface = createMemo(() => new World(seed(), undefined, generation()));
  /** The same world at the layer in hand: a cave is the ground one layer down */
  const world = (): World => surface().at(depth());
  const origin = (): [number, number] => [at()[0] - BOARD_CENTER, at()[1] - BOARD_CENTER];
  /**
   * The country under the window, read the way the overworld tab reads
   * it: once for the window, apron and all
   */
  const ground = createMemo<BoardGround>(() => {
    const [originX, originY] = origin();

    return readBoardGround(
      world(),
      originX,
      originY,
      boardMargin(settings().boardEdge),
      BOARD_CELLS,
    );
  });
  const decorations = createMemo(() => {
    const [originX, originY] = origin();

    return scenery(world(), originX, originY);
  });
  const biome = (): Biome => world().getCellBiome(at()[0], at()[1]);
  /** The instant the raid sites are read at, fixed so a Gigantamax found stays one */
  const [readAt] = createSignal(Date.now());
  const sites = createMemo(() => {
    const [originX, originY] = origin();

    return landmarksOver(world(), originX, originY, readAt());
  });
  /**
   * Where the hand-placed gates stand, or null for none: every registered
   * style down, its three states across, two cells apart and north of the
   * spot the player stood on when they were placed
   */
  const [gateAnchor, setGateAnchor] = createSignal<[number, number] | null>(null);
  const gates = createMemo(() => {
    const anchor = gateAnchor();
    const placed: [at: [number, number], gate: BoardGate][] = [];

    if (anchor == null) {
      return placed;
    }
    const styles = getGateStyles();
    const cells = gateCells(anchor, styles.length);
    const states = [GateState.Open, GateState.Cleared, GateState.Locked];

    for (const [index, cell] of cells.entries()) {
      placed.push([cell, { style: styles[Math.floor(index / 3)], state: states[index % 3] }]);
    }
    return placed;
  });
  const shownGates = createMemo(() => windowed(gates(), at()));
  /** A board map less whatever stands where a gate was put */
  function withoutGates<T>(by: Map<number, T>): Map<number, T> {
    const kept = new Map(by);

    for (const index of shownGates().keys()) {
      kept.delete(index);
    }
    return kept;
  }
  const sceneryAround = createMemo(() => withoutGates(decorations()));
  const [site, setSite] = createSignal<Site>(Site.MaxRaid);
  const [siteNote, setSiteNote] = createSignal<string | null>(null);

  /** Stand a few cells in front of the nearest raid site of the kind asked for */
  const goToSite = (): void => {
    const found = findSite(world(), wanted(), site(), readAt());

    if (found == null) {
      setSiteNote('None in reach');
      return;
    }
    setSiteNote(`${found[0]}, ${found[1]}`);
    setQueued([]);
    setAt([found[0], found[1] + 3]);
    setSpawns([]);
  };

  /**
   * The nearest mouth's cell on one side of it. A cave is only ever
   * entered through a mouth, so underground the board lands on one
   * rather than inside solid rock
   */
  const throughNearest = (spot: [number, number], side: Depth): [number, number] => {
    const found = nearestMouth(surface(), chunkOfCell(spot[0]), chunkOfCell(spot[1]));

    if (found == null) {
      return spot;
    }

    const cell = side === Depth.Cave ? found.mouth.cave : found.mouth.surface;

    return [
      worldCell(found.chunkX, cell % CHUNK_CELLS),
      worldCell(found.chunkY, Math.floor(cell / CHUNK_CELLS)),
    ];
  };

  /** Stand somewhere, at the layer in hand */
  const land = (spot: [number, number]): void => {
    const found = depth() === Depth.Cave ? throughNearest(spot, Depth.Cave) : spot;

    setQueued([]);
    setAt(found);
    setSpawns(standing(world(), found));
  };

  /** Stand where the nearest country of this kind is, if there is one */
  const goTo = (kind: Biome): void => {
    // The country is read off the surface: underground is the same
    // place, and the cave is found through the nearest mouth to it
    land(
      findCountry(surface(), kind, START, true) ??
        findCountry(surface(), kind, START, false) ??
        START,
    );
  };

  /**
   * Whether a board cell can be stood on here.
   *
   * The rock, the cliff faces and a volcano's lava stop a walk as they
   * do in the game, and the water does not
   */
  const passable = (cell: number): boolean => {
    const x = cell % BOARD_CELLS;
    const y = Math.floor(cell / BOARD_CELLS);
    const [originX, originY] = origin();

    return (
      ground().role(x, y) !== 'wall' &&
      !blocksWalk(world(), originX + x, originY + y) &&
      !isLavaAt(world(), originX + x, originY + y)
    );
  };

  /** One step, where the world allows it */
  const walk = (step: [number, number]): void => {
    setFacing(step);

    if (!passable((BOARD_CENTER + step[1]) * BOARD_CELLS + BOARD_CENTER + step[0])) {
      return;
    }
    setAt(([x, y]) => [x + step[0], y + step[1]]);
  };

  /**
   * Head for a cell, or as near to it as the ground allows. The route
   * is kept in world cells rather than board ones: the board is a
   * window that moves with the player, so a cell of it means somewhere
   * else by the time the next step lands
   */
  const headFor = (cell: { x: number; y: number }): void => {
    const to = boardIndexOf(cell);
    const [originX, originY] = origin();
    const found =
      to == null ? null : findPathNear(BOARD_CENTER * BOARD_CELLS + BOARD_CENTER, to, passable);

    const route: [number, number][] = [];

    for (const step of found ?? []) {
      route.push([originX + (step % BOARD_CELLS), originY + Math.floor(step / BOARD_CELLS)]);
    }
    setQueued(route);
  };

  /** The next cell of the route, taken at the pace the game walks */
  const onward = (): void => {
    const route = queued();

    if (route.length === 0) {
      return;
    }
    const [next, ...rest] = route;
    const [x, y] = at();
    const step: [number, number] = [next[0] - x, next[1] - y];

    setQueued(rest);
    // A route that no longer follows on is a route through ground that
    // has changed under it, so it is dropped rather than jumped along
    if (Math.abs(step[0]) + Math.abs(step[1]) !== 1) {
      setQueued([]);
      return;
    }
    walk(step);
  };

  onSettled(() => {
    goTo(wanted());

    const walked = (event: KeyboardEvent): void => {
      const step = STEPS.get(event.key);

      // A dungeon floor over the board takes the keys itself
      if (step == null || floor() !== DemoFloor.None) {
        return;
      }
      event.preventDefault();
      // A key is the player taking over, so whatever they were walking
      // toward is given up
      setQueued([]);
      walk(step);
    };
    const pacing = window.setInterval(onward, SLIDE_PACE);

    window.addEventListener('keydown', walked);
    return () => {
      window.clearInterval(pacing);
      window.removeEventListener('keydown', walked);
    };
  });

  return (
    <div class="flex flex-col gap-3 p-4">
      <div class="flex flex-wrap gap-3">
        <Select
          label="Screen"
          class="w-56"
          value={frame()}
          options={FRAME_OPTIONS}
          onChange={(chosen) => {
            setFrame(chosen);
          }}
        />
        <Select
          label="Generation"
          class="w-56"
          value={generation()}
          options={GENERATION_OPTIONS}
          onChange={(chosen) => {
            setGeneration(chosen);
            goTo(wanted());
          }}
        />
        <Select
          label="Go to"
          class="w-56"
          value={wanted()}
          options={optionsOf(BIOME_NAMES)}
          onChange={(chosen) => {
            setWanted(chosen);
            goTo(chosen);
          }}
        />
        <Select
          label="Board edge"
          class="w-56"
          value={settings().boardEdge}
          options={EDGE_OPTIONS}
          onChange={(chosen) => {
            setSetting('boardEdge', chosen);
          }}
        />
        <Select
          label="Light"
          class="w-56"
          value={carrying()}
          options={LIGHT_OPTIONS}
          onChange={(chosen) => {
            setCarrying(chosen);
          }}
        />
        <Select
          label="Hour"
          class="w-56"
          value={hour()}
          options={HOUR_OPTIONS}
          onChange={(chosen) => {
            setHour(chosen);
          }}
        />
        <Select
          label="Sky"
          class="w-56"
          value={weather()}
          options={optionsOf(WEATHER_NAMES)}
          onChange={(chosen) => {
            setWeather(chosen);
          }}
        />
        <Select
          label="Layer"
          class="w-56"
          value={depth()}
          options={[
            { value: Depth.Surface, label: 'Surface' },
            { value: Depth.Cave, label: 'Caves' },
          ]}
          onChange={(chosen) => {
            const going = chosen === Depth.Cave ? Depth.Cave : Depth.Surface;

            if (going === depth()) {
              return;
            }
            // Through the nearest mouth either way, the way a player
            // crosses between the layers
            const spot = throughNearest(at(), going);

            setDepth(going);
            setQueued([]);
            setAt(spot);
            setSpawns(standing(world(), spot));
          }}
        />
      </div>

      <Row>
        <Badge tone={mode() === '2d' ? 'tide' : 'leaf'}>{mode()}</Badge>
        <Badge tone="neutral">
          {shape().width} x {shape().height}
        </Badge>
        <Badge tone="leaf">{BIOME_NAMES[biome()]}</Badge>
        <Badge tone={depth() === Depth.Cave ? 'ember' : 'neutral'}>
          {depth() === Depth.Cave ? 'caves' : 'surface'}
        </Badge>
        <Button
          onClick={() => {
            setDark((was) => !was);
          }}
        >
          {dark() ? 'Light the caves' : 'Darken the caves'}
        </Button>
        <Badge tone="neutral">
          {at()[0]}, {at()[1]}
        </Badge>
        <Badge tone="neutral">
          level {levelAt(world(), at()[0], at()[1])} of {terraceTop(world())}
        </Badge>
        <Button
          onClick={() => {
            const found = findRoute(world(), at());

            if (found != null) {
              setAt(found);
              setSpawns(standing(world(), found));
            }
          }}
        >
          Nearest route
        </Button>
        <Button
          onClick={() => {
            setSeed(`${WORLD_SEED}-${Math.floor(Math.random() * 1000)}`);
            goTo(wanted());
          }}
        >
          Another world
        </Button>
        <Badge>{seed()}</Badge>
      </Row>

      <Row>
        <Select
          label="Raid site"
          class="w-56"
          value={site()}
          options={SITE_OPTIONS}
          onChange={(chosen) => {
            setSite(chosen);
          }}
        />
        <Button onClick={goToSite}>Nearest raid site</Button>
        <Badge tone="neutral">{siteNote() ?? 'Not looked for'}</Badge>
        <Button
          onClick={() => {
            registerDemoGateStyles();
            if (gateAnchor() != null) {
              setGateAnchor(null);
              return;
            }
            // Walked to a flat spot first, so every gate stands on level ground
            const spot = findGateSpot(world(), at(), getGateStyles().length);

            setQueued([]);
            setAt(spot);
            setSpawns([]);
            setGateAnchor(spot);
          }}
        >
          {gateAnchor() == null ? 'Place gates' : 'Clear gates'}
        </Button>
        <Select
          label="Dungeon"
          class="w-56"
          value={floor()}
          options={DEMO_FLOOR_OPTIONS}
          onChange={(chosen) => {
            setFloor(chosen);
          }}
        />
      </Row>

      {/* The board takes the whole of whatever it is put in, so the
          frame is what decides its shape and therefore which of the two
          ways it is drawn */}
      <div
        class="relative overflow-hidden rounded-panel border-4 border-tide bg-shade shadow-pop"
        style={{ width: `${shape().width}px`, height: `${shape().height}px`, 'max-width': '100%' }}
      >
        <ChunkCanvas
          biome={biome()}
          weather={weather()}
          lamp={lampCells()}
          time={hour() === LIVE_HOUR ? undefined : atClockHour(hour())}
          underground={depth() === Depth.Cave}
          lit={!dark()}
          yaw={yaw()}
          onTurn={(turned) => {
            setYaw(turned);
          }}
          latitude={0}
          caption="Demo chunk"
          at={at()}
          origin={origin()}
          facing={facing()}
          landmarks={sites().landmarks}
          beacons={sites().beacons}
          phenomena={NOTHING_MAPPED}
          ground={ground()}
          wanderers={NOTHING_MAPPED}
          coats={NOTHING_MAPPED}
          berries={NOTHING_MAPPED}
          picked={NOTHING_SET}
          dug={NOTHING_SET}
          auras={sites().auras}
          decorations={sceneryAround()}
          gates={shownGates()}
          spawns={withoutGates(windowed(spawns(), at()))}
          goal={queued().at(-1) ?? null}
          label={(index) => `Cell ${index}`}
          onPress={(cell) => {
            headFor(cell);
          }}
        />
        <DungeonDemoLayer floor={floor()} />
      </div>
    </div>
  );
}
