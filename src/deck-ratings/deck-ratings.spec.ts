import 'dotenv/config';
import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { AuthModule } from '../auth/auth.module';
import { AuthService } from '../auth/auth.service';
import { UsersModule } from '../users/users.module';
import { PrismaModule } from '../prisma/prisma.module';
import { PrismaService } from '../prisma/prisma.service';
import { DecksModule } from '../decks/decks.module';
import { DecksService } from '../decks/decks.service';
import { DeckRatingsModule } from './deck-ratings.module';
import { DeckRatingsService } from './deck-ratings.service';

/**
 * These run against the live database, because a rating is a row and the
 * average is derived from the rows that exist.
 */
jest.setTimeout(120_000);

describe('Deck ratings', () => {
  let ratings: DeckRatingsService;
  let decks: DecksService;
  let auth: AuthService;
  let prisma: PrismaService;

  // The prefix has to be unique to this file. The suites run in parallel
  // against the same database and each one deletes its own users at the end,
  // so two files that shared a prefix would delete each other's users.
  const run = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const nameOf = (what: string) => `teste-${run}-${what}`;
  const made = new Map<string, { id: string; token: string }>();

  beforeAll(async () => {
    process.env.JWT_SECRET = process.env.JWT_SECRET ?? 'test-secret-for-the-suite';
    process.env.AUTH_THROTTLE_LIMIT = '10000';

    const moduleRef: TestingModule = await Test.createTestingModule({
      imports: [PrismaModule, UsersModule, AuthModule, DecksModule, DeckRatingsModule],
    }).compile();

    ratings = moduleRef.get(DeckRatingsService);
    decks = moduleRef.get(DecksService);
    auth = moduleRef.get(AuthService);
    prisma = moduleRef.get(PrismaService, { strict: false });
    await prisma.$connect();
  });

  afterAll(async () => {
    await prisma.user.deleteMany({
      where: { usernameNormalized: { startsWith: `teste-${run}-` } },
    });
    await prisma.$disconnect();
  });

  const user = async (what: string) => {
    const existing = made.get(what);
    if (existing) return existing;
    const username = nameOf(what);
    const result = await auth.register({
      username,
      email: `${username}@example.com`,
      password: 'umaSenhaLonga',
    });
    const entry = { id: result.user.id, token: result.accessToken };
    made.set(what, entry);
    return entry;
  };

  const publicDeck = async (ownerId: string, name: string) =>
    decks.create(ownerId, {
      name,
      format: 'six-vs-six',
      visibility: 'public',
    });

  // --- 6.1 rating -----------------------------------------------------------

  describe('rating', () => {
    it('stores the rating of a public deck', async () => {
      const owner = await user('avaliar-dono');
      const other = await user('avaliar-outro');
      const deck = await publicDeck(owner.id, 'Para avaliar');

      const result = await ratings.rate(deck.id, other.id, { score: 4 });
      expect(result.average).toBe(4);
      expect(result.count).toBe(1);
      expect(result.distribution).toEqual({ '4': 1 });
      expect(result.myRating).toBe(4);

      const stored = await prisma.deckRating.count({
        where: { deckId: deck.id, userId: other.id },
      });
      expect(stored).toBe(1);
    });

    it('refuses a rating of the caller\'s own deck, and stores nothing', async () => {
      const owner = await user('avaliar-proprio');
      const deck = await publicDeck(owner.id, 'Meu proprio');

      await expect(ratings.rate(deck.id, owner.id, { score: 5 })).rejects.toThrow(
        ForbiddenException,
      );
      expect(
        await prisma.deckRating.count({ where: { deckId: deck.id } }),
      ).toBe(0);
    });

    it('refuses a rating of another user\'s private deck, and stores nothing', async () => {
      const owner = await user('avaliar-privado');
      const other = await user('avaliar-estranho');
      const deck = await decks.create(owner.id, {
        name: 'Privado',
        format: 'six-vs-six',
        visibility: 'private',
      });

      await expect(ratings.rate(deck.id, other.id, { score: 5 })).rejects.toThrow(
        NotFoundException,
      );
      expect(
        await prisma.deckRating.count({ where: { deckId: deck.id } }),
      ).toBe(0);
    });

    it('refuses a score outside the range and one that is not a whole number', async () => {
      const owner = await user('avaliar-nota');
      const other = await user('avaliar-nota-outro');
      const deck = await publicDeck(owner.id, 'Nota invalida');

      await expect(ratings.rate(deck.id, other.id, { score: 0 })).rejects.toThrow(
        BadRequestException,
      );
      await expect(ratings.rate(deck.id, other.id, { score: 6 })).rejects.toThrow(
        BadRequestException,
      );
      await expect(ratings.rate(deck.id, other.id, { score: 3.7 })).rejects.toThrow(
        BadRequestException,
      );
      await expect(ratings.rate(deck.id, other.id, {})).rejects.toThrow(
        BadRequestException,
      );

      expect(
        await prisma.deckRating.count({ where: { deckId: deck.id } }),
      ).toBe(0);
    });

    it('changes the rating rather than adding a second one', async () => {
      const owner = await user('avaliar-duas-vezes');
      const other = await user('avaliar-duas-vezes-outro');
      const deck = await publicDeck(owner.id, 'Duas vezes');

      await ratings.rate(deck.id, other.id, { score: 2 });
      const changed = await ratings.rate(deck.id, other.id, { score: 5 });

      expect(changed.count).toBe(1);
      expect(changed.average).toBe(5);
      expect(changed.distribution).toEqual({ '5': 1 });
      expect(
        await prisma.deckRating.count({ where: { deckId: deck.id } }),
      ).toBe(1);
    });
  });

  // --- 6.2 reading ----------------------------------------------------------

  describe('reading', () => {
    it('reports no average, a count of zero and an empty distribution for an unrated deck', async () => {
      const owner = await user('ler-sem-notas');
      const deck = await publicDeck(owner.id, 'Sem notas');

      const result = await ratings.read(deck.id);
      expect(result.average).toBeNull();
      expect(result.count).toBe(0);
      expect(result.distribution).toEqual({});
      expect(result.myRating).toBeNull();
    });

    it('reports the average, the count, the distribution and the caller\'s own rating', async () => {
      const owner = await user('ler-notas');
      const first = await user('ler-notas-um');
      const second = await user('ler-notas-dois');
      const deck = await publicDeck(owner.id, 'Com notas');

      await ratings.rate(deck.id, first.id, { score: 5 });
      await ratings.rate(deck.id, second.id, { score: 3 });

      const result = await ratings.read(deck.id, first.id);
      expect(result.average).toBe(4);
      expect(result.count).toBe(2);
      expect(result.distribution).toEqual({ '3': 1, '5': 1 });
      expect(result.myRating).toBe(5);

      // And without a caller there is no personal rating.
      const anonymous = await ratings.read(deck.id);
      expect(anonymous.average).toBe(4);
      expect(anonymous.myRating).toBeNull();
    });

    it('does not expose the score of a private deck of another user', async () => {
      const owner = await user('ler-privado');
      const other = await user('ler-privado-outro');
      const deck = await decks.create(owner.id, {
        name: 'Privado',
        format: 'six-vs-six',
        visibility: 'private',
      });

      await expect(ratings.read(deck.id, other.id)).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  // --- 6.3 withdrawing ------------------------------------------------------

  describe('withdrawing', () => {
    it('withdraws the caller\'s rating, and the score reflects it', async () => {
      const owner = await user('retirar-dono');
      const other = await user('retirar-outro');
      const deck = await publicDeck(owner.id, 'Para retirar');

      await ratings.rate(deck.id, other.id, { score: 4 });
      expect((await ratings.read(deck.id)).count).toBe(1);

      await ratings.withdraw(deck.id, other.id);

      const result = await ratings.read(deck.id);
      expect(result.count).toBe(0);
      expect(result.average).toBeNull();
      expect(result.distribution).toEqual({});
    });

    it('refuses the withdrawal of somebody else\'s rating, and the rating stays', async () => {
      const owner = await user('retirar-alheio-dono');
      const author = await user('retirar-alheio-autor');
      const other = await user('retirar-alheio-outro');
      const deck = await publicDeck(owner.id, 'De outro');

      await ratings.rate(deck.id, author.id, { score: 4 });

      await expect(ratings.withdraw(deck.id, other.id)).rejects.toThrow(
        NotFoundException,
      );
      expect(
        await prisma.deckRating.count({ where: { deckId: deck.id } }),
      ).toBe(1);
      expect((await ratings.read(deck.id)).average).toBe(4);
    });
  });
});
