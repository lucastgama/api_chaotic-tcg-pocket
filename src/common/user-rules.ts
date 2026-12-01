/**
 * The rules a person's name and address have to follow.
 *
 * They live here, and not in the registration DTO, because the registration
 * and the profile update both apply them: a name that registration refuses
 * must not be reachable by updating a profile afterwards.
 */

/** The shortest a username may be. */
export const MIN_USERNAME_LENGTH = 3;

/** The longest a username may be. */
export const MAX_USERNAME_LENGTH = 64;
