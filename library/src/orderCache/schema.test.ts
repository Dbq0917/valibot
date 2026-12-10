import { describe, expect, test } from 'vitest';
import { safeParse } from '../index.ts';
import { normalizeLegacyOrder, orderSchema, parseOrder } from './schema.ts';

describe('normalizeLegacyOrder', () => {
  test('derives createdAt from a legacy snake_case field', () => {
    const order = normalizeLegacyOrder({
      id: 'order-1',
      created_at: '2026-01-02T03:04:05.000Z',
      amount: 1200,
    });

    expect(order).toMatchObject({
      id: 'order-1',
      createdAt: Date.parse('2026-01-02T03:04:05.000Z'),
      amount: 1200,
    });
    expect(order && safeParse(orderSchema, order).success).toBe(true);
  });

  test('never leaves createdAt undefined when the legacy record has no date', () => {
    const order = normalizeLegacyOrder({ id: 'order-2', amount: 99 });

    expect(order).toBeDefined();
    expect(order?.createdAt).toBeTypeOf('number');
    expect(Number.isFinite(order?.createdAt)).toBe(true);
    expect(order && safeParse(orderSchema, order).success).toBe(true);
  });

  test('derives a timestamp from a 13-digit identifier prefix', () => {
    const order = normalizeLegacyOrder({
      id: 'order-1700000000000-7',
    });

    expect(order?.createdAt).toBe(1_700_000_000_000);
  });

  test('accepts an orderId alias and a Date value', () => {
    const timestamp = 1_700_000_123_456;
    const order = normalizeLegacyOrder({
      orderId: 42,
      createdTime: new Date(timestamp),
    });

    expect(order).toMatchObject({
      id: '42',
      createdAt: timestamp,
    });
  });

  test('skips blank aliases and uses the next usable field', () => {
    const order = normalizeLegacyOrder({
      id: ' ',
      orderId: 'order-6',
      createdAt: '',
      created_at: '2026-03-04T05:06:07.000Z',
    });

    expect(order).toMatchObject({
      id: 'order-6',
      createdAt: Date.parse('2026-03-04T05:06:07.000Z'),
    });
  });

  test('uses a stable fallback when the legacy record has no identifier', () => {
    const order = normalizeLegacyOrder(
      { amount: 10 },
      { fallbackId: 'legacy-11', fallbackCreatedAt: 123 }
    );

    expect(order).toMatchObject({
      id: 'legacy-11',
      createdAt: 123,
    });
  });

  test('treats epoch seconds as seconds', () => {
    const order = normalizeLegacyOrder({
      id: 'order-3',
      created_at: 1_700_000_000,
    });

    expect(order?.createdAt).toBe(1_700_000_000_000);
  });
});

describe('parseOrder', () => {
  test('normalizes a partially migrated record instead of reporting an issue', () => {
    const order = parseOrder({
      id: 'order-4',
      createdAt: undefined,
      amount: 5,
    });

    expect(order?.createdAt).toBe(0);
    expect(order && safeParse(orderSchema, order).success).toBe(true);
  });

  test('keeps a valid normalized record unchanged', () => {
    const value = { id: 'order-5', createdAt: 1_700_000_000_000 };

    expect(parseOrder(value)).toStrictEqual(value);
  });
});
