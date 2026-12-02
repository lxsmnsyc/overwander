import claimDevAdmin from './roles';
import { DEFAULT_CHARSET } from '../data/overworld/charsets';
import { DEFAULT_PLAYER_NAME, asPlayerName } from '../model/nickname';
import { type Unwatch, watchRow } from './watch';
import getIdToken from './session';
import { readOnly } from './server-calls';
import { requireReader, requireUid } from '../server/auth';
import check, { MAYBE_ID, PLAYER_NAME, TOKEN, UID, UID_BATCH } from '../server/validate';
import { readProfileRows, writeBuddy, writeNickname } from '../server/profile';
import batchedQuery from './batched-query';
import type { PlayerIdentity } from './user';

/**
 * The minimal personal details a player can set, plus their gold
 * balance. Stored per user in `profiles`; a player may only write
 * their own nickname and buddy, both through the server
 */
export interface Profile {
  /**
   * Display name shown to other players
   */
  nickname: string;
  /**
   * The overworld character this trainer is seen as, everywhere from a
   * lobby row to the chunk they are walking. A sheet under
   * `sprites/overworld`; written by the server alone, since wearing
   * one takes earning it
   */
  sprite: string;
  /**
   * The in-game currency balance
   */
  gold: number;
  /**
   * What this account is, beyond a player: an empty string for
   * everybody who signs up, and whatever the game comes to call its
   * staff for the few who are not.
   *
   * It is a **string** rather than a flag or an enum so the set of
   * roles can grow without a migration. Nothing a browser sends may
   * name it: the grants let a player write only their nickname and
   * buddy. A role is granted out of band, the way gold is
   */
  role: string;
  /**
   * Whether the account is shut out of the game.
   *
   * A banned account can still sign in and read (there is nothing to
   * gain by hiding what has happened to it) and can do nothing else:
   * every privileged call refuses it before it reads a thing. Like
   * the role, it is written by the server alone
   */
  banned: boolean;
  /**
   * Why, in a sentence, for the player to read on the way in. Empty
   * for an account nobody has banned, and for one banned without a
   * word said
   */
  banReason: string;
  /**
   * The catch walking at the player's side, or an empty string when
   * they walk alone. A column of the profile because it is read on
   * nearly every overworld action
   */
  buddy: string;
  /**
   * The earned title worn under the nickname, or null for none. A
   * Title id from `src/data/ids/titles.ts`; written by the server
   * alone, since wearing one takes earning it
   */
  title: number | null;
}

const PROFILE_TABLE = 'profiles';

/**
 * The store hands back untyped rows; normalize the fields instead of
 * blindly asserting the shape
 */
function asProfile(data: Record<string, unknown>): Profile {
  return {
    nickname: typeof data.nickname === 'string' ? data.nickname : DEFAULT_PLAYER_NAME,
    sprite: typeof data.sprite === 'string' && data.sprite !== '' ? data.sprite : DEFAULT_CHARSET,
    gold: typeof data.gold === 'number' ? data.gold : Number(data.gold ?? 0),
    buddy: typeof data.buddy_id === 'string' ? data.buddy_id : '',
    // Everybody is a player until somebody says otherwise, so a
    // record without the field is one
    role: typeof data.role === 'string' ? data.role : '',
    // Everybody is welcome until somebody says otherwise
    banned: data.banned === true,
    banReason: typeof data.ban_reason === 'string' ? data.ban_reason : '',
    title: typeof data.title === 'number' ? data.title : null,
  };
}

export async function getProfile(uid: string): Promise<Profile | null> {
  return (await getProfiles([uid])).get(uid) ?? null;
}

/**
 * Several profiles in one read, for a screen naming a roomful of
 * players: a lobby, a history, a summary. A uid nobody answers to is
 * simply absent from the map
 */
export async function getProfiles(uids: string[]): Promise<Map<string, Profile>> {
  const found = new Map<string, Profile>();
  const wanted: string[] = [];

  for (const uid of new Set(uids)) {
    if (uid !== '') {
      wanted.push(uid);
    }
  }

  if (wanted.length === 0) {
    return found;
  }

  for (const row of await readProfilesOnServer(await getIdToken(), wanted)) {
    found.set(String(row.id), asProfile(row));
  }
  return found;
}

async function readProfilesOnServer(
  token: string,
  uids: string[],
): Promise<Record<string, unknown>[]> {
  'use server';
  check(TOKEN, token);
  check(UID_BATCH, uids);
  await requireReader(token);
  return readProfileRows(uids);
}
readOnly(readProfilesOnServer);

/**
 * `getProfile` for a list whose every row watches its own player: the
 * reads made in the same moment go out as one `getProfiles`. Browser
 * only, since the queue is shared by everyone in the module
 */
