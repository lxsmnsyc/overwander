import { describe, expect, it, vi } from 'vitest';

import { DEFAULT_CHARSET } from '../../src/data/overworld/charsets';

/**
 * A board that remounts after a battle starts from the charset the
 * player was last seen in, not from the default.
 */

let answer: (value: unknown) => void = () => undefined;

vi.mock('../../src/auth/watch', () => ({
  watchRow: (
    _table: string,
    _filter: string,
    _read: () => Promise<unknown>,
    onChange: (value: unknown) => void,
  ) => {
    answer = onChange;
    return () => undefined;
  },
}));

describe('getSeenSprite', () => {
  it('is the default before any profile answers', async () => {
    const { getSeenSprite } = await import('../../src/auth/profile');

    expect(getSeenSprite('nobody')).toBe(DEFAULT_CHARSET);
  });

  it('keeps the equipped charset after the watch is dropped', async () => {
    const { getSeenSprite, watchProfile } = await import('../../src/auth/profile');
    const unwatch = watchProfile('alice', () => undefined);

    answer({ sprite: 'characters/hgss/ethan' });
    unwatch();
    expect(getSeenSprite('alice')).toBe('characters/hgss/ethan');
  });
});
