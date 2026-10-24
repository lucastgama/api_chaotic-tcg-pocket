import 'dotenv/config';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { AuthModule } from '../auth/auth.module';
import { AuthService } from '../auth/auth.service';
import { UsersModule } from '../users/users.module';
import { PrismaModule } from '../prisma/prisma.module';
import { PrismaService } from '../prisma/prisma.service';
import { DecksModule } from '../decks/decks.module';
import { DecksService } from '../decks/decks.service';
import { DeckRatingsModule } from '../deck-ratings/deck-ratings.module';
import { DeckRatingsService } from '../deck-ratings/deck-ratings.service';
import { CommunityModule } from './community.module';
import { CommunityService } from './community.service';
import {
  DEFAULT_PAGE_SIZE,
  MAX_PAGE_SIZE,
} from '../common/query-params';

/**
 * These run against the live database, because the community listing is a
 * query over the decks and the ratings that exist.
 */
jest.setTimeout(120_000);

describe('The community listing', () => {
  let community: CommunityService;
  let decks: DecksService;
  let ratings: DeckRatingsService;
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
      imports: [
        PrismaModule,
        UsersModule,
        AuthModule,
        DecksModule,
        DeckRatingsModule,
        CommunityModule,
      ],
    }).compile();

    community = moduleRef.get(CommunityService);
    decks = moduleRef.get(DecksService);
    ratings = moduleRef.get(DeckRatingsService);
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

  const publicDeck = async (ownerId: string, name: string, format = 'six-vs-six') =>
    decks.create(ownerId, { name, format, visibility: 'public' });

  // --- 7.1 the listing ------------------------------------------------------

  describe('the listing', () => {
    it('applies the default page size and reports the total', async () => {
      const owner = await user('comunidade-pagina');
      await publicDeck(owner.id, 'Para a listagem');

      const result = await community.list({});
      expect(result.meta.page).toBe(1);
      expect(result.meta.pageSize).toBe(DEFAULT_PAGE_SIZE);
      expect(result.meta.total).toBeGreaterThan(0);
      expect(result.meta.totalPages).toBe(
        Math.max(1, Math.ceil(result.meta.total / DEFAULT_PAGE_SIZE)),
      );
      expect(result.data.length).toBeLessThanOrEqual(DEFAULT_PAGE_SIZE);
    });

    it('refuses a page size above the maximum, naming the parameter', async () => {
      await expect(
        community.list({ pageSize: MAX_PAGE_SIZE + 1 }),
      ).rejects.toThrow(BadRequestException);
    });

    it('returns an empty page past the end, not an error', async () => {
      const result = await community.list({ page: 9999, pageSize: 20 });
      expect(result.data).toEqual([]);
      expect(result.meta.total).toBeGreaterThan(0);
    });

    it('searches by a fragment of the name, whatever the case', async () => {
      const owner = await user('comunidade-busca');
      await publicDeck(owner.id, 'Baralho Unico Para Buscar');

      const lower = await community.list({ query: 'unico para buscar' });
      const upper = await community.list({ query: 'UNICO PARA BUSCAR' });
      expect(lower.meta.total).toBe(1);
      expect(upper.meta.total).toBe(1);
      expect(lower.data[0].name).toBe('Baralho Unico Para Buscar');
    });

    it('filters by the format of the deck', async () => {
      const owner = await user('comunidade-formato');
      const three = await publicDeck(owner.id, 'Tres Contra Tres', 'three-vs-three');
      await publicDeck(owner.id, 'Seis Contra Seis', 'six-vs-six');

      const result = await community.list({ format: 'three-vs-three' });
      expect(result.data.map((d) => d.id)).toContain(three.id);
      expect(result.data.every((d) => d.format.slug === 'three-vs-three')).toBe(true);
    });

    it('refuses a format the system does not know', async () => {
      await expect(
        community.list({ format: 'nao-existe' }),
      ).rejects.toThrow(BadRequestException);
    });

    it('refuses an ordering the system does not know', async () => {
      await expect(
        community.list({ orderBy: 'aleatorio' }),
      ).rejects.toThrow(BadRequestException);
    });

    it('carries the summary of each deck and never its composition', async () => {
      const owner = await user('comunidade-resumo');
      const deck = await publicDeck(owner.id, 'Com Composicao');

      const creature = await prisma.card.findFirst({
        where: { cardType: { slug: 'creature' } },
        select: { id: true },
      });
      await decks.replaceComposition(deck.id, owner.id, {
        cards: [{ cardId: creature!.id, quantity: 1 }],
      });

      const result = await community.list({ query: 'Com Composicao' });
      const listed = result.data.find((d) => d.id === deck.id)!;

      expect(listed.name).toBe('Com Composicao');
      expect(listed.owner).toHaveProperty('username');
      expect(listed.format.slug).toBe('six-vs-six');
      expect(listed.visibility).toBe('public');
      expect(listed.cardCount).toBe(1);
      expect(listed.rating).toHaveProperty('average');
      expect(listed.rating).toHaveProperty('count');
      // No composition in a listing.
      expect(listed).not.toHaveProperty('cards');
    });

    it('never shows a private deck, whatever the search or the filter', async () => {
      const owner = await user('comunidade-privado');
      const secret = await decks.create(owner.id, {
        name: 'Baralho Secreto Para a Comunidade',
        format: 'six-vs-six',
        visibility: 'private',
      });

      const all = await community.list({});
      expect(all.data.map((d) => d.id)).not.toContain(secret.id);

      const searched = await community.list({ query: 'Secreto Para a Comunidade' });
      expect(searched.data.map((d) => d.id)).not.toContain(secret.id);
      expect(searched.meta.total).toBe(0);

      const filtered = await community.list({ format: 'six-vs-six' });
      expect(filtered.data.map((d) => d.id)).not.toContain(secret.id);
    });
  });

  // --- the orderings --------------------------------------------------------

  describe('the orderings', () => {
    it('orders by the average rating, the highest first, and the unrated last', async () => {
      const owner = await user('ordem-media-dono');
      const rater = await user('ordem-media-avaliador');

      const low = await publicDeck(owner.id, 'Media Baixa');
      const high = await publicDeck(owner.id, 'Media Alta');
      const none = await publicDeck(owner.id, 'Media Nenhuma');

      await ratings.rate(low.id, rater.id, { score: 2 });
      await ratings.rate(high.id, rater.id, { score: 5 });

      const result = await community.list({ orderBy: 'rating' });
      const ids = result.data.map((d) => d.id);

      expect(ids.indexOf(high.id)).toBeLessThan(ids.indexOf(low.id));
      expect(ids.indexOf(low.id)).toBeLessThan(ids.indexOf(none.id));
    });

    it('orders by the number of ratings, the most rated first', async () => {
      const owner = await user('ordem-contagem-dono');
      const first = await user('ordem-contagem-um');
      const second = await user('ordem-contagem-dois');

      const many = await publicDeck(owner.id, 'Muitas Avaliacoes');
      const few = await publicDeck(owner.id, 'Poucas Avaliacoes');

      // Two raters for one deck and one for the other.
      await ratings.rate(many.id, first.id, { score: 4 });
      await ratings.rate(many.id, second.id, { score: 5 });
      await ratings.rate(few.id, first.id, { score: 4 });

      const result = await community.list({ orderBy: 'ratings' });
      const ids = result.data.map((d) => d.id);

      expect(ids.indexOf(many.id)).toBeLessThan(ids.indexOf(few.id));
    });

    it('orders by the creation date, the most recent first', async () => {
      const owner = await user('ordem-data-dono');
      const older = await publicDeck(owner.id, 'Mais Antigo');
      const newer = await publicDeck(owner.id, 'Mais Recent');

      const result = await community.list({ orderBy: 'created' });
      const ids = result.data.map((d) => d.id);

      expect(ids.indexOf(newer.id)).toBeLessThan(ids.indexOf(older.id));
    });
  });

  // --- 7.2 the detail -------------------------------------------------------

  describe('the detail', () => {
    it('returns a public deck with its composition and its owner', async () => {
      const owner = await user('detalhe-dono');
      const deck = await publicDeck(owner.id, 'Detalhe Publico');

      const creature = await prisma.card.findFirst({
        where: { cardType: { slug: 'creature' } },
        select: { id: true },
      });
      await decks.replaceComposition(deck.id, owner.id, {
        cards: [{ cardId: creature!.id, quantity: 1 }],
      });

      const result = await community.findOne(deck.id);
      expect(result.id).toBe(deck.id);
      expect(result.owner.username).toBeTruthy();
      expect(result.cards).toHaveLength(1);
      expect(result.cards[0].card.name).toBeTruthy();
      expect(result.cards[0].quantity).toBe(1);
    });

    it('reports a private deck as not found, with nothing that says it exists', async () => {
      const owner = await user('detalhe-privado');
      const secret = await decks.create(owner.id, {
        name: 'Detalhe Secreto',
        format: 'six-vs-six',
        visibility: 'private',
      });

      await expect(community.findOne(secret.id)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('reports a deck that does not exist as not found', async () => {
      await expect(
        community.findOne('00000000-0000-0000-0000-000000000000'),
      ).rejects.toThrow(NotFoundException);
    });
  });
});
