import { describe, expect, test } from 'vitest';
import { safeParse } from '../index.ts';
import { MemoryLegacyOrderSource, MemoryOrderCacheTarget } from './inMemory.ts';
import { listOrders, readOrder } from './reader.ts';
import { normalizeLegacyOrder, orderSchema } from './schema.ts';

describe('readOrder', () => {
  test('reads an already migrated record from the target', async () => {
    const legacy = new MemoryLegacyOrderSource([{ id: 'order-1', amount: 1 }]);
    const target = new MemoryOrderCacheTarget();
    await target.putMany([
      { id: 'order-1', createdAt: 1_700_000_000_000, amount: 1 },
    ]);

    const order = await readOrder(target, legacy, 'order-1');

    expect(order).toMatchObject({
      id: 'order-1',
      createdAt: 1_700_000_000_000,
    });
  });

  test('falls back to the legacy source during migration', async () => {
    const legacy = new MemoryLegacyOrderSource([
      { order_id: 'order-2', created_at: '2026-02-03T00:00:00.000Z' },
    ]);
    const target = new MemoryOrderCacheTarget();

    const order = await readOrder(target, legacy, 'order-2');

    expect(order?.createdAt).toBe(Date.parse('2026-02-03T00:00:00.000Z'));
    expect(order && safeParse(orderSchema, order).success).toBe(true);
  });

  test('does not expose a raw record with an undefined createdAt', async () => {
    const legacy = new MemoryLegacyOrderSource([{ id: 'order-3', amount: 3 }]);
    const target = new MemoryOrderCacheTarget();

    const order = await readOrder(target, legacy, 'order-3');

    expect(order).toBeDefined();
    expect(order?.createdAt).toBeTypeOf('number');
    expect(order && safeParse(orderSchema, order).success).toBe(true);
  });
});

describe('listOrders', () => {
  test('merges both stores without duplicates and prefers the migrated row', async () => {
    const legacy = new MemoryLegacyOrderSource([
      { id: 'order-1', amount: 1 },
      { id: 'order-2', amount: 2 },
      { id: 'order-3', amount: 3 },
    ]);
    const target = new MemoryOrderCacheTarget();
    await target.putMany([
      { id: 'order-2', createdAt: 1_700_000_000_000, amount: 20 },
    ]);

    const orders = await listOrders(target, legacy);

    expect(orders).toHaveLength(3);
    expect(new Set(orders.map((order) => order.id)).size).toBe(3);
    expect(orders.find((order) => order.id === 'order-2')?.amount).toBe(20);
    expect(orders.every((order) => safeParse(orderSchema, order).success)).toBe(
      true
    );
  });

  test('keeps the full list visible when only part of the cache is migrated', async () => {
    const records = Array.from({ length: 100 }, (_, index) => ({
      id: `order-${index}`,
      amount: index,
    }));
    const legacy = new MemoryLegacyOrderSource(records);
    const target = new MemoryOrderCacheTarget();
    await target.putMany(
      records
        .slice(0, 40)
        .map((record) => normalizeLegacyOrder(record, { fallbackCreatedAt: 0 }))
        .filter((order) => order !== undefined)
    );

    const orders = await listOrders(target, legacy);

    expect(orders).toHaveLength(100);
    expect(orders.every((order) => order.createdAt !== undefined)).toBe(true);
  });
});
