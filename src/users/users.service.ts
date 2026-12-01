import {
  BadRequestException,
  Injectable,
  NotFoundException,
  ForbiddenException,
  ConflictException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { normalizeName } from '../common/input';
import { verifyPassword } from '../common/auth/password';
import {
  GoogleTokenVerifier,
  type GoogleIdentity,
} from '../common/auth/google-token.verifier';
import { MAX_USERNAME_LENGTH, MIN_USERNAME_LENGTH } from '../common/user-rules';

/** A readable username from the Google name, else the email's local part. */
function usernameBase(name: string | null, email: string): string {
  const raw = (name ?? email.split('@')[0])
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '') // strip accents
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase();
  // Leaves room for a "-xxxx" suffix.
  const trimmed = raw.slice(0, MAX_USERNAME_LENGTH - 5);
  return trimmed.length >= MIN_USERNAME_LENGTH ? trimmed : `player-${trimmed || randomSuffix()}`;
}

function randomSuffix(): string {
  return Math.random().toString(36).slice(2, 6);
}

/**
 * The access to the user table.
 *
 * The authentication module owns the credential; this service owns the
 * account. It is exported so that the authentication module can create a user
 * without reaching into the database itself.
 */
@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly google: GoogleTokenVerifier,
  ) {}

  /** Finds a user by the normalised form of their email address. */
  async findByNormalizedEmail(emailNormalized: string) {
    return this.prisma.user.findUnique({
      where: { emailNormalized },
    });
  }

  /** Finds a user by their identifier. */
  async findById(id: string) {
    return this.prisma.user.findUnique({ where: { id } });
  }

  /**
   * Creates a user.
   *
   * The caller has already checked that the name and the address are free.
   */
  async create(input: {
    username: string;
    usernameNormalized: string;
    email: string;
    emailNormalized: string;
    passwordHash: string;
  }) {
    return this.prisma.user.create({
      data: {
        username: input.username,
        usernameNormalized: input.usernameNormalized,
        email: input.email,
        emailNormalized: input.emailNormalized,
        passwordHash: input.passwordHash,
      },
    });
  }

  /**
   * The account for a verified Google identity, in this order:
   *
   * 1. the account already linked to that Google account;
   * 2. an account with the same email, which Google has just proven belongs
   *    to the caller. That account was registered (or had its email changed)
   *    with a password and no proof of owning the address, so whoever set the
   *    password may not be the owner: the password is removed and every
   *    token of the account revoked, and from now on it signs in with Google.
   *    Without this, anybody could register with somebody else's address,
   *    wait for its owner to sign in with Google, and share the account;
   * 3. a new account with no password and a username derived from the name.
   *
   * A Google identity whose email Google has not verified proves nothing
   * about the address, so it neither links to nor creates an account under it.
   */
  async findOrCreateFromGoogle(identity: GoogleIdentity) {
    const linked = await this.prisma.user.findUnique({ where: { googleId: identity.googleId } });
    if (linked) return linked;

    if (!identity.emailVerified) {
      throw new ForbiddenException(
        'Your Google account email is not verified; verify it with Google and try again',
      );
    }

    const emailNormalized = normalizeName(identity.email);
    const byEmail = await this.findByNormalizedEmail(emailNormalized);
    if (byEmail) {
      if (byEmail.googleId && byEmail.googleId !== identity.googleId) {
        // Cannot happen through the API (a linked account cannot change its
        // email), but is refused rather than guessed at.
        throw new ConflictException('This account is linked to another Google account');
      }
      return this.prisma.user.update({
        where: { id: byEmail.id },
        data: {
          googleId: identity.googleId,
          // The address is proven now; the password was never tied to it.
          passwordHash: null,
          tokenVersion: { increment: 1 },
        },
      });
    }

    // A unique username: the base, then the base with a short random suffix.
    const base = usernameBase(identity.name, identity.email);
    for (let attempt = 0; attempt < 6; attempt++) {
      const username = attempt === 0 ? base : `${base}-${randomSuffix()}`;
      try {
        return await this.prisma.user.create({
          data: {
            username,
            usernameNormalized: normalizeName(username),
            email: identity.email,
            emailNormalized,
            passwordHash: null,
            googleId: identity.googleId,
          },
        });
      } catch (error) {
        // Taken name: try another. Anything else is a real failure.
        if ((error as { code?: string }).code !== 'P2002') throw error;
        const linkedMeanwhile = await this.prisma.user.findUnique({
          where: { googleId: identity.googleId },
        });
        if (linkedMeanwhile) return linkedMeanwhile;
      }
    }
    throw new ConflictException('Could not pick a free username; try again');
  }

  /**
   * Revokes every credential of a user: the token generation is raised, so
   * every token signed before is refused by the guard.
   */
  async revokeTokens(userId: string): Promise<void> {
    await this.prisma.user.update({
      where: { id: userId },
      data: { tokenVersion: { increment: 1 } },
    });
  }

  /**
   * Refuses an email change on an account linked to Google.
   *
   * The address of such an account is the one Google proved; letting it be
   * changed to an arbitrary, unproven one would let the account hold an
   * address that belongs to somebody else.
   */
  async assertEmailChangeable(
    userId: string,
    emailNormalized: string,
  ): Promise<void> {
    const user = await this.requireById(userId);
    if (user.googleId && user.emailNormalized !== emailNormalized) {
      throw new ForbiddenException(
        'The email of an account linked to Google is managed by Google',
      );
    }
  }

  /**
   * Refuses a username somebody else already holds.
   *
   * The comparison is on the normalised name, so "Ana" and "ana" are the
   * same name (design D10).
   */
  async assertUsernameAvailable(
    usernameNormalized: string,
    exceptUserId?: string,
  ): Promise<void> {
    const existing = await this.prisma.user.findUnique({
      where: { usernameNormalized },
      select: { id: true },
    });
    if (existing && existing.id !== exceptUserId) {
      throw new BadRequestException("Field 'username' is already taken");
    }
  }

  /** Refuses an email address somebody else already holds. */
  async assertEmailAvailable(
    emailNormalized: string,
    exceptUserId?: string,
  ): Promise<void> {
    const existing = await this.prisma.user.findUnique({
      where: { emailNormalized },
      select: { id: true },
    });
    if (existing && existing.id !== exceptUserId) {
      throw new BadRequestException("Field 'email' is already taken");
    }
  }

  /**
   * Changes the profile of a user.
   *
   * Only the fields that are given are changed; the rest keep their stored
   * value.
   */
  async updateProfile(
    id: string,
    input: { username?: string; email?: string; notificationsEnabled?: boolean },
  ) {
    const data: {
      username?: string;
      usernameNormalized?: string;
      email?: string;
      emailNormalized?: string;
      notificationsEnabled?: boolean;
    } = {};

    if (input.notificationsEnabled !== undefined) {
      data.notificationsEnabled = input.notificationsEnabled;
    }

    if (input.username !== undefined) {
      data.username = input.username;
      data.usernameNormalized = normalizeName(input.username);
    }
    if (input.email !== undefined) {
      data.email = input.email;
      data.emailNormalized = normalizeName(input.email);
    }

    return this.prisma.user.update({ where: { id }, data });
  }

  /**
   * The decks a user owns, private ones included.
   *
   * The listing is scoped to the owner, so it can never carry a deck
   * belonging to anybody else.
   */
  async listDecks(userId: string) {
    return this.prisma.deck.findMany({
      where: { ownerId: userId },
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      include: {
        format: true,
        owner: true,
        ratings: { select: { score: true } },
        _count: { select: { cards: true } },
      },
    });
  }

  /**
   * Deletes an account and everything it owns.
   *
   * The password is asked again, so a stolen credential alone cannot erase
   * an account. The database removes the rest by cascade: the user's decks,
   * their cards and every rating of them, and the ratings the user gave.
   */
  async deleteAccount(
    userId: string,
    confirmation: { password?: string; googleIdToken?: string },
  ): Promise<void> {
    const user = await this.requireById(userId);

    // 403, not 401, on a failed confirmation: the session itself is valid.
    if (user.passwordHash) {
      // An account with a password confirms with it.
      if (
        !confirmation.password ||
        !(await verifyPassword(confirmation.password, user.passwordHash))
      ) {
        throw new ForbiddenException('The password is wrong');
      }
    } else {
      // A Google-only account confirms by signing in with Google again.
      if (!confirmation.googleIdToken) {
        throw new ForbiddenException('Confirm with Google to delete this account');
      }
      const identity = await this.google.verify(confirmation.googleIdToken).catch(() => null);
      if (!identity || identity.googleId !== user.googleId) {
        throw new ForbiddenException('The Google confirmation does not match this account');
      }
    }

    await this.prisma.user.delete({ where: { id: userId } });
  }

  /** Reads a user, refusing when there is none. */
  async requireById(id: string) {
    const user = await this.findById(id);
    if (!user) {
      throw new NotFoundException('User not found');
    }
    return user;
  }
}
