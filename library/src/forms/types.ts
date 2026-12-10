/**
 * Result of validating a single form field.
 *
 * A field always resolves to exactly one outcome. On failure it carries one
 * stable, actionable message, regardless of how many individual rules fail or
 * in which order they are evaluated.
 */
export interface FieldResult<TValue> {
  /**
   * Whether the field input is valid.
   */
  readonly valid: boolean;
  /**
   * The parsed value. It is defined when `valid` is true.
   */
  readonly value?: TValue;
  /**
   * The single, deterministic error message. It is defined when `valid` is
   * false.
   */
  readonly message?: string;
}

/**
 * Inclusive lower and upper bounds of a numeric field.
 */
export interface NumberBounds {
  /**
   * The smallest accepted value.
   */
  readonly min: number;
  /**
   * The largest accepted value.
   */
  readonly max: number;
}

/**
 * A quantity tier.
 *
 * A tier defines the inclusive range a quantity has to fall into. The same
 * field can have different ranges across tiers, so a default value that was
 * valid for another tier is not necessarily valid for the current one.
 */
export interface QuantityTier {
  /**
   * The unique tier identifier.
   */
  readonly id: string;
  /**
   * The smallest accepted quantity.
   */
  readonly min: number;
  /**
   * The largest accepted quantity.
   */
  readonly max: number;
}
