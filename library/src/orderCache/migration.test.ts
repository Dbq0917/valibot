import { describe, expect, test } from 'vitest';
import { safeParse } from '../index.ts';
import {
  MemoryLegacyOrderSource,
  MemoryMigrationCheckpointStore,
  MemoryOrderCacheTarget,
} from './inMemory.ts';
import { migrateOrderCache } from './migration.ts';
import { listOrders, readOrder } from './reader.ts';
import { orderSchema } from './schema.ts';
import type { MigrationCheckpoint } from './types.ts';

/**
 * A checkpoint store that simulates the process being killed while a batch is
 * already written but its checkpoint has not been committed yet.
 */
class FailingCheckpointStore extends MemoryMigrationCheckpointStore {
  /**
   * The number of save attempts.
   */
  saves = 0;

  /**
   * The number of successful saves before failures begin.
   */
  failAfter = 60;

  /**
   * Saves a checkpoint or simulates a process kill.
   *
   * @param checkpoint The checkpoint to save.
   *
   * @returns A promise that resolves when the checkpoint is saved.
   */
  override save(checkpoint: MigrationCheckpoint): Promise<void> {
    this.saves += 1;
    if (this.saves > this.failAfter) {
      return Promise.reject(new Error('process killed'));
    }
    return super.save(checkpoint);
  }
}

/**
 * Creates legacy order records for a scale test.
 *
 * The fixture deliberately mixes snake_case dates, orderId aliases, and
 * records with no date at all so the read path is exercised end to end.
 *
 * @param count The number of unique orders.
 *
 * @returns The records and their identifiers.
 */
function createFixture(count: number): {
  readonly records: readonly Record<string, unknown>[];
  readonly ids: readonly string[];
} {
  const records: Record<string, unknown>[] = [];
  const ids: string[] = [];

  for (let index = 0; index < count; index += 1) {
    const timestamp = 1_700_000_000_000 + index;
    const id = `order-${timestamp}-${index}`;
    ids.push(id);

    if (index % 3 === 0) {
      records.push({
        id,
        created_at: new Date(timestamp).toISOString(),
        amount: index,
      });
    } else if (index % 3 === 1) {
      records.push({
        orderId: id,
        created_at: timestamp,
        amount: index,
      });
    } else {
      records.push({ id, amount: index });
    }
  }

  return { records, ids };
}

/**
 * Counts records that would show a validation error to the UI.
 *
 * @param orders The normalized orders.
 *
 * @returns The number of invalid records.
 */
function countInvalid(orders: readonly unknown[]): number {
  let invalid = 0;
  for (const order of orders) {
    if (!safeParse(orderSchema, order).success) {
      invalid += 1;
    }
  }
  return invalid;
}

