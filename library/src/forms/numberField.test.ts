import { describe, expect, test } from 'vitest';
import {
  createNumberFieldSchema,
  validateNumberField,
  validateWithNumberSchema,
} from './numberField.ts';

const BOUNDS = { min: 1, max: 100 };

describe('validateNumberField', () => {
  test('accepts an in-range integer', () => {
    expect(validateNumberField(BOUNDS, 5)).toStrictEqual({
      valid: true,
      value: 5,
    });
  });

  test('treats a whitespace-only input as a type error with one fixed message', () => {
    const result = validateNumberField(BOUNDS, ' ');
    expect(result.valid).toBe(false);
    expect(result.message).toBe('Enter a whole number between 1 and 100.');
  });

  test('treats an empty string with the same message as whitespace input', () => {
    expect(validateNumberField(BOUNDS, '').message).toBe(
      validateNumberField(BOUNDS, ' ').message
    );
    expect(validateNumberField(BOUNDS, undefined).message).toBe(
      validateNumberField(BOUNDS, ' ').message
    );
  });

  test('reports a below-range value with the bound and the received value', () => {
    const result = validateNumberField(BOUNDS, 0);
    expect(result).toStrictEqual({
      valid: false,
      message: 'Value 0 is too small. Enter a number from 1 to 100.',
    });
  });

  test('reports an above-range value with the bound and the received value', () => {
    const result = validateNumberField(BOUNDS, 999);
    expect(result).toStrictEqual({
      valid: false,
      message: 'Value 999 is too large. Enter a number from 1 to 100.',
    });
  });

  test('keeps the message stable when several rules fail at once', () => {
    const first = validateNumberField(BOUNDS, NaN);
    const second = validateNumberField(BOUNDS, NaN);
    expect(first.valid).toBe(false);
    expect(first.message).toBe(second.message);
  });

  test('always prefers the type error over a range error', () => {
    const result = validateNumberField(BOUNDS, 'not-a-number');
    expect(result.message).toBe('Enter a whole number between 1 and 100.');
  });

  test('reports non-integers with a whole-number hint', () => {
    const result = validateNumberField(BOUNDS, 2.5);
    expect(result).toStrictEqual({
      valid: false,
      message: 'Enter a whole number between 1 and 100.',
    });
  });

  test('reuses a single schema without changing messages', () => {
    const schema = createNumberFieldSchema(BOUNDS);
    const direct = validateNumberField(BOUNDS, 999);
    const reused = validateWithNumberSchema(schema, BOUNDS, 999);
    expect(reused).toStrictEqual(direct);
  });

  test('walks the reported scenario end to end', () => {
    expect(validateNumberField(BOUNDS, ' ').valid).toBe(false);
    expect(validateNumberField(BOUNDS, '').valid).toBe(false);
    expect(validateNumberField(BOUNDS, 0).valid).toBe(false);
    expect(validateNumberField(BOUNDS, 999).valid).toBe(false);
    expect(validateNumberField(BOUNDS, 5).valid).toBe(true);
  });
});
