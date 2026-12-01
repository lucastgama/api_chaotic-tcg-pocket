/**
 * The user response shape.
 *
 * The password hash is dropped here rather than by each caller, so no
 * endpoint can leak it by forgetting.
 */

export interface PresentedUser {
  id: string;
  username: string;
  email: string;
  /** How many decks the user owns. */
  deckCount: number;
  /** Whether rating notifications are on. */
  notificationsEnabled: boolean;
  /** False for an account created through Google (it confirms with Google instead). */
  hasPassword: boolean;
  /** Whether a Google account is linked. */
  googleLinked: boolean;
  createdAt: Date;
}

/** Presents a user without anything that reveals the password. */
export function presentUser(user: any): PresentedUser {
  return {
    id: user.id,
    username: user.username,
    email: user.email,
    deckCount: user.deckCount,
    notificationsEnabled: user.notificationsEnabled ?? true,
    hasPassword: Boolean(user.passwordHash),
    googleLinked: Boolean(user.googleId),
    createdAt: user.createdAt,
  };
}