describe('migrateOrderCache', () => {
  test('migrates 120,000 records in under 90 seconds without duplicates', async () => {
    const fixture = createFixture(120_000);
    const source = new MemoryLegacyOrderSource(fixture.records);
    const target = new MemoryOrderCacheTarget();
    const checkpoint = new MemoryMigrationCheckpointStore();

    const result = await migrateOrderCache({ source, target, checkpoint });

    expect(result.complete).toBe(true);
    expect(result.resumed).toBe(false);
    expect(result.scanned).toBe(120_000);
    expect(result.migrated).toBe(120_000);
    expect(result.duplicates).toBe(0);
    expect(result.elapsedMs).toBeLessThan(90_000);
    expect(source.scanned).toBe(120_000);
    expect(target.size).toBe(120_000);
    expect(await target.count()).toBe(120_000);
  }, 30_000);

  test('resumes after a kill, keeps the list readable, and stays within the scan budget', async () => {
    const fixture = createFixture(120_000);
    const source = new MemoryLegacyOrderSource(fixture.records);
    const target = new MemoryOrderCacheTarget();
    const checkpoint = new FailingCheckpointStore();
    const startedAt = performance.now();

    await expect(
      migrateOrderCache({ source, target, checkpoint })
    ).rejects.toThrow('process killed');

    expect(checkpoint.current()?.completed).toBe(false);

    const visibleDuringMigration = await listOrders(target, source);
    expect(visibleDuringMigration).toHaveLength(120_000);
    expect(new Set(visibleDuringMigration.map((order) => order.id)).size).toBe(
      120_000
    );
    expect(countInvalid(visibleDuringMigration)).toBe(0);
    expect(
      visibleDuringMigration.filter(
        (order) => typeof order.createdAt !== 'number'
      )
    ).toHaveLength(0);

    const openDurations: number[] = [];
    let missingDuringMigration = 0;
    for (let index = 0; index < 1000; index += 1) {
      const id = fixture.ids[(index * 97) % fixture.ids.length];
      const openStartedAt = performance.now();
      const order = await readOrder(target, source, id);
      openDurations.push(performance.now() - openStartedAt);
      if (!order) {
        missingDuringMigration += 1;
      }
    }
    openDurations.sort((left, right) => left - right);
    const openP95 = openDurations[Math.floor(openDurations.length * 0.95)];
    expect(missingDuringMigration).toBe(0);
    expect(openP95).toBeLessThan(50);
    expect(openDurations[openDurations.length - 1]).toBeLessThan(50);

    checkpoint.failAfter = Number.POSITIVE_INFINITY;
    const result = await migrateOrderCache({ source, target, checkpoint });
    const elapsedMs = performance.now() - startedAt;

    expect(result.complete).toBe(true);
    expect(result.resumed).toBe(true);
    expect(result.scanned).toBe(120_000);
    expect(result.migrated).toBe(120_000);
    expect(target.size).toBe(120_000);
    expect(source.scanned).toBeLessThanOrEqual(132_000);
    expect(elapsedMs).toBeLessThan(90_000);
    expect(countInvalid(await target.list())).toBe(0);
    expect(checkpoint.current()?.completed).toBe(true);
  }, 30_000);

  test('does not rescan a completed migration on restart', async () => {
    const fixture = createFixture(1000);
    const source = new MemoryLegacyOrderSource(fixture.records);
    const target = new MemoryOrderCacheTarget();
    const checkpoint = new MemoryMigrationCheckpointStore();

    await migrateOrderCache({ source, target, checkpoint });
    const scannedAfterFirstRun = source.scanned;

    const result = await migrateOrderCache({ source, target, checkpoint });

    expect(result.complete).toBe(true);
    expect(result.resumed).toBe(true);
    expect(result.batches).toBe(0);
    expect(result.scanned).toBe(1000);
    expect(source.scanned).toBe(scannedAfterFirstRun);
    expect(target.size).toBe(1000);
  });

  test('deduplicates repeated source identifiers instead of appending rows', async () => {
    const fixture = createFixture(5000);
    const source = new MemoryLegacyOrderSource([
      ...fixture.records,
      ...fixture.records,
    ]);
    const target = new MemoryOrderCacheTarget();
    const checkpoint = new MemoryMigrationCheckpointStore();

    const result = await migrateOrderCache({ source, target, checkpoint });

    expect(result.complete).toBe(true);
    expect(result.scanned).toBe(10_000);
    expect(result.duplicates).toBe(5000);
    expect(result.migrated).toBe(5000);
    expect(target.size).toBe(5000);
    expect((await target.list()).length).toBe(5000);
  });

  test('keeps opening a migrated order under 50 milliseconds', async () => {
    const fixture = createFixture(120_000);
    const source = new MemoryLegacyOrderSource(fixture.records);
    const target = new MemoryOrderCacheTarget();
    const checkpoint = new MemoryMigrationCheckpointStore();
    await migrateOrderCache({ source, target, checkpoint });

    const durations: number[] = [];
    for (let index = 0; index < 1000; index += 1) {
      const id = fixture.ids[(index * 97) % fixture.ids.length];
      const startedAt = performance.now();
      const order = await readOrder(target, source, id);
      durations.push(performance.now() - startedAt);
      expect(order?.createdAt).toBeTypeOf('number');
    }

    durations.sort((left, right) => left - right);
    const p95 = durations[Math.floor(durations.length * 0.95)];
    expect(p95).toBeLessThan(50);
    expect(durations[durations.length - 1]).toBeLessThan(50);
  }, 30_000);
});
