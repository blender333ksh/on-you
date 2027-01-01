import { describe, expect, it } from 'vitest';
import {
  buildCustomSplits,
  buildEqualSplits,
  convertToKrwInteger,
  isValidExchangeRate,
  MAX_EXCHANGE_RATE,
  MIN_EXCHANGE_RATE
} from '../../src/lib/settlement';
import { buildAuditSummaryLines } from '../../src/lib/auditDiff';
import type { AuditLog } from '../../src/types/models';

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

  it('allocates custom shares using exact BigInt weights and deterministic member-order ties', () => {
    const result = buildCustomSplits(
      2,
      1,
      ['m1', 'm2'],
      { m1: 2, m2: 0 },
      { m1: 0.3, m2: 0.1 }
    );
    expect(result.amountKrw).toBe(2);
    expect(result.splits.m1.owedKrw).toBe(2);
    expect(result.splits.m2.owedKrw).toBe(0);
  });

  it('preserves 4+ decimal precision in trip rate audit summary', () => {
    const log: AuditLog = {
      id: 'log-1',
      trip_id: 'trip-1',
      entity_type: 'trip',
      entity_id: 'trip-1',
      action: 'UPDATE',
      actor_id: null,
      before_data: { default_rates: { KRW: 1, TWD: 0.0001, USD: 1400 } },
      after_data: { default_rates: { KRW: 1, TWD: 0.0002, USD: 1400 } },
      created_at: new Date().toISOString()
    };
    const lines = buildAuditSummaryLines(log, []);
    expect(lines[0]).toContain('0.0001원 → 0.0002원');
  });
});
