import { describe, expect, it } from 'vitest';
import { formatContext, formatDate, formatMoney, formatPrice } from '../../src/lib/format.ts';

describe('lukujen muotoilu', () => {
  it('näyttää rahasummat dollareina', () => {
    expect(formatMoney(8.5)).toBe('$8.50');
    expect(formatMoney(0.0012)).toBe('$0.0012');
    expect(formatMoney(0.00001)).toBe('less than $0.0001');
    expect(formatPrice(2, 10)).toBe('$2.00 / $10.00');
    expect(formatPrice(0, 0)).toBe('Free');
    expect(formatPrice(null, null)).toBe('Price varies');
  });

  it('lyhentää suuret luvut ja kirjoittaa kuukauden sanana', () => {
    expect(formatContext(1_048_576)).toBe('1M tokens');
    expect(formatContext(200_000)).toBe('200K tokens');
    expect(formatDate('2027-03-23T12:00:00Z')).toBe('Mar 23, 2027');
  });
});
