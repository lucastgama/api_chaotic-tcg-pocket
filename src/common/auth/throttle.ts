import { Injectable, type ExecutionContext } from '@nestjs/common';
import {
  ThrottlerGuard,
  type ThrottlerGenerateKeyFunction,
} from '@nestjs/throttler';

/**
 * The rate limit on the authentication routes and on the account routes that
 * check a password or reveal whether an address is taken.
 *
 * The limit covers all of them together: an attacker must not be able to
 * multiply the number of guesses by splitting them between routes
 * (design D20).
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
 * which would give every route a counter of its own. This one does not: all
 * guarded routes count against the same key, so the limit really is shared.
 */
export const authThrottleKey: ThrottlerGenerateKeyFunction = (
  _context: ExecutionContext,
  tracker: string,
  name: string,
) => `${name}:${tracker}`;

/**
 * The throttle guard, counting per account when the caller is signed in and
 * per address otherwise.
 *
 * On an authenticated route the user guard runs first and sets `req.user`, so
 * one account is limited wherever it connects from, and many users behind
 * the same network address do not share one budget.
 */
@Injectable()
export class AccountThrottlerGuard extends ThrottlerGuard {
  protected async getTracker(req: Record<string, any>): Promise<string> {
    const userId: unknown = req.user?.id;
    if (typeof userId === 'string' && userId !== '') return `user:${userId}`;
    return `ip:${req.ip ?? 'unknown'}`;
  }
}
