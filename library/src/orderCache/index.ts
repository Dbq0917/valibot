/**
 * Resumable local order cache migration.
 *
 * The legacy source stays read-only until the migration completes. The target
 * stores a normalized copy keyed by order id, so replaying an uncommitted batch
 * after a process kill updates existing rows instead of appending duplicates.
 * List and detail reads merge both stores and normalize legacy records on the
 * fly, which keeps every order openable while migration is in progress.
 */
export * from './inMemory.ts';
export * from './migration.ts';
export * from './reader.ts';
export * from './schema.ts';
export * from './types.ts';
