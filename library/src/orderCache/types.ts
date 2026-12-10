/**
 * A normalized order record in the new cache structure.
 *
 * Every record has a stable identifier and a finite `createdAt` timestamp in
 * milliseconds. Storing the timestamp as a number keeps comparisons cheap and
 * avoids passing strings or `Date` objects through the list/detail read path.
 */
export interface OrderRecord {
  /**
   * The stable order identifier.
   */
  readonly id: string;
  /**
   * The creation time in milliseconds since the Unix epoch.
   */
  readonly createdAt: number;
  /**
   * Any additional order fields retained from the legacy record.
   */
  readonly [key: string]: unknown;
}

/**
 * An opaque position in a legacy order source.
 */
export interface OrderCacheCursor {
  /**
   * The number of legacy records already consumed.
   */
  readonly offset: number;
}

/**
 * A page of legacy order records.
 */
export interface LegacyOrderBatch {
  /**
   * The records in this page.
   */
  readonly records: readonly unknown[];
  /**
   * The position to continue from after this page.
   */
  readonly cursor: OrderCacheCursor;
  /**
   * Whether this page is the last one.
   */
  readonly done: boolean;
}

/**
 * A resumable source of legacy order records.
 */
export interface LegacyOrderSource {
  /**
   * Reads a page of legacy records after the given cursor.
   *
   * @param cursor The cursor returned by the previous scan, if any.
   * @param limit The maximum number of records to return.
   *
   * @returns A page of legacy records.
   */
  scan(
    cursor: OrderCacheCursor | undefined,
    limit: number
  ): Promise<LegacyOrderBatch>;
}

/**
 * A source that can be read by identifier while migration is in progress.
 */
export interface LegacyOrderReader {
  /**
   * Reads one legacy record by its order identifier.
   *
   * @param id The order identifier.
   *
   * @returns The legacy record, or `undefined` if it does not exist.
   */
  get(id: string): Promise<unknown | undefined>;
  /**
   * Lists all legacy records.
   *
   * @returns All legacy records.
   */
  list(): Promise<readonly unknown[]>;
}

/**
 * A reader for the new order cache.
 */
export interface OrderCacheReader {
  /**
   * Reads one normalized record by its order identifier.
   *
   * @param id The order identifier.
   *
   * @returns The normalized record, or `undefined` if it does not exist.
   */
  get(id: string): Promise<unknown | undefined>;
  /**
   * Lists all normalized records.
   *
   * @returns All normalized records.
   */
  list(): Promise<readonly unknown[]>;
}

/**
 * A target for normalized order records.
 */
export interface OrderCacheTarget extends OrderCacheReader {
  /**
   * Inserts or replaces a batch of normalized records.
   *
   * Implementations must treat `id` as the unique key. Replaying a batch after
   * an interrupted checkpoint must therefore update the existing rows instead
   * of appending duplicates.
   *
   * @param orders The normalized records to store.
   */
  putMany(orders: readonly OrderRecord[]): Promise<void>;
  /**
   * Counts the records currently stored in the target.
   *
   * @returns The number of stored records.
   */
  count(): Promise<number>;
}

/**
 * A durable migration checkpoint.
 */
export interface MigrationCheckpoint {
  /**
   * The checkpoint format version.
   */
  readonly version: 1;
  /**
   * The last fully committed source position.
   */
  readonly cursor: OrderCacheCursor | undefined;
  /**
   * The total number of legacy records consumed across all runs.
   */
  readonly scanned: number;
  /**
   * The number of records stored in the target at the last checkpoint.
   */
  readonly migrated: number;
  /**
   * The number of duplicate source identifiers skipped.
   */
  readonly duplicates: number;
  /**
   * The number of malformed records skipped.
   */
  readonly skipped: number;
  /**
   * Whether the migration has reached the end of the source.
   */
  readonly completed: boolean;
  /**
   * The time this checkpoint was written in milliseconds since the Unix epoch.
   */
  readonly updatedAt: number;
}

/**
 * A durable store for migration checkpoints.
 */
export interface MigrationCheckpointStore {
  /**
   * Loads the latest checkpoint.
   *
   * @returns The latest checkpoint, or `undefined` if migration never started.
   */
  load(): Promise<MigrationCheckpoint | undefined>;
  /**
   * Writes a checkpoint.
   *
   * Implementations must make the write atomic so a process kill can only
   * leave the previous checkpoint or the complete new checkpoint behind.
   *
   * @param checkpoint The checkpoint to persist.
   */
  save(checkpoint: MigrationCheckpoint): Promise<void>;
  /**
   * Removes the checkpoint.
   */
  clear(): Promise<void>;
}

/**
 * Options for a resumable order cache migration.
 */
export interface OrderCacheMigrationOptions {
  /**
   * The legacy records to read.
   */
  readonly source: LegacyOrderSource;
  /**
   * The new cache to write.
   */
  readonly target: OrderCacheTarget;
  /**
   * The durable checkpoint store.
   */
  readonly checkpoint: MigrationCheckpointStore;
  /**
   * The maximum number of legacy records to read per batch.
   */
  readonly batchSize?: number;
  /**
   * The timestamp used when a legacy record has no usable creation time.
   */
  readonly fallbackCreatedAt?: number;
  /**
   * The clock used for checkpoints and elapsed time.
   */
  readonly now?: () => number;
}

/**
 * The result of one migration run.
 */
export interface MigrationResult {
  /**
   * Whether this run continued from an existing checkpoint.
   */
  readonly resumed: boolean;
  /**
   * Whether the source has been fully consumed.
   */
  readonly complete: boolean;
  /**
   * The total number of legacy records consumed across all runs.
   */
  readonly scanned: number;
  /**
   * The number of records in the target after this run.
   */
  readonly migrated: number;
  /**
   * The number of duplicate source identifiers skipped across all runs.
   */
  readonly duplicates: number;
  /**
   * The number of malformed records skipped across all runs.
   */
  readonly skipped: number;
  /**
   * The number of source batches read by this run.
   */
  readonly batches: number;
  /**
   * The duration of this run in milliseconds.
   */
  readonly elapsedMs: number;
}
