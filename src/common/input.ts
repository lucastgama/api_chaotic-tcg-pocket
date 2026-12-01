import { BadRequestException } from '@nestjs/common';

/**
 * Validation of the values a request body carries.
 *
 * The project validates by hand rather than with a pipe, so that a rejected
 * request names the field that was wrong (design D19). The query parameters
 * live in `query-params.ts`; these are the body fields.
 */

export interface TextOptions {
  min?: number;
  max: number;
}

/** A text field that has to be there, and has to be within its bounds. */
export function requiredText(
  raw: unknown,
  field: string,
  options: TextOptions,
): string {
  if (typeof raw !== 'string') {
    throw new BadRequestException(`Field '${field}' is required`);
  }
  const value = raw.trim();
  if (value.length === 0) {
    throw new BadRequestException(`Field '${field}' is required`);
  }
  if (options.min !== undefined && value.length < options.min) {
    throw new BadRequestException(
      `Field '${field}' must be at least ${options.min} characters long`,
    );
  }
  if (value.length > options.max) {
    throw new BadRequestException(
      `Field '${field}' must be at most ${options.max} characters long`,
    );
  }
  return value;
}

/** A text field that may be absent. An empty string counts as absent. */
export function optionalText(
  raw: unknown,
  field: string,
  options: { max: number },
): string | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (typeof raw !== 'string') {
    throw new BadRequestException(`Field '${field}' must be a string`);
  }
  const value = raw.trim();
  if (value.length === 0) return undefined;
  if (value.length > options.max) {
    throw new BadRequestException(
      `Field '${field}' must be at most ${options.max} characters long`,
    );
  }
  return value;
}

/**
 * An email address.
 *
 * The check is deliberately simple: one `@`, something on each side of it and
 * a dot in the domain. A stricter grammar would reject addresses that
 * deliver perfectly well.
 */
export function requiredEmail(raw: unknown, field: string): string {
  const value = requiredText(raw, field, { max: 255 });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
    throw new BadRequestException(`Field '${field}' must be an email address`);
  }
  return value.toLowerCase();
}

/** A whole number within its bounds. */
export function requiredInteger(
  raw: unknown,
  field: string,
  options: { min?: number; max?: number },
): number {
  if (raw === undefined || raw === null || raw === '') {
    throw new BadRequestException(`Field '${field}' is required`);
  }
  const value = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isInteger(value)) {
    throw new BadRequestException(`Field '${field}' must be a whole number`);
  }
  if (options.min !== undefined && value < options.min) {
    throw new BadRequestException(
      `Field '${field}' must be at least ${options.min}`,
    );
  }
  if (options.max !== undefined && value > options.max) {
    throw new BadRequestException(
      `Field '${field}' must be at most ${options.max}`,
    );
  }
  return value;
}

/**
 * Normalises a name for comparison.
 *
 * The catalogue already stores a normalised name beside the name itself
 * (`Card.normalizedName`), and the same is done for a username and an email,
 * so that uniqueness is decided on one form rather than on whatever the
 * person happened to type (design D10).
 */
export function normalizeName(value: string): string {
  return value.trim().toLowerCase();
}
