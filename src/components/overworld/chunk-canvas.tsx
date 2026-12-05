import type { JSX } from '@solidjs/web';
import { Show, createEffect, createSignal, onSettled } from 'solid-js';
import { BOARD_CENTER } from '../../overworld/board';
import { boardIndexOf } from '../../canvas/overworld/board';
import createChunkView, {
  type ChunkCanvasProps,
  type ChunkView,
} from '../../canvas/overworld/chunk-view';
import settings from '../app/settings';
import { m } from '../../i18n/paraglide/messages.js';

export type {
  CellPlacer,
  CellPlacing,
  CellSpot,
  RiddenCoat,
  SpawnCoat,
  ChunkCanvasProps,
} from '../../canvas/overworld/chunk-view';

/**
 * The chunk the player is standing in: the two canvases it is drawn
 * on, with `src/canvas/overworld/chunk-view` drawing it for as long as
 * they are mounted. A browser with no WebGL gets a message in its place,
 * since the board is drawn only through the scene
 */
export default function ChunkCanvas(props: ChunkCanvasProps): JSX.Element {
  let stage: HTMLCanvasElement | undefined;
  let canvas: HTMLCanvasElement | undefined;
  let view: ChunkView | null = null;
  const [unsupported, setUnsupported] = createSignal(false);

  onSettled(() => {
    if (stage == null || canvas == null) {
      return undefined;
    }
    // The props themselves, so the board reads them as they change
    const made = createChunkView({ stage, canvas }, props, settings, () => {
      setUnsupported(true);
    });

    view = made;
    return () => {
      view = null;
      made.dispose();
    };
  });

  // Whatever the board is drawn from changing is a picture worth drawing again
  createEffect(
    (): unknown[] => {
      const read: unknown[] = Object.values(props);

      read.push(settings());
      return read;
    },
    () => {
      view?.invalidate();
    },
  );

  /** What the player is facing, said for a screen reader since the board is paint */
  const ahead = (): string => {
    const index = boardIndexOf({
      x: BOARD_CENTER + props.facing[0],
      y: BOARD_CENTER + props.facing[1],
    });

    return index == null ? '' : props.label(index);
  };

  return (
    <>
      {/* The scene: the ground, the cliffs, everything standing on
          them, the hour's light, the sky and the compass, drawn with a
          depth buffer so a step up hides what is behind it however the
          camera is walked round. The view swaps it for a fresh element
          when the scene is rebuilt */}
      <canvas
        ref={stage}
        aria-hidden="true"
        class="pointer-events-none absolute inset-0 block h-full w-full"
      />
      <canvas
        ref={canvas}
        // Focusable, so the chunk is still reachable by keyboard now
        // that its cells are paint rather than 256 buttons
        tabindex={0}
        // The walking keys are read at the window, and this is what
        // says they still count while the board itself has the
        // keyboard rather than only while nothing does
        data-game-keys=""
        role="application"
        // The caption is painted, so it is said here as well: it is the
        // only place the chunk names itself now
        aria-label={m.board_chunk_map({
          caption: props.caption,
          ahead: ahead() || m.board_empty_ground(),
        })}
        // The board takes the gestures rather than the page: a two
        // finger twist here would otherwise be the browser's own pinch,
        // and a drag would scroll whatever is behind it
        style={{ 'touch-action': 'none' }}
        // A line round the picture while the keyboard is in here: the
        // camera keys only work while this has focus
        class="absolute inset-0 block h-full w-full focus:outline-2 focus:-outline-offset-2
          focus:outline-tide"
      />
      <Show when={unsupported()}>
        <div class="pointer-events-none absolute inset-0 flex items-center justify-center p-4">
          <p
            role="alert"
            class="max-w-sm rounded-lg border-2 border-line bg-paper px-4 py-3 text-center text-sm
              text-ink shadow-float"
          >
            {m.board_no_webgl()}
          </p>
        </div>
      </Show>
    </>
  );
}
