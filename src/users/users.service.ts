import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { normalizeName } from '../common/input';

/**
 * The access to the user table.
 *
 * The authentication module owns the credential; this service owns the
 * account. It is exported so that the authentication module can create a user
 * without reaching into the database itself.
 */
@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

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
    input: { username?: string; email?: string },
  ) {
    const data: {
      username?: string;
      usernameNormalized?: string;
      email?: string;
      emailNormalized?: string;
    } = {};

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

  /** Reads a user, refusing when there is none. */
  async requireById(id: string) {
    const user = await this.findById(id);
    if (!user) {
      throw new NotFoundException('User not found');
    }
    return user;
  }
}
