import {
  integer,
  maxValue,
  minValue,
  number,
  pipe,
  safeParse,
} from '../index.ts';
import type { BaseIssue, BaseSchema, InferOutput } from '../types/index.ts';
import type { FieldResult, NumberBounds } from './types.ts';

/**
 * Number field issue priority.
 *
 * The order is fixed and independent of the order in which Valibot collects
 * issues. Whenever more than one rule fails for the same input, the issue with
 * the lowest rank wins, so the same input always produces the same message.
 */
const ISSUE_PRIORITY = {
  number: 0,
  integer: 1,
  min_value: 2,
  max_value: 3,
} as const;

/**
 * Creates the schema of a bounded integer field.
 *
 * @param bounds The inclusive lower and upper bounds.
 *
 * @returns A Valibot schema producing a bounded integer.
 */
// @__NO_SIDE_EFFECTS__
export function createNumberFieldSchema(
  bounds: NumberBounds
): BaseSchema<unknown, number, BaseIssue<unknown>> {
  return pipe(number(), integer(), minValue(bounds.min), maxValue(bounds.max));
}

/**
 * Reads the numeric requirement carried by a min/max value issue.
 *
 * @param issue The Valibot issue.
 *
 * @returns The numeric requirement, or `undefined` if it is not numeric.
 */
function requirementOf(issue: BaseIssue<unknown>): number | undefined {
  return typeof issue.requirement === 'number' ? issue.requirement : undefined;
}

/**
 * Converts a Valibot issue into one stable, actionable message.
 *
 * Range messages always state the exact bounds and the received value, so the
 * user knows which direction to change the value instead of being told only
 * that it "must be a number".
 *
 * @param issue The selected Valibot issue.
 * @param bounds The inclusive lower and upper bounds.
 *
 * @returns The actionable error message.
 */
function toMessage(issue: BaseIssue<unknown>, bounds: NumberBounds): string {
  switch (issue.type) {
    case 'integer':
      return `Enter a whole number between ${bounds.min} and ${bounds.max}.`;
    case 'min_value':
      return `Value ${issue.received} is too small. Enter a number from ${requirementOf(issue) ?? bounds.min} to ${bounds.max}.`;
    case 'max_value':
      return `Value ${issue.received} is too large. Enter a number from ${bounds.min} to ${requirementOf(issue) ?? bounds.max}.`;
    default:
      return `Enter a whole number between ${bounds.min} and ${bounds.max}.`;
  }
}

/**
 * Selects the single issue that should be shown for a field.
 *
 * @param issues The collected Valibot issues.
 *
 * @returns The issue with the highest configured priority.
 */
function selectIssue(
  issues: [BaseIssue<unknown>, ...BaseIssue<unknown>[]]
): BaseIssue<unknown> {
  return issues.reduce((leading, current) =>
    (ISSUE_PRIORITY[current.type as keyof typeof ISSUE_PRIORITY] ??
      Number.POSITIVE_INFINITY) <
    (ISSUE_PRIORITY[leading.type as keyof typeof ISSUE_PRIORITY] ??
      Number.POSITIVE_INFINITY)
      ? current
      : leading
  );
}

/**
 * Validates a raw input against a bounded integer schema and returns one
 * deterministic result.
 *
 * The same raw input always resolves to the same message, even when several
 * rules fail at once, because the message is chosen by a fixed priority rather
 * than by evaluation order.
 *
 * @param schema The bounded integer schema to validate against.
 * @param bounds The inclusive lower and upper bounds used in messages.
 * @param input The raw field input.
 *
 * @returns The single field validation result.
 */
// @__NO_SIDE_EFFECTS__
export function validateWithNumberSchema(
  schema: BaseSchema<unknown, number, BaseIssue<unknown>>,
  bounds: NumberBounds,
  input: unknown
): FieldResult<number> {
  const result = safeParse(schema, input);
  if (result.success) {
    return { valid: true, value: result.output };
  }
  const issue = selectIssue(result.issues);
  return { valid: false, message: toMessage(issue, bounds) };
}

/**
 * Validates a bounded integer field and returns one deterministic result.
 *
 * For repeated validation against the same bounds, prefer
 * {@link createNumberFieldSchema} together with {@link validateWithNumberSchema}
 * so the schema is built only once.
 *
 * @param bounds The inclusive lower and upper bounds.
 * @param input The raw field input.
 *
 * @returns The single field validation result.
 */
// @__NO_SIDE_EFFECTS__
export function validateNumberField(
  bounds: NumberBounds,
  input: unknown
): FieldResult<InferOutput<ReturnType<typeof createNumberFieldSchema>>> {
  return validateWithNumberSchema(
    createNumberFieldSchema(bounds),
    bounds,
    input
  );
}
