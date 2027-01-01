import { describe, expect, it } from 'vitest';
import {
  buildEqualSplits,
  convertToKrwInteger,
  isValidExchangeRate,
  MAX_EXCHANGE_RATE,
  MIN_EXCHANGE_RATE
} from '../../src/lib/settlement';

describe('settlement conversion and validation', () => {
  it('rounds only once using exact decimal scaling (1 * 44.4999999 => 44)', () => {
    expect(convertToKrwInteger(1, 44.4999999)).toBe(44);
    expect(convertToKrwInteger(1, 44.5)).toBe(45);
    expect(convertToKrwInteger(100, 0.14)).toBe(14);
  });

  it('rejects overflow beyond MAX_SAFE_INTEGER', () => {
    expect(() => convertToKrwInteger(1e15, 100)).toThrow(RangeError);
    expect(() =>
      buildEqualSplits(1e15, 100, ['m1', 'm2'], ['m1'], ['m1', 'm2'])
    ).toThrow(RangeError);
  });

  it('validates exchange rate bounds', () => {
    expect(isValidExchangeRate(44.5)).toBe(true);
    expect(isValidExchangeRate(MIN_EXCHANGE_RATE)).toBe(true);
    expect(isValidExchangeRate(MAX_EXCHANGE_RATE)).toBe(true);
    expect(isValidExchangeRate(0)).toBe(false);
    expect(isValidExchangeRate(-10)).toBe(false);
    expect(isValidExchangeRate(Number.NaN)).toBe(false);
    expect(isValidExchangeRate(MAX_EXCHANGE_RATE + 1)).toBe(false);
  });
});
