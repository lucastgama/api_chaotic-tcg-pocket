import { BadRequestException } from '@nestjs/common';
import { requiredEmail, requiredText } from '../../common/input';
import {
  MAX_USERNAME_LENGTH,
  MIN_USERNAME_LENGTH,
} from '../../common/user-rules';

export interface UpdateProfileDto {
  username?: unknown;
  email?: unknown;
  /**
   * Accepted and ignored.
   *
   * A profile update changes the profile, not the password; the password
   * has its own flow and is not part of this change.
   */
  password?: unknown;
  /** Whether to be notified when somebody rates one of the user's decks. */
  notificationsEnabled?: unknown;
}

export interface UpdateProfileInput {
  username?: string;
  email?: string;
  notificationsEnabled?: boolean;
}

/**
 * Validates a profile update.
 *
 * A field that is absent leaves the stored value alone. A field that is
 * present has to be a valid one: an empty username is a mistake worth
 * reporting, not a way to erase a name.
 *
 * A password field is ignored outright, so a client that sends one cannot
 * change the stored password by accident.
 */
export function parseUpdateProfile(raw: UpdateProfileDto): UpdateProfileInput {
  const input: UpdateProfileInput = {};

  if (raw.username !== undefined && raw.username !== null) {
    input.username = requiredText(raw.username, 'username', {
      min: MIN_USERNAME_LENGTH,
      max: MAX_USERNAME_LENGTH,
    });
  }

  if (raw.email !== undefined && raw.email !== null) {
    input.email = requiredEmail(raw.email, 'email');
  }

  if (raw.notificationsEnabled !== undefined && raw.notificationsEnabled !== null) {
    if (typeof raw.notificationsEnabled !== 'boolean') {
      throw new BadRequestException("Field 'notificationsEnabled' must be a boolean");
    }
    input.notificationsEnabled = raw.notificationsEnabled;
  }

  return input;
}

export interface DeleteAccountDto {
  password?: unknown;
  /** A fresh Google ID token, for an account that signs in only with Google. */
  googleIdToken?: unknown;
}

/**
 * Validates the confirmation of an account deletion: a password, or a Google
 * ID token. Which one the account needs is decided by the service.
 */
export function parseDeleteAccount(raw: DeleteAccountDto): {
  password?: string;
  googleIdToken?: string;
} {
  const out: { password?: string; googleIdToken?: string } = {};
  if (raw.password !== undefined && raw.password !== null && raw.password !== '') {
    out.password = requiredText(raw.password, 'password', { max: 200 });
  }
  if (raw.googleIdToken !== undefined && raw.googleIdToken !== null && raw.googleIdToken !== '') {
    out.googleIdToken = requiredText(raw.googleIdToken, 'googleIdToken', { max: 4096 });
  }
  if (!out.password && !out.googleIdToken) {
    throw new BadRequestException("Field 'password' or 'googleIdToken' is required");
  }
  return out;
}
