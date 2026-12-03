import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  isShadowFormName,
  isShadowSpeciesName,
  listShadowValues,
} from '../../scripts/sprites/shadow.ts';

describe('the sprite import and the true shadows', () => {
  it('reads a Shadow slot by its form name, suffix or not', () => {
    expect(isShadowFormName('Shadow')).toBe(true);
    expect(isShadowFormName('Shadow_Original')).toBe(true);
    expect(isShadowFormName('Shadow_Galar')).toBe(true);
    expect(isShadowFormName('Primal_Shadow')).toBe(true);
    expect(isShadowFormName('Mega')).toBe(false);
    expect(isShadowFormName('Shadowy')).toBe(false);
    expect(isShadowFormName(null)).toBe(false);
  });

  it('names a shadow species and the shapes it is worn into', () => {
    expect(isShadowSpeciesName('KyogreShadow')).toBe(true);
    expect(isShadowSpeciesName('KyogreShadowPrimal')).toBe(true);
    expect(isShadowSpeciesName('RayquazaShadowMega')).toBe(true);
    expect(isShadowSpeciesName('CalyrexShadowZenith')).toBe(false);
    expect(isShadowSpeciesName('Kyogre')).toBe(false);
  });

  it('finds the shadows a true-shadows file writes as values', () => {
    const text = [
      '# note',
      'shadows:',
      '  Articuno: ArticunoShadow',
      '  Kyogre: KyogreShadow',
      'shapes:',
      '  KyogrePrimal: KyogreShadowPrimal',
    ].join('\n');

    expect(listShadowValues(text)).toEqual([
      'ArticunoShadow',
      'KyogreShadow',
      'KyogreShadowPrimal',
    ]);
  });

  it('finds every shadow the data file holds', () => {
    const text = readFileSync('src/data/species/true-shadows.yaml', 'utf8');
    const names = listShadowValues(text);

    expect(names).toContain('MewtwoShadow');
    expect(names).toContain('RayquazaShadowMega');
    expect(names).toHaveLength(20);
  });
});
