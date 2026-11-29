import * as v from 'valibot';
import Landmark from '../ids/landmarks';
import { LANDMARK_IDS } from '../ids/names';
import { idOf, localeStringTable } from '../yaml';
import landmarksFile from './landmarks.yaml';

export default Landmark;

/**
 * The landmarks, read out of `landmarks.yaml` and
 * `text/en/landmarks.yaml`; the numbers are `ids/landmarks.ts`
 */
const LANDMARK = v.strictObject({
  weight: v.pipe(v.number(), v.minValue(0)),
  picture: v.optional(v.string()),
  taken: v.optional(v.string()),
  underground: v.optional(v.string()),
});

/** A landmark's pictures, for `landmark-sprite.ts` */
export interface LandmarkArt {
  picture?: string;
  taken?: string;
  underground?: string;
}

/**
 * Every landmark, which is the list the country rolls from once its
 * biome has taken out what cannot be there
 */
export const LANDMARKS: Landmark[] = [];

/**
 * How often each is rolled out in the country, as a weight against
 * the rest of its biome's pool. A flat roll made a legendary's lair as
 * common as a berry patch, which is the whole of why this exists
 */
export const LANDMARK_WEIGHTS: Record<number, number> = {};

/** Display names for the landmarks */
export const LANDMARK_NAMES = localeStringTable<Landmark>(
  LANDMARK_IDS,
  import.meta.glob('../text/*/landmarks.yaml', { eager: true, import: 'default' }),
  'text/<locale>/landmarks.yaml',
);

/** What each is drawn as, where it is drawn as a thing at all */
export const LANDMARK_ART: Record<number, LandmarkArt> = {};

/**
 * The landmarks placed after the roll rather than rolled: they have no
 * record in `landmarks.yaml`, so no weight, no picture and no place in
 * `LANDMARKS`. A weight of 0 in the pool would still move the roll's
 * last-kind fallback, and with it the live world
 */
export const PLACED_LANDMARKS: ReadonlySet<Landmark> = new Set([Landmark.DungeonGate]);

for (const [name, written] of Object.entries(
  v.parse(v.record(v.string(), LANDMARK), landmarksFile),
)) {
  const landmark = idOf<Landmark>(LANDMARK_IDS, name, `landmarks.yaml: ${name}`);

  if (PLACED_LANDMARKS.has(landmark)) {
    throw new Error(`landmarks.yaml: ${name} is placed, not rolled, so it has no record`);
  }
  LANDMARKS.push(landmark);
  LANDMARK_WEIGHTS[landmark] = written.weight;
  LANDMARK_ART[landmark] = {
    picture: written.picture,
    taken: written.taken,
    underground: written.underground,
  };
}
LANDMARKS.sort((one, two) => one - two);

// Every landmark the enum has is written down, so none is unrollable or
// nameless. A placed one needs its name only
for (const [name, landmark] of Object.entries(LANDMARK_IDS)) {
  if (!Object.hasOwn(LANDMARK_NAMES, landmark)) {
    throw new Error(`${name} needs a name in text/en`);
  }
  if (!PLACED_LANDMARKS.has(landmark) && !Object.hasOwn(LANDMARK_WEIGHTS, landmark)) {
    throw new Error(`${name} needs a record in landmarks.yaml and a name in text/en`);
  }
}
