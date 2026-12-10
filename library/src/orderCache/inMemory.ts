import { normalizeLegacyOrder } from './schema.ts';
import type {
  LegacyOrderBatch,
  LegacyOrderReader,
  LegacyOrderSource,
  MigrationCheckpoint,
  MigrationCheckpointStore,
  OrderCacheCursor,
  OrderCacheTarget,
  OrderRecord,
} from './types.ts';

/**
 * An in-memory legacy order source.
 *
 * This adapter is intended for tests and local examples. It keeps an index by
 * identifier so the compatibility read path has the same O(1) lookup shape as
 * an indexed mobile database.
 */
export class MemoryLegacyOrderSource
  implements LegacyOrderSource, LegacyOrderReader
{
  /**
   * The legacy records.
   */
  private readonly records: readonly unknown[];

  /**
   * The identifier index used by the read path.
   */
  private readonly index = new Map<string, unknown>();

  /**
   * The number of records returned by `scan` across all runs.
   */
  scanned = 0;

  /**
   * Creates an in-memory legacy source.
   *
   * @param records The legacy records.
   */
  constructor(records: readonly unknown[]) {
    this.records = records;
    for (const record of records) {
      const order = normalizeLegacyOrder(record);
      if (order) {
        this.index.set(order.id, record);
      }
    }
  }

  /**
   * Reads a page of legacy records.
   *
   * @param cursor The cursor returned by the previous scan, if any.
   * @param limit The maximum number of records to return.
   *
   * @returns A page of legacy records.
   */
  scan(
    cursor: OrderCacheCursor | undefined,
    limit: number
  ): Promise<LegacyOrderBatch> {
    const offset = cursor?.offset ?? 0;
    const end = Math.min(offset + limit, this.records.length);
    const records = this.records.slice(offset, end);
    this.scanned += records.length;
    return Promise.resolve({
      records,
      cursor: { offset: end },
      done: end >= this.records.length,
    });
  }

  /**
   * Reads one legacy record by identifier.
   *
   * @param id The order identifier.
   *
   * @returns The legacy record, or `undefined`.
   */
  get(id: string): Promise<unknown | undefined> {
    return Promise.resolve(this.index.get(id));
  }

  /**
   * Lists all legacy records.
   *
   * @returns All legacy records.
   */
  list(): Promise<readonly unknown[]> {
    return Promise.resolve(this.records);
  }
}

/**
 * An in-memory normalized order cache target.
 *
 * The map key enforces the unique identifier contract: replaying a batch after
 * an interrupted checkpoint updates rows instead of appending duplicates.
 */
export class MemoryOrderCacheTarget implements OrderCacheTarget {
  /**
   * The stored orders.
   */
  private readonly store = new Map<string, OrderRecord>();

  /**
   * The number of stored orders.
   *
   * @returns The number of stored orders.
   */
  get size(): number {
    return this.store.size;
  }

  /**
   * Reads one order by identifier.
   *
   * @param id The order identifier.
   *
   * @returns The stored order, or `undefined`.
   */
  get(id: string): Promise<unknown | undefined> {
    return Promise.resolve(this.store.get(id));
  }

  /**
   * Lists all stored orders.
   *
   * @returns All stored orders.
   */
  list(): Promise<readonly unknown[]> {
    return Promise.resolve([...this.store.values()]);
  }

  /**
   * Inserts or replaces a batch of orders.
   *
   * @param orders The orders to store.
   *
   * @returns A promise that resolves when the batch is stored.
   */
  putMany(orders: readonly OrderRecord[]): Promise<void> {
    for (const order of orders) {
      this.store.set(order.id, order);
    }
    return Promise.resolve();
  }

  /**
   * Counts the stored orders.
   *
   * @returns The number of stored orders.
   */
  count(): Promise<number> {
    return Promise.resolve(this.store.size);
  }
}

/**
 * An in-memory migration checkpoint store.
 */
export class MemoryMigrationCheckpointStore
  implements MigrationCheckpointStore
{
  /**
   * The current checkpoint.
   */
  private checkpoint: MigrationCheckpoint | undefined;

  /**
   * Reads the current checkpoint.
   *
   * @returns The current checkpoint, or `undefined`.
   */
  load(): Promise<MigrationCheckpoint | undefined> {
    return Promise.resolve(this.checkpoint);
  }

  /**
   * Writes the current checkpoint.
   *
   * @param checkpoint The checkpoint to store.
   *
   * @returns A promise that resolves when the checkpoint is stored.
   */
  save(checkpoint: MigrationCheckpoint): Promise<void> {
    this.checkpoint = checkpoint;
    return Promise.resolve();
  }

  /**
   * Clears the current checkpoint.
   *
   * @returns A promise that resolves when the checkpoint is cleared.
   */
  clear(): Promise<void> {
    this.checkpoint = undefined;
    return Promise.resolve();
  }

  /**
   * Returns the current checkpoint without an asynchronous read.
   *
   * @returns The current checkpoint, or `undefined`.
   */
  current(): MigrationCheckpoint | undefined {
    return this.checkpoint;
  }
}
