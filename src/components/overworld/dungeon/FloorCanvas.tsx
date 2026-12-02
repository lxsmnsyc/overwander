import { createMemo, createSignal, onSettled } from 'solid-js';
import type { JSX } from '@solidjs/web';
import createFloorOverlay, { type FloorOverlay } from '../../../canvas/dungeon';
import { type FloorBoard, readFloorBoard } from '../../../canvas/dungeon/board-floor';
import {
  FLOOR_FRAMING,
  type FloorLook,
  getFloorLook,
  hasDarkRoom,
} from '../../../canvas/dungeon/look';
import Weather from '../../../data/overworld/weather';
import type { MotionView } from '../../../game/dungeon/motion';
import type { DungeonWalk } from '../../../game/dungeon/store';
import { createLoad } from '../../app/create-load';
import ChunkCanvas, { type CellPlacing } from '../chunk-canvas';
import { readPartySight } from './party';
import { nameFoe } from './words';

/**
 * A dungeon floor on the board's own chunk view: the floor read as
 * terrain cells (cave ground, and rock as raised walls with their cliff
 * faces), what stands on it as the board's landmarks, and a canvas over
 * it for the puzzle tiles and a calling foe's mark.
 *
 * Wide screens are framed about twenty cells across (the chunk view's own
 * `framing`, so the world's board keeps its own), and a charset stands
 * about two cells tall as in the mockup. A phone keeps the board's own
 * close framing. A press is handed back as the floor cell under it
 */

/** The step each floor direction is, as the board takes `facing` */
const STEPS: [number, number][] = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
];

const NOTHING = new Map<number, never>();
const NOTHING_SET = new Set<number>();

export default function FloorCanvas(props: {
  walk: DungeonWalk;
  /** What the walker and the pieces are showing while a step plays out, or null at rest */
  motion?: MotionView | null;
  charset: string;
  calling: string | null;
  onPress: (x: number, y: number) => void;
  /** The board has been drawn from the walk it was last handed */
  onDrawn?: () => void;
}): JSX.Element {
  let overlayCanvas: HTMLCanvasElement | undefined;
  // Read only on a floor with a dark room: two cells until it lands, five once a light is among them
  const sight = createLoad(
    () => hasDarkRoom(props.walk.floor) && props.walk.run.party.join(','),
    async (key): Promise<number> => readPartySight(key.split(',')),
  );
  const look = createMemo((): FloorLook =>
    getFloorLook(props.walk.run.ref.kind, props.walk.floor, sight.latest() ?? undefined),
  );
  const board = createMemo((): FloorBoard =>
    readFloorBoard(props.walk, look(), props.motion ?? null),
  );
  const [placing, setPlacing] = createSignal<CellPlacing | null>(null);

  onSettled(() => {
    if (overlayCanvas == null) {
      return undefined;
    }

    // Read as the loop draws, untracked: the overlay follows the board every frame
    const made: FloorOverlay = createFloorOverlay(overlayCanvas, {
      get walk() {
        return props.walk;
      },
      get board() {
        return board();
      },
      get placing() {
        return placing();
      },
      get calling() {
        return props.calling;
      },
      get motion() {
        return props.motion ?? null;
      },
    });

    return () => {
      made.dispose();
    };
  });

  /** What a cell is, said for a screen reader: the foe standing there, or nothing */
  const label = (index: number): string => {
    for (const foe of props.walk.floor.foes) {
      if (board().foes.get(foe.id) === index) {
        return nameFoe(foe);
      }
    }
    return '';
  };

  return (
    <div class="absolute inset-0">
      <ChunkCanvas
        biome={look().ground}
        weather={Weather.Clear}
        lamp={look().light}
        lampColour={look().skin?.spec.lamp}
        backdrop={look().skin?.spec.backdrop}
        underground
        charset={props.charset}
        yaw={0}
        // Square on: the floor is walked with the arrows, so north stays up
        onTurn={() => undefined}
        latitude={0}
        caption=""
        at={board().at}
        origin={board().origin}
        facing={STEPS[props.walk.facing]}
        landmarks={board().landmarks}
        phenomena={NOTHING}
        ground={board().ground}
        wanderers={NOTHING}
        coats={board().coats}
        facings={board().facings}
        quietPeople
        plainBoard
        caveAmbient={look().dim}
        framing={FLOOR_FRAMING}
        berries={NOTHING}
        picked={NOTHING_SET}
        dug={board().dug}
        auras={NOTHING}
        decorations={board().decorations}
        follower={board().follower}
        pose={board().pose}
        spawns={board().spawns}
        goal={null}
        label={label}
        onPress={(cell) => {
          props.onPress(board().origin[0] - board().place + cell.x, board().origin[1] + cell.y);
        }}
        onPlaced={(_spotOf, found) => {
          setPlacing(found ?? null);
          props.onDrawn?.();
        }}
      />
      <canvas
        ref={overlayCanvas}
        aria-hidden="true"
        class="pointer-events-none absolute inset-0 block h-full w-full"
      />
    </div>
  );
}
