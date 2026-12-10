import { describe, expect, test } from 'vitest';
import {
  applyTemplateQuantity,
  type QuantityRow,
  validateQuantity,
  validateQuantityBatch,
} from './quantity.ts';

const TIERS = [
  { id: 'small', min: 1, max: 10 },
  { id: 'large', min: 1, max: 500 },
] as const;

describe('validateQuantity', () => {
  test('uses the tier bounds for range messages', () => {
    expect(validateQuantity(TIERS[0], 999)).toStrictEqual({
      valid: false,
      message: 'Value 999 is too large. Enter a number from 1 to 10.',
    });
    expect(validateQuantity(TIERS[1], 250)).toStrictEqual({
      valid: true,
      value: 250,
    });
  });

  test('returns the identical message for repeated identical input', () => {
    const first = validateQuantity(TIERS[0], 0);
    const second = validateQuantity(TIERS[0], 0);
    expect(first).toStrictEqual(second);
  });

  test('rejects an unknown tier', () => {
    expect(() => validateQuantityBatch(TIERS, 'missing', [])).toThrow(
      'Unknown quantity tier: missing'
    );
  });
});

describe('applyTemplateQuantity', () => {
  test('clamps a template value from another tier into the current range', () => {
    const applied = applyTemplateQuantity(TIERS[0], 250);
    expect(applied).toBe(10);
    expect(validateQuantity(TIERS[0], applied).valid).toBe(true);
  });

  test('never pre-fills a value that fails the current tier', () => {
    for (const templateValue of [-5, 0, 1, 8, 10, 11, 250, 999]) {
      const applied = applyTemplateQuantity(TIERS[0], templateValue);
      expect(validateQuantity(TIERS[0], applied).valid).toBe(true);
    }
  });
});

describe('validateQuantityBatch', () => {
  test('validates every row and keeps one stable error per invalid row', () => {
    const rows: readonly QuantityRow[] = [
      { quantity: ' ' },
      { quantity: '' },
      { quantity: 0 },
      { quantity: 999 },
      { quantity: 5 },
    ];
    const result = validateQuantityBatch(TIERS, 'small', rows);
    expect(result.valid).toBe(false);
    expect(result.rows).toHaveLength(5);
    expect(result.rows.map((row) => row.field.valid)).toStrictEqual([
      false,
      false,
      false,
      false,
      true,
    ]);
    expect(result.rows[0].field.message).toBe(result.rows[1].field.message);
    expect(result.rows[3].field.message).toBe(
      'Value 999 is too large. Enter a number from 1 to 10.'
    );
  });

  test('marks a fully valid batch as valid', () => {
    const rows: readonly QuantityRow[] = [
      { quantity: 1 },
      { quantity: 5 },
      { quantity: 10 },
    ];
    const result = validateQuantityBatch(TIERS, 'small', rows);
    expect(result.valid).toBe(true);
    expect(result.rows.every((row) => row.field.valid)).toBe(true);
  });

  test('validates 2000 rows within the 300 ms performance budget', () => {
    const rows: readonly QuantityRow[] = Array.from(
      { length: 2000 },
      (_, index) => ({ quantity: index % 11 === 0 ? 999 : (index % 10) + 1 })
    );
    const start = performance.now();
    const result = validateQuantityBatch(TIERS, 'small', rows);
    const elapsed = performance.now() - start;
    expect(result.rows).toHaveLength(2000);
    expect(elapsed).toBeLessThan(300);
  });
});
