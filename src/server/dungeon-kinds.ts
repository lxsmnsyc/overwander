import 'server-only';
import registerEliteFour from './dungeon-elite-four';
import registerEndlessStair from './dungeon-stair';
import registerFrontier from './dungeon-frontier';
import registerHideout from './dungeon-hideout';
import registerLair from './dungeon-lair';
import registerSummit from './dungeon-summit';
import registerCompanionTrail from './dungeon-trail';

/**
 * Every dungeon kind's server registrations: rosters and hooks, lock
 * checks and start floors, written into `dungeon-registry.ts`.
 *
 * The fights, the gates and the runs call `loadDungeonKinds()` before
 * they read the registry, so the registrations are in however the
 * server is first reached. A kind module imports only the registry,
 * never the modules that load it, which keeps the imports free of
 * cycles. A new kind adds one call here.
 */

let loaded = false;

/** Register every kind's server side, once */
export default function loadDungeonKinds(): void {
  if (loaded) {
    return;
  }
  loaded = true;
  registerEliteFour();
  registerSummit();
  registerEndlessStair();
  registerCompanionTrail();
  registerFrontier();
  registerLair();
  registerHideout();
}
