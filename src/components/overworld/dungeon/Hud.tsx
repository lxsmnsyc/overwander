import { For, Show, createSignal, onCleanup } from 'solid-js';
import type { JSX } from '@solidjs/web';
import type { DungeonWalk } from '../../../game/dungeon/store';
import { createLoad } from '../../app/create-load';
import { Button } from '../../styled';
import { type PartyMember, describeHud } from './hud-text';
import { sayDungeon } from './words';

/**
 * What the player keeps an eye on while walking a floor, as the mockup
 * draws it: dark glass panels over the cave, the dungeon's name in gold
 * and the floor and foes left on the left, the locked party's levels and
 * health bars on the right, and the way out under them. No map: the
 * floor is found by walking it
 */

/** How often the party's health is read again while a floor is up, for medicine used meanwhile */
const PARTY_PACE = 15_000;

/** The mockup's panel: dark, translucent, rounded */
const PANEL = 'rounded-[10px] bg-[rgba(22,27,38,0.86)] text-[#e8ecf3] shadow-float backdrop-blur-sm';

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
    <div class="pointer-events-none absolute inset-x-3 top-3 flex flex-wrap items-start justify-between gap-2">
      <div class={`pointer-events-auto px-3.5 py-2 ${PANEL}`}>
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
      <div class="pointer-events-auto ml-auto flex flex-col items-end gap-2">
        <div class={`px-3 py-2 ${PANEL}`}>
          <p class="m-0 text-[11px] font-semibold tracking-wide text-[#9aa6bb] uppercase">
            {sayDungeon('hud_party')}
          </p>
          <ol class="m-0 mt-1 flex list-none flex-row gap-1.5 p-0">
            <For each={party.latest() ?? []}>
              {(member) => (
                <li
                  class={`relative h-[18px] w-[30px] rounded-[5px] bg-[#38415a] ${
                    member.share <= 0 ? 'text-[#6b7488]' : 'text-[#e8ecf3]'
                  }`}
                >
                  <span class="absolute top-0.5 left-1 text-[9px] leading-none font-semibold">
                    {member.share > 0
                      ? sayDungeon('hud_level', { level: member.level })
                      : sayDungeon('hud_out')}
                  </span>
                  <Show when={member.share > 0}>
                    <span
                      class={`absolute bottom-[3px] left-[3px] h-[3px] rounded-full ${pickBarFill(member.share)}`}
                      style={{ width: `${Math.round(member.share * 24)}px` }}
                    />
                  </Show>
                </li>
              )}
            </For>
          </ol>
        </div>
        <Button tone="ghost-danger" disabled={props.busy} onClick={props.onLeave}>
          {sayDungeon('hud_leave')}
        </Button>
      </div>
    </div>
  );
}
