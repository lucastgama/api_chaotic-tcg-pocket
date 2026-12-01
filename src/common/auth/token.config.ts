/**
 * The token configuration.
 *
 * The signing secret is read from the environment and never defaulted: a
 * missing secret is a configuration mistake, and a default secret would let
 * anyone who has read the source mint a credential for any user.
 */

export const TOKEN_OPTIONS = Symbol('TOKEN_OPTIONS');

export interface TokenOptions {
  /** The signing secret. Never has a default. */
  secret: string;
  /** The lifetime of a credential, in seconds. */
  expiresInSeconds: number;
}

/**
 * A credential lasts a week unless the environment says otherwise. A stolen
 * token is useful for at most this long, even if nobody revokes it.
 */
export const DEFAULT_TOKEN_EXPIRY_SECONDS = 7 * 24 * 60 * 60;

/**
 * Parses a lifetime into seconds. Accepts a plain number of seconds or a
 * shorthand with a unit — `30d`, `12h`, `30m`, `60s`.
 */
export function parseExpiry(raw: string | undefined): number {
  if (!raw || raw.trim() === '') return DEFAULT_TOKEN_EXPIRY_SECONDS;

  const value = raw.trim();
  if (/^\d+$/.test(value)) return Number(value);

  const match = value.match(/^(\d+)\s*(s|m|h|d)$/i);
  if (!match) {
    throw new Error(
      `JWT_EXPIRES_IN must be a number of seconds or a shorthand like '30d', received '${value}'`,
    );
  }

  const amount = Number(match[1]);
  switch (match[2].toLowerCase()) {
    case 's':
      return amount;
    case 'm':
      return amount * 60;
    case 'h':
      return amount * 60 * 60;
    default:
      return amount * 24 * 60 * 60;
  }
}

/**
 * Builds the token options from the environment.
 *
 * Throws when the secret is absent, so the application refuses to start
 * rather than serving an API whose credentials anybody can forge.
 */
export function tokenOptions(): TokenOptions {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.trim() === '') {
    throw new Error(
      'JWT_SECRET is not set. The API refuses to start without a signing secret.',
    );
  }

  return {
    secret,
    expiresInSeconds: parseExpiry(process.env.JWT_EXPIRES_IN),
  };
}
