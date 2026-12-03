/**
 * What the sprite import needs to tell the collection's Shadow slots
 * from the game's own forms. Kept apart from `import.ts`, which runs
 * as soon as it is loaded, so a test can reach these
 */

/**
 * Whether a form name on a sheet is a Shadow drawing: `Shadow`, and
 * the ones with a part beside it such as `Shadow_Original`,
 * `Shadow_Galar` or `Primal_Shadow`
 */
export function isShadowFormName(name: unknown): boolean {
  return typeof name === 'string' && /(^|_)Shadow(_|$)/.test(name);
}

/**
 * The species names a `true-shadows.yaml` file writes as values: the
 * shadow of each counterpart and the shapes it can be worn into. They
 * are values rather than keys, so a reader of the file's keys alone
 * would find none of them
 */
export function listShadowValues(text: string): string[] {
  const names: string[] = [];

  for (const [, name] of text.matchAll(/^ {2}\w+: (\w+)\s*$/gm)) {
    names.push(name);
  }
  return names;
}

/**
 * Whether a species name is a true shadow or a shape of one
 * (`KyogreShadow`, `KyogreShadowPrimal`, `RayquazaShadowMega`), and not
 * a name that only has the word in it, such as a Zenith
 */
export function isShadowSpeciesName(name: string): boolean {
  return /Shadow(Primal|Mega)?$/.test(name);
}
