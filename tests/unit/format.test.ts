import { describe, expect, it } from 'vitest';
import { formatDate, formatTokens } from '../../src/lib/format.ts';

describe('lukujen muotoilu', () => {
  it('lyhentää suuret luvut ja kirjoittaa kuukauden sanana', () => {
    expect(formatTokens(1_048_576)).toBe('1M tokens');
    expect(formatTokens(200_000)).toBe('200K tokens');
    expect(formatDate('2027-03-23T12:00:00Z')).toBe('Mar 23, 2027');
  });
});
