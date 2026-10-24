import type { ExecutionContext } from '@nestjs/common';
import type { ThrottlerGenerateKeyFunction } from '@nestjs/throttler';

/**
 * The rate limit on the authentication routes.
 *
 * The limit covers registration and login together: an attacker must not be
 * able to double the number of guesses by splitting them between the two
 * routes (design D20).
 *
 * The store is in memory. This API is a single instance; a shared store is a
 * later change that does not alter the contract.
 */

/** The name of the throttle that guards the authentication routes. */
export const AUTH_THROTTLE_NAME = 'auth';

/** How long the window lasts, in milliseconds. */
export const DEFAULT_AUTH_THROTTLE_TTL = 60_000;

/** How many attempts one source may make in the window. */
export const DEFAULT_AUTH_THROTTLE_LIMIT = 20;

/**
 * Reads the limit from the environment, so a test can raise it and a
 * deployment can tighten it without a code change.
 */
export function authThrottleOptions(): { ttl: number; limit: number } {
  const ttl = positiveNumber(process.env.AUTH_THROTTLE_TTL, DEFAULT_AUTH_THROTTLE_TTL);
  const limit = positiveNumber(
    process.env.AUTH_THROTTLE_LIMIT,
    DEFAULT_AUTH_THROTTLE_LIMIT,
  );
  return { ttl, limit };
}

function positiveNumber(raw: string | undefined, fallback: number): number {
  if (!raw || raw.trim() === '') return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0) return fallback;
  return value;
}

/**
 * The key the attempts are counted under.
 *
 * The default key of the library includes the name of the route handler,
 * which would give registration and login a counter each. This one does not:
 * both routes count against the same key, so the limit really is shared.
 */
export const authThrottleKey: ThrottlerGenerateKeyFunction = (
  _context: ExecutionContext,
  tracker: string,
  name: string,
) => `${name}:${tracker}`;
