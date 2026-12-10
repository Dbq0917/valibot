import {
  finite,
  integer,
  looseObject,
  minLength,
  number,
  pipe,
  safeParse,
  string,
} from '../index.ts';
import type { BaseIssue, BaseSchema } from '../types/index.ts';
import type { OrderRecord } from './types.ts';

/**
 * The normalized order cache schema type.
 */
type OrderCacheSchema = BaseSchema<unknown, OrderRecord, BaseIssue<unknown>>;

/**
 * The normalized order cache schema.
 *
 * `createdAt` is required and is always a finite integer number of
 * milliseconds. Legacy records are normalized before they reach this schema,
 * so the list and detail paths never parse a raw legacy record directly.
 */
export const orderSchema: OrderCacheSchema = looseObject({
  id: pipe(string(), minLength(1)),
  createdAt: pipe(number(), finite(), integer()),
});

/**
 * Options for normalizing a legacy record.
 */
export interface NormalizeOrderOptions {
  /**
   * A stable identifier used when the record has no identifier field.
   */
  readonly fallbackId?: string;
  /**
   * The timestamp used when no creation time can be derived.
   */
  readonly fallbackCreatedAt?: number;
}

/**
 * Legacy fields that may carry the order identifier.
 */
const ID_KEYS = [
  'id',
  'orderId',
  'order_id',
  '_id',
  'orderNo',
  'order_no',
] as const;

/**
 * Legacy fields that may carry the creation time.
 */
const CREATED_AT_KEYS = [
  'createdAt',
  'created_at',
  'createdTime',
  'created_time',
  'createTime',
  'create_time',
  'timestamp',
  'time',
] as const;

/**
 * Legacy fields that may carry the update time.
 */
const UPDATED_AT_KEYS = [
  'updatedAt',
  'updated_at',
  'updatedTime',
  'updated_time',
  'updateTime',
  'update_time',
] as const;

/**
 * Converts an arbitrary identifier value into a non-empty string.
 *
 * @param value The raw identifier value.
 *
 * @returns A non-empty identifier, or `undefined`.
 */
function toId(value: unknown): string | undefined {
  if (typeof value === 'string') {
    const id = value.trim();
    return id.length > 0 ? id : undefined;
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(value);
  }
  if (typeof value === 'bigint') {
    return String(value);
  }
  return undefined;
}

/**
 * Converts a raw timestamp into epoch milliseconds.
 *
 * Legacy caches have used `Date` objects, ISO strings, epoch seconds and epoch
 * milliseconds over time. Values below the millisecond threshold are treated
 * as seconds so the normalized field is always in the same unit.
 *
 * @param value The raw timestamp value.
 *
 * @returns Epoch milliseconds, or `undefined`.
 */
function toTimestamp(value: unknown): number | undefined {
  if (value instanceof Date) {
    const timestamp = value.getTime();
    return Number.isFinite(timestamp) ? timestamp : undefined;
  }

  if (typeof value === 'number') {
    return normalizeEpoch(value);
  }

  if (typeof value === 'string') {
    const text = value.trim();
    if (text.length === 0) {
      return undefined;
    }

    const numeric = Number(text);
    if (Number.isFinite(numeric) && /^-?\d+(?:\.\d+)?$/u.test(text)) {
      return normalizeEpoch(numeric);
    }

    const parsed = Date.parse(text);
    return Number.isFinite(parsed) ? parsed : undefined;
  }

  return undefined;
}

/**
 * Normalizes a numeric epoch into milliseconds.
 *
 * @param value The numeric epoch.
 *
 * @returns Epoch milliseconds, or `undefined`.
 */
function normalizeEpoch(value: number): number | undefined {
  if (!Number.isFinite(value)) {
    return undefined;
  }
  const timestamp = Math.trunc(value);
  return timestamp < 100_000_000_000 ? timestamp * 1_000 : timestamp;
}

/**
 * Derives a timestamp from a 13-digit identifier prefix.
 *
 * @param id The order identifier.
 *
 * @returns Epoch milliseconds, or `undefined`.
 */
function timestampFromId(id: string): number | undefined {
  const match = /\d{13}/u.exec(id);
  if (!match) {
    return undefined;
  }
  const timestamp = Number(match[0]);
  return Number.isFinite(timestamp) ? timestamp : undefined;
}

/**
 * Reads the first usable identifier from a legacy record.
 *
 * @param record The raw legacy record.
 *
 * @returns The first non-empty identifier, or `undefined`.
 */
function readId(record: Readonly<Record<string, unknown>>): string | undefined {
  for (const key of ID_KEYS) {
    const id = toId(record[key]);
    if (id) {
      return id;
    }
  }
  return undefined;
}

/**
 * Reads the first usable timestamp from a legacy record.
 *
 * @param record The raw legacy record.
 * @param keys The candidate timestamp keys.
 *
 * @returns The first parseable timestamp, or `undefined`.
 */
function readTimestamp(
  record: Readonly<Record<string, unknown>>,
  keys: readonly string[]
): number | undefined {
  for (const key of keys) {
    const timestamp = toTimestamp(record[key]);
    if (timestamp !== undefined) {
      return timestamp;
    }
  }
  return undefined;
}

/**
 * Normalizes a raw legacy order into the new cache shape.
 *
 * The function never returns a record with an undefined `createdAt`. It uses,
 * in order: a creation-time field, an update-time field, a timestamp embedded
 * in the identifier, and finally the configured fallback. The same raw record
 * therefore always produces the same normalized record.
 *
 * @param value The raw legacy record.
 * @param options The normalization options.
 *
 * @returns A normalized record, or `undefined` if no identifier can be found.
 */
// @__NO_SIDE_EFFECTS__
export function normalizeLegacyOrder(
  value: unknown,
  options: NormalizeOrderOptions = {}
): OrderRecord | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return undefined;
  }

  const record = value as Readonly<Record<string, unknown>>;
  const id = readId(record) ?? toId(options.fallbackId);
  if (!id) {
    return undefined;
  }

  const createdAt =
    readTimestamp(record, CREATED_AT_KEYS) ??
    readTimestamp(record, UPDATED_AT_KEYS) ??
    timestampFromId(id) ??
    options.fallbackCreatedAt ??
    0;

  const candidate: Record<string, unknown> = {
    ...record,
    id,
    createdAt,
  };
  const result = safeParse(orderSchema, candidate);
  return result.success ? result.output : undefined;
}

/**
 * Parses a value that may already be in the new shape.
 *
 * If the value does not satisfy the new schema, it is normalized as a legacy
 * record. This keeps a partially migrated cache readable during a rolling
 * migration instead of surfacing a validation error to the list or detail view.
 *
 * @param value The value to parse.
 *
 * @returns A normalized record, or `undefined`.
 */
// @__NO_SIDE_EFFECTS__
export function parseOrder(value: unknown): OrderRecord | undefined {
  const result = safeParse(orderSchema, value);
  return result.success ? result.output : normalizeLegacyOrder(value);
}
