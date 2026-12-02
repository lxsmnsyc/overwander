import { For, Show } from 'solid-js';
import type { JSX } from '@solidjs/web';
import {
  EMBLEM_PATHS,
  EMBLEM_STROKE,
  EMBLEM_VIEW,
  type EmblemIcon,
} from '../../../canvas/gate/emblems';
import type { TransitState } from '../../../game/dungeon/transit';
import { DungeonKind } from '../../../model/dungeon-record';
import { nameDungeonKind, sayDungeon } from './words';

/**
 * The card over a dungeon floor while it loads, as the mockup draws it:
 * a night wash with the kind's gate emblem and name on the way in, and
 * the floor left dim over the floor reached on the stairs. It is opaque
 * from its first frame, so what loads under it is never seen half drawn,
 * and it takes every press while it is up. Its timing is the CSS
 * animations' and the transit store's; reduce motion fades each part
 */

/** The gate emblem each kind shows; a hideout has no gate of its own, so it takes the padlock */
const KIND_ICONS: Record<DungeonKind, EmblemIcon> = {
  [DungeonKind.Hideout]: 'padlock',
  [DungeonKind.Lair]: 'lair',
  [DungeonKind.EliteFour]: 'league',
  [DungeonKind.VictoryRoad]: 'league',
  [DungeonKind.Frontier]: 'frontier',
  [DungeonKind.EndlessStair]: 'stair',
  [DungeonKind.CompanionTrail]: 'trail',
  [DungeonKind.Summit]: 'summit',
};

const RISE = 'animate-[transit-rise_var(--motion-base)_var(--ease-settle)_both]';

function EmblemSvg(props: { kind: DungeonKind; class: string }): JSX.Element {
  return (
    <svg
      class={props.class}
      viewBox={`0 0 ${EMBLEM_VIEW} ${EMBLEM_VIEW}`}
      fill="none"
      stroke="currentColor"
      stroke-width={EMBLEM_STROKE}
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <For each={EMBLEM_PATHS[KIND_ICONS[props.kind]]}>{(path) => <path d={path} />}</For>
    </svg>
  );
}

export default function DungeonTransition(props: {
  state: TransitState;
  kind: DungeonKind;
}): JSX.Element {
  const closing = (): boolean => props.state.phase !== 'opening';
  const stagger = (step: number): JSX.CSSProperties => ({
    'animation-delay': `calc(var(--motion-stagger) * ${step})`,
  });

  return (
    <div
      role="status"
      class={`motion-crossfade pointer-events-auto fixed inset-0 z-[70] grid place-items-center
        overflow-hidden bg-[radial-gradient(ellipse_at_50%_42%,#1b2748_0%,#0b1020_70%)] text-center
        text-[#e9f0fb] ${
          closing()
            ? 'animate-[transit-in_var(--motion-base)_var(--ease-settle)_both]'
            : 'animate-[transit-out_var(--motion-scene-exit)_var(--ease-exit)_both]'
        }`}
    >
      <div class="flex max-w-full flex-col items-center gap-3.5 p-6">
        <Show
          when={props.state.entering}
          fallback={
            <>
              <p
                class={`m-0 flex items-center gap-2 text-xs font-extrabold tracking-[0.12em]
                  text-[#9aa8c0] uppercase ${RISE}`}
              >
                <EmblemSvg kind={props.kind} class="size-5 text-gold" />
                {nameDungeonKind(props.kind)}
              </p>
              <p
                class={`m-0 font-display text-3xl font-semibold text-[#9aa8c0] tabular-nums opacity-60 ${RISE}`}
                style={stagger(1)}
              >
                {sayDungeon('hud_floor', { floor: props.state.from ?? 0 })}
              </p>
              <p
                class={`m-0 font-display text-6xl font-semibold text-gold tabular-nums sm:text-7xl
                  animate-[transit-drop_var(--motion-move)_var(--ease-spring)_both]`}
                style={stagger(3)}
              >
                {sayDungeon('hud_floor', { floor: props.state.floor })}
              </p>
            </>
          }
        >
          <p
            class={`m-0 rounded-full bg-tide px-3.5 py-1 text-xs font-extrabold tracking-[0.12em]
              text-on-accent uppercase shadow-[0_3px_0_var(--blue-shade)] ${RISE}`}
          >
            {sayDungeon('transit_entering')}
          </p>
          <span
            class={`grid size-24 place-items-center rounded-full border-2 border-[#2e3d5e]
              bg-[#141c33] text-gold shadow-[0_6px_0_#070b16,0_18px_28px_-10px_rgba(0,0,0,0.6)]
              animate-[transit-rise_var(--motion-move)_var(--ease-spring)_both]`}
            style={stagger(1)}
          >
            <EmblemSvg kind={props.kind} class="size-[52px]" />
          </span>
          <p
            class={`m-0 font-display text-3xl font-semibold sm:text-4xl ${RISE}`}
            style={stagger(2)}
          >
            {nameDungeonKind(props.kind)}
          </p>
          <p
            class={`m-0 font-display text-xl font-semibold text-gold tabular-nums ${RISE}`}
            style={stagger(3)}
          >
            {sayDungeon('hud_floor', { floor: props.state.floor })}
          </p>
        </Show>
        <span class="mt-1 h-1.5 w-32 overflow-hidden rounded-full bg-[#1d2742]">
          <span
            class="block h-full w-2/5 rounded-full bg-tide
              animate-[transit-meter_1200ms_var(--ease-settle)_infinite]"
          />
        </span>
      </div>
    </div>
  );
}