export const getProfileBatched = batchedQuery(
  getProfiles,
  (found, uid: string): Profile | null => found.get(uid) ?? null,
  { limit: 50 },
);

/** The charset each player was last seen wearing, by uid */
const seenSprites = new Map<string, string>();

/**
 * The charset a player was last seen wearing, or the default before any
 * answer. A board that remounts after a battle starts from this rather
 * than from the default, so the walker is not drawn as Red while the
 * profile is read again
 */
export function getSeenSprite(uid: string): string {
  return seenSprites.get(uid) ?? DEFAULT_CHARSET;
}

/**
 * Follow the profile as it changes. Gold moves whenever the player
 * earns or spends, and the balance should not wait for a reload
 */
export function watchProfile(uid: string, onChange: (profile: Profile | null) => void): Unwatch {
  // A change carries the whole row, so it is taken as it stands rather than read again
  return watchRow(
    PROFILE_TABLE,
    `id=eq.${uid}`,
    async () => getProfileBatched(uid),
    (profile) => {
      // Kept for the next board to mount, which starts before this answers
      if (profile != null) {
        seenSprites.set(uid, profile.sprite);
      }
      onChange(profile);
    },
    asProfile,
  );
}

/**
 * The fields a player edits themselves; the balance is off limits
 * here and only moves through grantGold and spendGold
 */
export type ProfileDetails = Pick<Profile, 'nickname'>;

export async function saveProfile(uid: string, details: ProfileDetails): Promise<void> {
  // Cleaned here as well as by the column's own constraint. The
  // constraint is what makes the rule true — this row is the one thing
  // a browser writes for itself — and this is what keeps a name the
  // player typed from being refused outright when it can be trimmed
  await saveNicknameOnServer(await getIdToken(), uid, asPlayerName(details.nickname));
}

/** A player renames themselves only, so another uid writes nothing */
async function saveNicknameOnServer(
  token: string,
  player: string,
  nickname: string,
): Promise<void> {
  'use server';
  check(TOKEN, token);
  check(UID, player);
  check(PLAYER_NAME, nickname);
  const uid = await requireUid(token);

  if (player === uid) {
    await writeNickname(uid, nickname);
  }
}

/**
 * Point the profile's buddy at a catch, or clear it with an empty
 * string. It is written apart from the other details because it is
 * set from the catch sheet rather than from the profile form; see
 * [`src/auth/buddy.ts`](./buddy.ts) for what the field means
 */
export async function setBuddyField(uid: string, catchId: string): Promise<void> {
  await setBuddyOnServer(await getIdToken(), uid, catchId);
}

async function setBuddyOnServer(token: string, player: string, catchId: string): Promise<void> {
  'use server';
  check(TOKEN, token);
  check(UID, player);
  check(MAYBE_ID, catchId);
  const uid = await requireUid(token);

  if (player === uid) {
    await writeBuddy(uid, catchId === '' ? null : catchId);
  }
}

/**
 * The profile as a fresh account would have it, for the screens that
 * draw one before the row lands
 */
export function deriveProfileDefaults(user: PlayerIdentity): Profile {
  return {
    nickname: asPlayerName(user.displayName ?? user.email?.split('@')[0] ?? ''),
    sprite: DEFAULT_CHARSET,
    gold: 0,
    buddy: '',
    // An account opens as a player, and welcome, whatever it may be
    // made later
    role: '',
    banned: false,
    banReason: '',
    // A title is earned before it is worn
    title: null,
  };
}

/**
 * The user's profile. The row itself is created by a database trigger
 * the moment the account is, so what is left to this call is the
 * cosmetics: seed the display name from whatever the auth method
 * already knows, once, and hand a development build its keys
 */
export async function ensureProfile(user: PlayerIdentity): Promise<Profile> {
  const existing = await getProfile(user.uid);
  const defaults = deriveProfileDefaults(user);

  // The trigger writes 'Trainer' when the provider offered no name;
  // a provider that did offer one fills it in on first sight
  if (existing != null) {
    let held = existing;

    if (held.nickname === DEFAULT_PLAYER_NAME && defaults.nickname !== DEFAULT_PLAYER_NAME) {
      await saveProfile(user.uid, { nickname: defaults.nickname });
      held = { ...held, nickname: defaults.nickname };
    }
    // The trigger usually wins the race, so the dev keys are handed
    // out here too, not only to the account that outran its own row
    if (import.meta.env.DEV && held.role === '') {
      try {
        return { ...held, role: await claimDevAdmin() };
      } catch {
        // The keys are a convenience; signing in is not worth
        // failing over them
      }
    }
    return held;
  }

  // The trigger has not landed yet (a fresh sign-up racing its own
  // first page): behave as though it had
  if (import.meta.env.DEV) {
    try {
      return { ...defaults, role: await claimDevAdmin() };
    } catch {
      return defaults;
    }
  }
  return defaults;
}
