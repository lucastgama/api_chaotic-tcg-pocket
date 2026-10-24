import * as bcrypt from 'bcryptjs';

/**
 * Password hashing.
 *
 * The cost factor lives here and nowhere else, so changing it is one edit.
 * The library is pure JavaScript on purpose: the project must keep building on
 * a machine with no compiler toolchain (design D9).
 */
export const PASSWORD_COST = 12;

/** The shortest password the API accepts. */
export const MIN_PASSWORD_LENGTH = 8;

/** Hashes a password for storage. */
export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, PASSWORD_COST);
}

/**
 * Checks a password against a stored hash.
 *
 * A malformed hash compares as false rather than throwing, so a corrupted row
 * denies access instead of taking the endpoint down.
 */
export async function verifyPassword(
  password: string,
  hash: string,
): Promise<boolean> {
  try {
    return await bcrypt.compare(password, hash);
  } catch {
    return false;
  }
}
