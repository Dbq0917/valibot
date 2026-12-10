import type { BaseIssue, BaseSchema } from '../types/index.ts';
import {
  createNumberFieldSchema,
  validateNumberField,
  validateWithNumberSchema,
} from './numberField.ts';
import { clampToBounds } from './safeDefault.ts';
import type { FieldResult, QuantityTier } from './types.ts';

/**
 * A single imported order row.
 */
export interface QuantityRow {
  /**
   * The raw quantity field value.
   */
  readonly quantity: unknown;
}

/**
 * The validated result of a single imported order row.
 */
export interface QuantityRowResult {
  /**
   * The zero-based row index within the imported batch.
   */
  readonly index: number;
  /**
   * The single, deterministic field result for the quantity.
   */
  readonly field: FieldResult<number>;
}

/**
 * The aggregate result of validating an imported batch.
 */
export interface BatchResult {
  /**
   * Whether every row is valid.
   */
  readonly valid: boolean;
  /**
   * The per-row results, in the same order as the imported rows.
   */
  readonly rows: readonly QuantityRowResult[];
}

/**
 * Resolves the tier for an identifier.
 *
 * @param tiers The available quantity tiers.
 * @param tierId The tier identifier to look up.
 *
 * @returns The matching tier.
 */
function resolveTier(
  tiers: readonly QuantityTier[],
  tierId: string
): QuantityTier {
  const tier = tiers.find((entry) => entry.id === tierId);
  if (!tier) {
    throw new Error(`Unknown quantity tier: ${tierId}`);
  }
  return tier;
}

/**
 * Validates a quantity against a specific tier.
 *
 * The same input and tier always produce the same single message, independent
 * of rule evaluation order.
 *
 * @param tier The tier the quantity is entered for.
 * @param input The raw quantity field input.
 *
 * @returns The single field validation result.
 */
// @__NO_SIDE_EFFECTS__
export function validateQuantity(
  tier: QuantityTier,
  input: unknown
): FieldResult<number> {
  return validateNumberField({ min: tier.min, max: tier.max }, input);
}

/**
 * Applies a template quantity to a tier without producing an invalid default.
 *
 * A template value that belonged to a different tier is clamped so it always
 * reaches the current tier's range. Applying the template can therefore never
 * pre-fill an out-of-range value.
 *
 * @param tier The tier the value is applied to.
 * @param templateValue The quantity carried over by the template.
 *
 * @returns A quantity that is guaranteed to pass the current tier.
 */
// @__NO_SIDE_EFFECTS__
export function applyTemplateQuantity(
  tier: QuantityTier,
  templateValue: number
): number {
  return clampToBounds({ min: tier.min, max: tier.max }, templateValue);
}

/**
 * Validates a batch of order rows against one tier.
 *
 * Each row is validated with the same compiled rules and returns at most one
 * deterministic error. The schema for the tier is created once and reused for
 * every row, keeping bulk imports fast.
 *
 * @param tiers The available quantity tiers.
 * @param tierId The identifier of the tier the whole batch belongs to.
 * @param rows The imported order rows.
 *
 * @returns The aggregate batch result.
 */
// @__NO_SIDE_EFFECTS__
export function validateQuantityBatch(
  tiers: readonly QuantityTier[],
  tierId: string,
  rows: readonly QuantityRow[]
): BatchResult {
  const tier = resolveTier(tiers, tierId);
  const bounds = { min: tier.min, max: tier.max };
  const schema: BaseSchema<
    unknown,
    number,
    BaseIssue<unknown>
  > = createNumberFieldSchema(bounds);
  const results = rows.map((row, index) => ({
    index,
    field: validateWithNumberSchema(schema, bounds, row.quantity),
  }));
  return {
    valid: results.every((result) => result.field.valid),
    rows: results,
  };
}
