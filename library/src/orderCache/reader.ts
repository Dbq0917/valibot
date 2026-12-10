import { normalizeLegacyOrder, parseOrder } from './schema.ts';
import type {
  LegacyOrderReader,
  OrderCacheReader,
  OrderRecord,
} from './types.ts';

/**
 * Reads one order from the new cache with a legacy fallback.
 *
 * The target is checked first because it is the fast path once a record has
 * been migrated. If the target does not contain the record, or contains a
 * record that still needs normalization, the legacy source is used. The
 * function never returns a raw legacy record, so callers cannot observe an
 * undefined `createdAt` during migration.
 *
 * @param target The new cache.
 * @param legacy The legacy source.
 * @param id The order identifier.
 *
 * @returns A normalized order, or `undefined` if it does not exist.
 */
export async function readOrder(
  target: OrderCacheReader,
  legacy: LegacyOrderReader,
  id: string
): Promise<OrderRecord | undefined> {
  const current = parseOrder(await target.get(id));
  if (current) {
    return current;
  }
  return normalizeLegacyOrder(await legacy.get(id));
}

/**
 * Lists every order visible during migration.
 *
 * Legacy records and already-migrated records are merged by identifier, with
 * the new cache winning when both contain the same order. This keeps the list
 * at the full order count throughout migration and guarantees that no raw
 * legacy record is returned to the caller.
 *
 * @param target The new cache.
 * @param legacy The legacy source.
 *
 * @returns The normalized, deduplicated list.
 */
export async function listOrders(
  target: OrderCacheReader,
  legacy: LegacyOrderReader
): Promise<OrderRecord[]> {
  const orders = new Map<string, OrderRecord>();

  for (const value of await legacy.list()) {
    const order = normalizeLegacyOrder(value);
    if (order) {
      orders.set(order.id, order);
    }
  }

  for (const value of await target.list()) {
    const order = parseOrder(value);
    if (order) {
      orders.set(order.id, order);
    }
  }

  return [...orders.values()];
}
