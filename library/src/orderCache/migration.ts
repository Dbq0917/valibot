import { normalizeLegacyOrder } from './schema.ts';
import type {
  MigrationCheckpoint,
  MigrationResult,
  OrderCacheCursor,
  OrderCacheMigrationOptions,
  OrderRecord,
} from './types.ts';

/**
 * The default number of legacy records read per batch.
 *
 * A kill can only force the last uncommitted batch to be read again. With a
 * batch size of 1000, a single interrupted 120,000-record migration reads at
 * most 121,000 records, comfortably below the 10% scan budget.
 */
const DEFAULT_BATCH_SIZE = 1_000;

/**
 * The current checkpoint format version.
 */
const CHECKPOINT_VERSION = 1 as const;

/**
 * Reads the configured batch size and rejects invalid values.
 *
 * @param batchSize The configured batch size.
 *
 * @returns A valid batch size.
 */
function resolveBatchSize(batchSize: number | undefined): number {
  const resolved = batchSize ?? DEFAULT_BATCH_SIZE;
  if (!Number.isInteger(resolved) || resolved < 1) {
    throw new Error('The migration batch size must be a positive integer.');
  }
  return resolved;
}

/**
 * Creates a durable checkpoint record.
 *
 * @param checkpoint The current checkpoint values.
 *
 * @returns A checkpoint with the current format version.
 */
function createCheckpoint(
  checkpoint: Omit<MigrationCheckpoint, 'version'>
): MigrationCheckpoint {
  return {
    version: CHECKPOINT_VERSION,
    ...checkpoint,
  };
}

/**
 * Runs a resumable, idempotent order cache migration.
 */
export class OrderCacheMigration {
  /**
   * The migration options.
   */
  private readonly options: OrderCacheMigrationOptions;

  /**
   * Creates an order cache migration.
   *
   * @param options The migration options.
   */
  constructor(options: OrderCacheMigrationOptions) {
    this.options = options;
  }

  /**
   * Runs or resumes the migration.
   *
   * Each batch is written to the target before its checkpoint is saved. If the
   * process is killed between those two steps, the next run reads the last
   * batch again and upserts it by identifier. That makes the replay harmless
   * and keeps the target free of duplicate rows.
   *
   * @returns The result of this run.
   */
  async run(): Promise<MigrationResult> {
    const {
      source,
      target,
      checkpoint: checkpointStore,
      fallbackCreatedAt = 0,
      now = Date.now,
    } = this.options;
    const batchSize = resolveBatchSize(this.options.batchSize);
    const startedAt = now();
    const previous = await checkpointStore.load();

    if (previous && previous.completed) {
      return {
        resumed: true,
        complete: true,
        scanned: previous.scanned,
        migrated: previous.migrated,
        duplicates: previous.duplicates,
        skipped: previous.skipped,
        batches: 0,
        elapsedMs: now() - startedAt,
      };
    }

    let cursor: OrderCacheCursor | undefined = previous?.cursor;
    let scanned = previous?.scanned ?? 0;
    let duplicates = previous?.duplicates ?? 0;
    let skipped = previous?.skipped ?? 0;
    let batches = 0;

    // Identifiers already seen in this run are source-level duplicates. The
    // target upsert handles identifiers written by an earlier interrupted run.
    const seenIds = new Set<string>();

    for (;;) {
      const batch = await source.scan(cursor, batchSize);
      if (batch.records.length === 0 && !batch.done) {
        throw new Error(
          'The legacy order source returned an empty batch before completion.'
        );
      }

      batches += 1;
      const writeBatch: OrderRecord[] = [];

      for (let index = 0; index < batch.records.length; index += 1) {
        const order = normalizeLegacyOrder(batch.records[index], {
          fallbackId: `legacy-${scanned + index}`,
          fallbackCreatedAt,
        });

        if (!order) {
          skipped += 1;
          continue;
        }

        if (seenIds.has(order.id)) {
          duplicates += 1;
          continue;
        }

        seenIds.add(order.id);
        writeBatch.push(order);
      }

      if (writeBatch.length > 0) {
        await target.putMany(writeBatch);
      }

      scanned += batch.records.length;
      cursor = batch.cursor;
      const migrated = await target.count();
      await checkpointStore.save(
        createCheckpoint({
          cursor,
          scanned,
          migrated,
          duplicates,
          skipped,
          completed: batch.done,
          updatedAt: now(),
        })
      );

      if (batch.done) {
        return {
          resumed: previous !== undefined,
          complete: true,
          scanned,
          migrated,
          duplicates,
          skipped,
          batches,
          elapsedMs: now() - startedAt,
        };
      }
    }
  }
}

/**
 * Runs a resumable, idempotent order cache migration.
 *
 * @param options The migration options.
 *
 * @returns The result of this run.
 */
export function migrateOrderCache(
  options: OrderCacheMigrationOptions
): Promise<MigrationResult> {
  return new OrderCacheMigration(options).run();
}
