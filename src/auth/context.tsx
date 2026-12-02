import { useLocation } from '@solidjs/router';
import {
  type Accessor,
  type ParentProps,
  Show,
  createContext,
  createSignal,
  onSettled,
  untrack,
  useContext,
} from 'solid-js';
import type { JSX } from '@solidjs/web';
import { asRecord } from '../model/normalize';
import type { PlayerIdentity } from './user';

export interface AuthState {
  /**
   * The signed-in user; null while loading or signed out
   */
  user: Accessor<PlayerIdentity | null>;
  /**
   * True until the first auth state resolves on the client
   */
  loading: Accessor<boolean>;
}

const AuthContext = createContext<AuthState>();

/** The session, from the `AuthProvider` above. Without one it throws: a missing provider is a bug */
export function useAuth(): AuthState {
  return useContext(AuthContext);
}

/** The signed-in player, given by `SignedIn` to everything under it */
const PlayerContext = createContext<Accessor<PlayerIdentity>>();

/**
 * The signed-in player, for anything drawn under `SignedIn`. There is
 * always one there, so it is never null. Without a `SignedIn` above it
 * throws: a screen that reads the player outside one is a bug
 */
export function usePlayer(): Accessor<PlayerIdentity> {
  return useContext(PlayerContext);
}

/**
 * Draw `children` only while someone is signed in, with the player
 * given to them and to `usePlayer` below. `fallback` is drawn while
 * the session loads or nobody is signed in
 */
export function SignedIn(props: {
  fallback?: JSX.Element;
  children: (player: Accessor<PlayerIdentity>) => JSX.Element;
}): JSX.Element {
  const auth = useAuth();

  return (
    <Show when={auth.user()} fallback={props.fallback}>
      {(player) => <PlayerContext value={player}>{props.children(player)}</PlayerContext>}
    </Show>
  );
}

/**
 * The pages that are not the game.
 *
 * `/demo/*` stages a battle out of a seed and reads nothing and
 * writes nothing: there is no player, so there is no session to
 * open. Naming them here rather than giving every page a prop keeps
 * the root layout one shape, and the list is short because the game
 * is the default
 */
const SESSIONLESS = '/demo';

/**
 * The demo pages that show a signed-in player's own data (the browser
 * tests open them), so they read the session like the game does
 */
const DEMOS_WITH_PLAYER = new Set(['/demo/auction', '/demo/gifts']);

/**
 * Tracks the session for the whole app. The subscription lives in
 * onSettled, which never runs during SSR, so the server renders the
 * signed-out shell and the client hydrates the session.
 *
 * The auth client is brought in **on demand**: a page with no player
 * on it should not fetch the auth machinery, and loading it inside
 * `onSettled` keeps it in a chunk of its own
 */
export default function AuthProvider(props: ParentProps): JSX.Element {
  const [user, setUser] = createSignal<PlayerIdentity | null>(null);
  const [loading, setLoading] = createSignal(true);
  const location = useLocation();

  onSettled(() => {
    // No session here, and none coming: the shell settles as
    // signed-out rather than sitting on "loading" for ever
    const path = untrack(() => location.pathname);

    if (path.startsWith(SESSIONLESS) && !DEMOS_WITH_PLAYER.has(path)) {
      setLoading(false);
      return undefined;
    }

    const session = { unsubscribe: null as (() => void) | null, dropped: false };

    Promise.all([import('./auth-client'), import('./user'), import('./session')])
      .then(([{ default: authClient }, { asPlayerIdentity }, { forgetIdToken }]) => {
        // Unmounted while the client was in the air: nothing to subscribe
        // to any more, and nothing to leave running
        if (session.dropped) {
          return;
        }

        let previous: string | null = null;

        session.unsubscribe = authClient.$store.atoms.session.subscribe((state) => {
          const held = asRecord(state);

          if (held.isPending === true) {
            return;
          }

          const next = asPlayerIdentity(held.data);

          if (next?.uid !== previous) {
            forgetIdToken();
          }
          // The boxes kept for the last player are not the next one's business
          if (previous != null && next == null) {
            import('./box')
              .then(({ forgetBoxes }) => {
                forgetBoxes();
              })
              .catch(() => {
                // Nothing kept, so nothing to forget
              });
          }
          previous = next?.uid ?? null;
          setUser(next);
          setLoading(false);
        });
      })
      .catch(() => {
        // Nothing to fall back to: a session that cannot be read is a
        // signed-out one, and the shell says so rather than hanging
        setLoading(false);
      });

    return () => {
      session.dropped = true;
      session.unsubscribe?.();
    };
  });

  return <AuthContext value={{ user, loading }}>{props.children}</AuthContext>;
}
