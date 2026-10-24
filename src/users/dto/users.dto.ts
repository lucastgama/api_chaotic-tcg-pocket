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
}

export interface UpdateProfileInput {
  username?: string;
  email?: string;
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

  return input;
}
