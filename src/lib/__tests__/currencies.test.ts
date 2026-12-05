import { describe, expect, it } from 'vitest';
import { DEFAULT_CURRENCY, formatMoney } from '@/lib/currencies';

describe('currencies (JPY default)', () => {
  it('defaults to JPY and formats with 0 decimals', () => {
    expect(DEFAULT_CURRENCY).toBe('JPY');
    expect(formatMoney(1500.6)).toBe('¥1,501');
    expect(formatMoney(-2500)).toBe('-¥2,500');
  });
});
