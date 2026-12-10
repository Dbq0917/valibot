import type { NumberBounds } from './types.ts';

/**
 * Clamps a numeric default value into the inclusive bounds of a field.
 *
 * Applying a template from a different tier can carry a default that is outside
 * the current tier's range. Clamping guarantees the pre-filled value is always
 * accepted by the current field, so the form never opens with an error.
 *
 * @param bounds The inclusive lower and upper bounds.
 * @param value The value carried over by the template.
 *
 * @returns A value that is guaranteed to pass the current bounds.
 */
// @__NO_SIDE_EFFECTS__
export function clampToBounds(bounds: NumberBounds, value: number): number {
  if (value < bounds.min) {
    return bounds.min;
  }
  if (value > bounds.max) {
    return bounds.max;
  }
  return value;
}

/**
 * Resolves a safe, validation-passing default for a numeric field.
 *
 * When no template value is available the lower bound is used, which always
 * lies within the range. Any provided template value is clamped into the
 * current bounds.
 *
 * @param bounds The inclusive lower and upper bounds.
 * @param templateValue The optional value carried over by a template.
 *
 * @returns A default value that is guaranteed to pass the current bounds.
 */
// @__NO_SIDE_EFFECTS__
export function safeNumberDefault(
  bounds: NumberBounds,
  templateValue?: number
): number {
  return templateValue === undefined
    ? bounds.min
    : clampToBounds(bounds, templateValue);
}
