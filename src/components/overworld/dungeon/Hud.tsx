import { For, Show, createSignal, onCleanup, onSettled } from 'solid-js';
import type { JSX } from '@solidjs/web';
import type { DungeonWalk } from '../../../game/dungeon/store';
import { createLoad } from '../../app/create-load';
import { CloseIcon, LockIcon } from '../../icons';
import AnimatedSprite from '../../sprites/AnimatedSprite';
import { Button } from '../../styled';
import { type PartyMember, describeHud } from './hud-text';
import { sayDungeon } from './words';

/**
 * What the player keeps an eye on while walking a floor, as the mockup
 * draws it: dark glass panels over the cave, the dungeon's name in gold
 * and the floor and foes left on the left, and the way out on the right.
 * The locked party sits along the foot, clear of the menu button: a
 * sprite, name, level and health bar each, a fainted member greyed and
 * marked. The top row stops short of the corner where the game keeps
 * its fullscreen toggle. No map: the floor is found by walking it
 */

/** How often the party's health is read again while a floor is up, for medicine used meanwhile */
const PARTY_PACE = 15_000;

/** The mockup's panel: dark, translucent, rounded */
const PANEL =
  'rounded-[10px] bg-[rgba(22,27,38,0.86)] text-[#e8ecf3] shadow-float backdrop-blur-sm';

/** Where toasts start while a floor is up: the row's inset and its height with the waiting line shown, and a gap */
const TOAST_TOP = '6.75rem';

/** The bar's colour: green while healthy, gold past half, red near down */
function pickBarFill(share: number): string {
  if (share > 0.5) {
    return 'bg-[#6fd36f]';
  }
  return share > 0.25 ? 'bg-[#f0c24a]' : 'bg-[#ef5d5d]';
}

export default function DungeonHud(props: {
  walk: DungeonWalk;
  busy: boolean;
  /** Read the locked party's levels and health */
  readParty: (ids: readonly string[]) => Promise<PartyMember[]>;
  /** Bumped when a record changed elsewhere (medicine, a release), to read the party again */
  refresh: number;
  onLeave: () => void;
}): JSX.Element {
  const said = (): ReturnType<typeof describeHud> => describeHud(props.walk);
  const [pace, setPace] = createSignal(0);
  // A toast drops in at the top centre, which on a phone is the whole width
  // of this row, so while the floor is up the toasts start under it
  onSettled(() => {
    document.documentElement.style.setProperty('--toast-top', TOAST_TOP);
    return () => {
      document.documentElement.style.removeProperty('--toast-top');
    };
  });

  const timer = setInterval(() => {
    setPace((count) => count + 1);
  }, PARTY_PACE);

  onCleanup(() => {
    clearInterval(timer);
  });

  // Read again after every fight, when a record changes, and on a slow
  // pace for medicine used from a dialog over the board
  const party = createLoad(
    () =>
      `${props.walk.run.party.join(',')}|${props.walk.run.updatedAt}|${props.refresh}|${pace()}`,
    async (key): Promise<PartyMember[]> => props.readParty(key.split('|')[0].split(',')),
  );

  return (
    <div class="pointer-events-none absolute inset-3">
      {/* The first row stops short of the top-right corner, where the
          game's own fullscreen toggle sits, so nothing here lies under it */}
      <div class="flex w-full items-start justify-between gap-2 pr-14">
        <div class={`pointer-events-auto min-w-0 px-3.5 py-2 ${PANEL}`}>
          <p class="m-0 text-[15px] font-semibold tracking-wide whitespace-nowrap text-[#f0d27a] uppercase">
            {said().title}
          </p>
          <p class="m-0 text-[13px] font-semibold whitespace-nowrap tabular-nums">
            {said().floor}
            <span class="text-[#9aa6bb]"> · </span>
            {said().foes}
          </p>
          <Show when={props.busy}>
            <p class="m-0 text-[11px] text-[#9aa6bb] motion-safe:animate-pulse">
              {sayDungeon('hud_waiting')}
            </p>
          </Show>
        </div>
        <Button
          class="pointer-events-auto shrink-0"
          tone="ghost-danger"
          disabled={props.busy}
          onClick={props.onLeave}
        >
          {sayDungeon('hud_leave')}
        </Button>
      </div>
      <div
        class={`pointer-events-auto absolute right-0 bottom-0 max-w-[calc(100%-6.5rem)] px-2.5 py-1.5 ${PANEL}`}
      >
        <p class="m-0 flex items-center gap-1 text-[10px] font-semibold tracking-wide text-[#9aa6bb] uppercase">
          <LockIcon class="size-3" aria-hidden="true" />
          {sayDungeon('hud_party')}
        </p>
        <ol class="m-0 mt-1 flex list-none flex-row gap-0.5 p-0">
          <For each={party.latest() ?? []}>
            {(member) => (
              <li
                class={`flex w-[38px] flex-col items-center gap-px ${
                  member.share <= 0 ? 'text-[#7d879b]' : 'text-[#e8ecf3]'
                }`}
                aria-label={`${member.name}, ${
                  member.share > 0
                    ? sayDungeon('hud_level', { level: member.level })
                    : sayDungeon('hud_out')
                }`}
              >
                <span class="relative size-8 rounded-[6px] bg-[#38415a]">
                  <span
                    class={`block size-full ${member.share <= 0 ? 'opacity-45 grayscale' : ''}`}
                  >
                    <AnimatedSprite
                      species={member.species}
                      shiny={member.shiny}
                      female={member.female}
                      direction="Down"
                      still
                      fill
                      label=""
                    />
                  </span>
                  <Show when={member.share <= 0}>
                    <span
                      class="absolute -right-1 -bottom-1 flex size-3.5 items-center justify-center
                        rounded-full bg-[#ef5d5d] text-white"
                    >
                      <CloseIcon class="size-2.5" stroke-width="3" aria-hidden="true" />
                    </span>
                  </Show>
                </span>
                <span class="w-full truncate text-center text-[9px] leading-tight font-semibold">
                  {member.name}
                </span>
                <span class="text-[9px] leading-tight tabular-nums">
                  {member.share > 0
                    ? sayDungeon('hud_level', { level: member.level })
                    : sayDungeon('hud_out')}
                </span>
                <span class="h-[3px] w-full overflow-hidden rounded-full bg-[#38415a]">
                  <span
                    class={`block h-full rounded-full ${pickBarFill(member.share)}`}
                    style={{ width: `${Math.round(member.share * 100)}%` }}
                  />
                </span>
              </li>
            )}
          </For>
        </ol>
      </div>
    </div>
  );
}
