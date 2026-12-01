import 'dotenv/config';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { BoostersModule } from './boosters.module';
import { BoostersService } from './boosters.service';
import { CardsModule } from '../cards/cards.module';
import { CardsService } from '../cards/cards.service';
import { PrismaModule } from '../prisma/prisma.module';
import { PrismaService } from '../prisma/prisma.service';
import type { BoosterQueryDto } from './dto/boosters-query.dto';
import { NON_OFFICIAL_SET_CODES } from '../common/card-legality';

/**
 * These run against the live database, because a booster's contents only mean
 * something over the imported catalogue. `npm run db:seed` and
 * `npm run db:import` must have been run first.
 */
describe('Boosters API', () => {
  let boosters: BoostersService;
  let cards: CardsService;
  let prisma: PrismaService;

  beforeAll(async () => {
    const moduleRef: TestingModule = await Test.createTestingModule({
      imports: [PrismaModule, CardsModule, BoostersModule],
    }).compile();
    boosters = moduleRef.get(BoostersService);
    cards = moduleRef.get(CardsService);
    prisma = moduleRef.get(PrismaService, { strict: false });
    await prisma.$connect();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  // --- 3.1 smoke ------------------------------------------------------------

  it('reaches the service and the live database', async () => {
    const result = await boosters.list({});
    expect(result.meta.total).toBeGreaterThan(0);
    expect(result.data.length).toBeGreaterThan(0);
  });

  // --- 3.2 listing ----------------------------------------------------------

  describe('listing', () => {
    it('applies a default page size', async () => {
      const result = await boosters.list({});
      expect(result.meta.pageSize).toBe(20);
      expect(result.meta.page).toBe(1);
      // The catalogue holds fewer boosters than the default page size, so the
      // first page holds all of them.
      expect(result.data).toHaveLength(result.meta.total);
    });

    it('honours a requested page size', async () => {
      const result = await boosters.list({ pageSize: 5 });
      expect(result.data).toHaveLength(5);
      expect(result.meta.pageSize).toBe(5);
    });

    it('rejects a page size above the maximum, naming the parameter', async () => {
      await expect(boosters.list({ pageSize: 101 })).rejects.toThrow(
        /pageSize.*must not exceed 100/,
      );
    });

    it('returns an empty success for a page past the end', async () => {
      const result = await boosters.list({ page: 9999, pageSize: 20 });
      expect(result.data).toEqual([]);
      expect(result.meta.total).toBeGreaterThan(0);
    });

    it('lists one booster per official set, each reporting its card count', async () => {
      const all = await boosters.list({ pageSize: 100 });
      const officialSets = await prisma.cardSet.count({
        where: { code: { notIn: [...NON_OFFICIAL_SET_CODES] } },
      });
      expect(all.meta.total).toBe(officialSets);
      expect(all.data.every((b) => b.cardCount > 0)).toBe(true);
      expect(all.data.every((b) => b.set !== null)).toBe(true);
    });

    it('never lists nor opens the booster of a prototype set', async () => {
      const all = await boosters.list({ pageSize: 100 });
      expect(all.data.some((b) => b.set?.code === 'PROTO')).toBe(false);

      // The seed no longer creates it, but a database seeded before still has it.
      const proto = await prisma.booster.findFirst({
        where: { set: { is: { code: 'PROTO' } } },
      });
      if (proto) {
        await expect(boosters.findOne(proto.id, {})).rejects.toThrow(NotFoundException);
      }
    });

    it('searches by a fragment of the code', async () => {
      const result = await boosters.list({ query: 'PE' });
      expect(result.meta.total).toBeGreaterThan(0);
      expect(
        result.data.every(
          (b) =>
            b.code.toLowerCase().includes('pe') ||
            (b.name ?? '').toLowerCase().includes('pe'),
        ),
      ).toBe(true);
    });

    it('searches by a differently-cased fragment', async () => {
      const lower = await boosters.list({ query: 'pe1' });
      const upper = await boosters.list({ query: 'PE1' });
      const mixed = await boosters.list({ query: 'Pe1' });
      expect(upper.meta.total).toBe(lower.meta.total);
      expect(mixed.meta.total).toBe(lower.meta.total);
      expect(lower.meta.total).toBe(1);
    });

    it('filters by set', async () => {
      const result = await boosters.list({ set: 'DOP' });
      expect(result.meta.total).toBe(1);
      expect(result.data[0].set!.code).toBe('DOP');
    });

    it('rejects an unknown set', async () => {
      await expect(boosters.list({ set: 'NOPE' })).rejects.toThrow(BadRequestException);
    });

    it('names each booster after its set', async () => {
      const result = await boosters.list({ set: 'DOP' });
      expect(result.data[0].name).toBe('Dawn of Perim');
      expect(result.data[0].set!.name).toBe('Dawn of Perim');
    });
  });

  // --- 3.3 detail -----------------------------------------------------------

  describe('detail', () => {
    it('returns a booster with the cards it contains', async () => {
      const list = await boosters.list({ pageSize: 1 });
      const booster = list.data[0];

      const detail = await boosters.findOne(booster.id, {});
      expect(detail.id).toBe(booster.id);
      expect(detail.code).toBe(booster.code);
      expect(detail.cardCount).toBe(booster.cardCount);
      expect(detail.cards).toHaveLength(booster.cardCount);
      expect(detail.cards[0].prints[0].set!.code).toBe(booster.set!.code);
    });

    it('returns a card also published in another set once, with only this edition', async () => {
      // A card reprinted in two sets, both of them named, found by its prints.
      const rows = await prisma.$queryRaw<{ cardId: string }[]>`
        SELECT "cardId" FROM "print" WHERE "setId" IS NOT NULL
        GROUP BY "cardId" HAVING count(*) = 2 LIMIT 1`;
      const cardId = rows[0].cardId;

      const card = await prisma.card.findUnique({
        where: { id: cardId },
        select: { name: true, prints: { select: { setId: true } } },
      });
      const setId = card!.prints[0].setId;
      expect(setId).not.toBeNull();

      const booster = await prisma.booster.findFirst({ where: { setId: setId! } });
      expect(booster).toBeDefined();

      const detail = await boosters.findOne(booster!.id, {});
      const matching = detail.cards.filter((c) => c.name === card!.name);

      expect(matching).toHaveLength(1);
      expect(matching[0].prints).toHaveLength(1);
      expect(matching[0].prints[0].set!.code).toBe(
        (await prisma.cardSet.findUnique({ where: { id: setId! } }))!.code,
      );
    });

    it('returns not-found for an unknown identifier', async () => {
      await expect(
        boosters.findOne('00000000-0000-0000-0000-000000000000', {}),
      ).rejects.toThrow(NotFoundException);
    });
  });

  // --- 3.4 card filters -----------------------------------------------------

  describe('card filters inside a booster', () => {
    it('filters the cards by type', async () => {
      const list = await boosters.list({ set: 'DOP' });
      const detail = await boosters.findOne(list.data[0].id, { type: 'creature' });
      expect(detail.cards.length).toBeGreaterThan(0);
      expect(detail.cards.every((c) => c.cardType.slug === 'creature')).toBe(true);
      expect(detail.cards.length).toBeLessThan(detail.cardCount);
    });

    it('filters the cards by rarity, within that booster', async () => {
      const list = await boosters.list({ set: 'DOP' });
      const detail = await boosters.findOne(list.data[0].id, { rarity: 'super-rare' });
      expect(detail.cards.length).toBeGreaterThan(0);
      expect(
        detail.cards.every((c) => c.prints[0].rarity?.slug === 'super-rare'),
      ).toBe(true);
    });

    it('filters the cards by name', async () => {
      const list = await boosters.list({ set: 'DOP' });
      const detail = await boosters.findOne(list.data[0].id, { name: 'torrent' });
      expect(detail.cards.length).toBeGreaterThan(0);
      expect(detail.cards.every((c) => /torrent/i.test(c.name))).toBe(true);
    });

    it('filters the cards by tribe', async () => {
      const list = await boosters.list({ set: 'DOP' });
      const detail = await boosters.findOne(list.data[0].id, { tribe: 'overworld' });
      expect(detail.cards.length).toBeGreaterThan(0);
      expect(
        detail.cards.every(
          (c) =>
            c.creatureProfile?.tribe?.slug === 'overworld' ||
            c.mugicProfile?.tribe?.slug === 'overworld',
        ),
      ).toBe(true);
    });

    it('returns an empty success when a filter matches no card', async () => {
      const list = await boosters.list({ set: 'DOP' });
      const detail = await boosters.findOne(list.data[0].id, {
        name: 'zzzznotacardname',
      });
      expect(detail.cards).toEqual([]);
      expect(detail.cardCount).toBeGreaterThan(0);
    });

    it('gives every card exactly one edition, this booster\'s, under any filter', async () => {
      const list = await boosters.list({ pageSize: 100 });
      const filters: BoosterQueryDto[] = [
        {},
        { type: 'creature' },
        { rarity: 'super-rare' },
        { tribe: 'overworld' },
        { name: 'a' },
        // Another set's code: the cards narrow to those also published there,
        // but they still carry this booster's edition.
        { set: 'PE1' },
        { set: 'DOP' },
        // A combination of the set narrowing and the tribe filter, which are
        // combined differently.
        { set: 'PE1', tribe: 'overworld' },
        { set: 'PE1', rarity: 'super-rare' },
      ];

      for (const booster of list.data) {
        const boosterSet = booster.set!.code;
        for (const filter of filters) {
          const detail = await boosters.findOne(booster.id, filter);
          const wrong = detail.cards.filter(
            (c) => c.prints.length !== 1 || c.prints[0].set!.code !== boosterSet,
          );
          expect({
            booster: booster.code,
            filter: JSON.stringify(filter),
            wrongEditions: wrong.length,
          }).toEqual({
            booster: booster.code,
            filter: JSON.stringify(filter),
            wrongEditions: 0,
          });
        }
      }
    }, 180_000);

    it('narrows to the cards also published in another set, keeping this edition', async () => {
      const list = await boosters.list({ set: 'DOP' });
      const booster = list.data[0];

      const inBoth = await boosters.findOne(booster.id, { set: 'PE1' });
      expect(inBoth.cards.length).toBeGreaterThan(0);
      expect(inBoth.cards.length).toBeLessThan(booster.cardCount);
      expect(
        inBoth.cards.every((c) => c.prints[0].set!.code === booster.set!.code),
      ).toBe(true);

      // And the cards it keeps really are published in that other set too.
      const pe1 = await boosters.findOne(
        (await boosters.list({ set: 'PE1' })).data[0].id,
        {},
      );
      const pe1Ids = new Set(pe1.cards.map((c) => c.id));
      expect(inBoth.cards.every((c) => pe1Ids.has(c.id))).toBe(true);
    }, 60_000);

    it('rejects an unknown vocabulary value', async () => {
      const list = await boosters.list({ set: 'DOP' });
      await expect(
        boosters.findOne(list.data[0].id, { type: 'nope' }),
      ).rejects.toThrow(BadRequestException);
      await expect(
        boosters.findOne(list.data[0].id, { rarity: 'nope' }),
      ).rejects.toThrow(BadRequestException);
      await expect(
        boosters.findOne(list.data[0].id, { tribe: 'nope' }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  // --- 3.5 parity with the card listing ------------------------------------

  it('presents a booster card exactly as the card listing presents it', async () => {
    const list = await boosters.list({ set: 'DOP' });
    const detail = await boosters.findOne(list.data[0].id, {});
    const boosterCard = detail.cards[0];

    const listed = await cards.list({ name: boosterCard.name });
    const listedCard = listed.data.find((c) => c.id === boosterCard.id);
    expect(listedCard).toBeDefined();

    // The same field names.
    expect(Object.keys(boosterCard).sort()).toEqual(Object.keys(listedCard!).sort());

    // The same resolved values, for everything but the editions, which the
    // booster narrows to its own.
    expect(boosterCard.cardType).toEqual(listedCard!.cardType);
    expect(boosterCard.elements).toEqual(listedCard!.elements);
    expect(boosterCard.creatureProfile).toEqual(listedCard!.creatureProfile);
    expect(boosterCard.attackProfile).toEqual(listedCard!.attackProfile);
    expect(boosterCard.ability).toEqual(listedCard!.ability);
    expect(boosterCard.artist).toEqual(listedCard!.artist);

    // And no import-internal column leaks through the booster either.
    const body = JSON.stringify(detail);
    expect(body).not.toContain('fingerprint');
    expect(body).not.toContain('normalizedName');
    expect(body).not.toContain('sourceKey');
  });

  // --- the composition table stays empty ------------------------------------

  it('stores no booster composition', async () => {
    expect(await prisma.boosterCard.count()).toBe(0);
  });
});
