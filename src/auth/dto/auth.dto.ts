import { requiredEmail, requiredText } from '../../common/input';
import { MIN_PASSWORD_LENGTH } from '../../common/auth/password';
import {
  MAX_USERNAME_LENGTH,
  MIN_USERNAME_LENGTH,
} from '../../common/user-rules';

export interface RegisterDto {
  username?: unknown;
  email?: unknown;
  password?: unknown;
}

export interface RegisterInput {
  username: string;
  email: string;
  password: string;
}

export interface LoginDto {
  email?: unknown;
  password?: unknown;
}

export interface LoginInput {
  email: string;
  password: string;
}

/**
 * Validates a registration.
 *
 * The password is not trimmed: leading and trailing spaces are part of it.
 */
export function parseRegister(raw: RegisterDto): RegisterInput {
  const username = requiredText(raw.username, 'username', {
    min: MIN_USERNAME_LENGTH,
    max: MAX_USERNAME_LENGTH,
  });
  const email = requiredEmail(raw.email, 'email');
  const password = requiredText(raw.password, 'password', {
    min: MIN_PASSWORD_LENGTH,
    max: 200,
  });

  return { username, email, password };
}

/**
 * Validates a login.
 *
 * A malformed address is a bad request; a well-formed address that belongs
 * to nobody is an authentication failure, and the two are not the same
 * error — a wrong password and an unknown address are.
 */
export function parseLogin(raw: LoginDto): LoginInput {
  const email = requiredEmail(raw.email, 'email');
  const password = requiredText(raw.password, 'password', { max: 200 });

  return { email, password };
}

export interface GoogleLoginDto {
  idToken?: unknown;
}

/** Validates a Google sign-in: the ID token Google Sign-In returned on the device. */
export function parseGoogleLogin(raw: GoogleLoginDto): { idToken: string } {
  return { idToken: requiredText(raw.idToken, 'idToken', { max: 4096 }) };
}
