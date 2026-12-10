import { describe, expect, test } from 'vitest';
import { validateNumberField } from './numberField.ts';
import { clampToBounds, safeNumberDefault } from './safeDefault.ts';

describe('clampToBounds', () => {
  test('keeps an in-range value unchanged', () => {
    expect(clampToBounds({ min: 1, max: 10 }, 5)).toBe(5);
  });

  test('raises a value below the minimum to the minimum', () => {
    expect(clampToBounds({ min: 1, max: 10 }, -4)).toBe(1);
  });

  test('lowers a value above the maximum to the maximum', () => {
    expect(clampToBounds({ min: 1, max: 10 }, 999)).toBe(10);
  });

  test('keeps boundary values valid', () => {
    expect(clampToBounds({ min: 1, max: 10 }, 1)).toBe(1);
    expect(clampToBounds({ min: 1, max: 10 }, 10)).toBe(10);
  });
});

describe('safeNumberDefault', () => {
  test('falls back to the minimum when no template value exists', () => {
    expect(safeNumberDefault({ min: 1, max: 10 })).toBe(1);
  });

  test('always produces a value that passes the current bounds', () => {
    const bounds = { min: 1, max: 10 };
    for (const templateValue of [-100, -1, 0, 1, 7, 10, 11, 999]) {
      const defaultValue = safeNumberDefault(bounds, templateValue);
      expect(validateNumberField(bounds, defaultValue).valid).toBe(true);
    }
  });

  test('repairs a template default that was valid for a higher tier', () => {
    const previousTier = { min: 1, max: 500 };
    const currentTier = { min: 1, max: 10 };
    const carriedDefault = safeNumberDefault(previousTier, 250);
    const appliedDefault = safeNumberDefault(currentTier, carriedDefault);
    expect(appliedDefault).toBe(10);
    expect(validateNumberField(currentTier, appliedDefault).valid).toBe(true);
  });
});
