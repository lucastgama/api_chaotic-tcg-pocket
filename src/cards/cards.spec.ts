import 'dotenv/config';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { CardsModule } from './cards.module';
import { CardsService } from './cards.service';
import { PrismaModule } from '../prisma/prisma.module';
import { PrismaService } from '../prisma/prisma.service';

/**
 * These run against the live database, because the filters are only meaningful
 * over the imported catalogue. `npm run db:import` must have been run first.
 */
describe('Cards API', () => {
  let service: CardsService;
  let prisma: PrismaService;

  beforeAll(async () => {
    const moduleRef: TestingModule = await Test.createTestingModule({
      imports: [PrismaModule, CardsModule],
    }).compile();
    service = moduleRef.get(CardsService);
    prisma = moduleRef.get(PrismaService, { strict: false });
    await prisma.$connect();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  // --- 3.1 smoke ------------------------------------------------------------

  it('reaches the service and the live database', async () => {
    const result = await service.list({});
    expect(result.meta.total).toBeGreaterThan(0);
    expect(result.data.length).toBeGreaterThan(0);
  });

  // --- 3.2 pagination -------------------------------------------------------

  describe('pagination', () => {
    it('applies a default page size', async () => {
      const result = await service.list({});
      expect(result.data).toHaveLength(20);
      expect(result.meta).toMatchObject({ page: 1, pageSize: 20 });
    });

    it('counts CARDS, not editions', async () => {
      const result = await service.list({ pageSize: 1 });
      const cardCount = await prisma.card.count();
      const printCount = await prisma.print.count();
      expect(result.meta.total).toBe(cardCount);
      expect(result.meta.total).not.toBe(printCount);
    });

    it('rejects a page size above the maximum, naming the parameter', async () => {
      await expect(service.list({ pageSize: 101 })).rejects.toThrow(
        /pageSize.*must not exceed 100/,
      );
    });

    it('returns an empty success for a page past the end', async () => {
      const result = await service.list({ page: 9999, pageSize: 20 });
      expect(result.data).toEqual([]);
      expect(result.meta.total).toBeGreaterThan(0);
      expect(result.meta.totalPages).toBeGreaterThan(0);
    });
  });

  // --- 3.3 stable sort ------------------------------------------------------

  it('paginates without repeating or skipping a card across page boundaries', async () => {
    const size = 50;
    const first = await service.list({ page: 1, pageSize: size });
    const second = await service.list({ page: 2, pageSize: size });

    const firstIds = first.data.map((c) => c.id);
    const secondIds = second.data.map((c) => c.id);

    expect(firstIds).toHaveLength(size);
    expect(secondIds).toHaveLength(size);
    // No card appears in both pages.
    expect(firstIds.filter((id) => secondIds.includes(id))).toEqual([]);
    // And nothing is skipped between them.
    const combined = await service.list({ page: 1, pageSize: size * 2 });
    expect([...firstIds, ...secondIds]).toEqual(combined.data.map((c) => c.id));
  });

  // --- 3.4 name filter ------------------------------------------------------

  describe('name filter', () => {
    it('matches a fragment', async () => {
      const result = await service.list({ name: 'Torrent' });
      expect(result.meta.total).toBeGreaterThan(0);
      expect(result.data.every((c) => /torrent/i.test(c.name))).toBe(true);
    });

    it('matches a differently-cased fragment', async () => {
      const lower = await service.list({ name: 'torrent' });
      const upper = await service.list({ name: 'TORRENT' });
      const mixed = await service.list({ name: 'ToRrEnT' });
      expect(upper.meta.total).toBe(lower.meta.total);
      expect(mixed.meta.total).toBe(lower.meta.total);
    });
  });

  // --- 3.5 type, rarity and set filters ------------------------------------

  describe('type, rarity and set filters', () => {
    it('filters by type', async () => {
      const result = await service.list({ type: 'creature' });
      expect(result.meta.total).toBeGreaterThan(0);
      expect(result.data.every((c) => c.cardType.slug === 'creature')).toBe(true);
    });

    it('filters by rarity through the prints of a card', async () => {
      const result = await service.list({ rarity: 'super-rare' });
      expect(result.meta.total).toBeGreaterThan(0);
      expect(
        result.data.every((c) => c.prints.some((p) => p.rarity?.slug === 'super-rare')),
      ).toBe(true);
    });

    it('filters by set through the prints of a card', async () => {
      const result = await service.list({ set: 'DOP' });
      expect(result.meta.total).toBeGreaterThan(0);
      expect(result.data.every((c) => c.prints.some((p) => p.set?.code === 'DOP'))).toBe(
        true,
      );
    });

    it('returns a card with editions in several sets exactly once', async () => {
      const reprint = await prisma.print.findMany({
        where: { setId: { not: null } },
        select: {
          cardId: true,
          set: { select: { code: true } },
          card: { select: { name: true } },
        },
      });
      const byCard = new Map<string, Set<string>>();
      for (const p of reprint) {
        if (!byCard.has(p.cardId)) byCard.set(p.cardId, new Set());
        byCard.get(p.cardId)!.add(p.set!.code);
      }
      const multi = [...byCard.entries()].find(([, sets]) => sets.size > 1)!;
      const cardId = multi[0];
      const cardName = reprint.find((p) => p.cardId === cardId)!.card.name;

      const result = await service.list({ name: cardName });
      const matches = result.data.filter((c) => c.name === cardName);
      expect(matches).toHaveLength(1);

      // And one of its sets alone also returns it once.
      const oneSet = [...multi[1]][0];
      const single = await service.list({ name: cardName, set: oneSet });
      expect(single.data.filter((c) => c.name === cardName)).toHaveLength(1);
    });

    it('narrows further when filters are combined', async () => {
      const wide = await service.list({ set: 'PE1' });
      const narrow = await service.list({ set: 'PE1', rarity: 'super-rare', type: 'creature' });
      expect(narrow.meta.total).toBeGreaterThan(0);
      expect(narrow.meta.total).toBeLessThan(wide.meta.total);
    });

    it('returns an empty success when nothing matches', async () => {
      const result = await service.list({ name: 'zzzznotacardname' });
      expect(result.data).toEqual([]);
      expect(result.meta.total).toBe(0);
    });

    it('rejects an unknown vocabulary value', async () => {
      await expect(service.list({ type: 'nope' })).rejects.toThrow(BadRequestException);
      await expect(service.list({ rarity: 'nope' })).rejects.toThrow(BadRequestException);
      await expect(service.list({ set: 'NOPE' })).rejects.toThrow(BadRequestException);
    });
  });

  // --- 3.6 tribe filter -----------------------------------------------------

  it('finds both a creature and a Mugic of the same tribe', async () => {
    const tribe = await prisma.tribe.findUnique({ where: { slug: 'overworld' } });
    const creature = await prisma.creatureProfile.findFirst({
      where: { tribeId: tribe!.id },
      select: { card: { select: { name: true, cardType: { select: { slug: true } } } } },
    });
    const mugic = await prisma.mugicProfile.findFirst({
      where: { tribeId: tribe!.id },
      select: { card: { select: { name: true, cardType: { select: { slug: true } } } } },
    });

    // The tribe is large, so the check spans every page rather than only the
    // first one.
    const names: string[] = [];
    const first = await service.list({ tribe: 'overworld', pageSize: 100 });
    names.push(...first.data.map((c) => c.name));
    for (let page = 2; page <= first.meta.totalPages; page++) {
      const next = await service.list({ tribe: 'overworld', pageSize: 100, page });
      names.push(...next.data.map((c) => c.name));
    }

    expect(names).toContain(creature!.card.name);
    expect(names).toContain(mugic!.card.name);
    expect(creature!.card.cardType.slug).toBe('creature');
    expect(mugic!.card.cardType.slug).toBe('mugic');
  });

  // --- 3.7 GET /cards/:id ---------------------------------------------------

  describe('findOne', () => {
    it('returns a card with its editions', async () => {
      const card = await prisma.card.findFirst({
        where: { prints: { some: {} } },
        select: { id: true, name: true },
      });
      const result = await service.findOne(card!.id);
      expect(result.id).toBe(card!.id);
      expect(result.name).toBe(card!.name);
      expect(result.prints.length).toBeGreaterThan(0);
    });

    it('returns both editions of a reprinted card, with their distinct sets', async () => {
      // Find a card that really was reprinted: exactly two prints.
      const rows = await prisma.$queryRaw<{ cardId: string }[]>`
        SELECT "cardId" FROM "print" GROUP BY "cardId" HAVING count(*) = 2 LIMIT 1`;
      expect(rows).toHaveLength(1);

      const result = await service.findOne(rows[0].cardId);
      expect(result.prints).toHaveLength(2);
      const sets = result.prints.map((p) => p.set?.code);
      // Distinct sets. The collector number may legitimately repeat: a reprint
      // can carry the same number within a different set.
      expect(new Set(sets).size).toBe(2);
      expect(result.prints.every((p) => p.collectorNumber !== null)).toBe(true);
    });

    it('returns not-found for an unknown identifier', async () => {
      await expect(
        service.findOne('00000000-0000-0000-0000-000000000000'),
      ).rejects.toThrow(NotFoundException);
    });
  });

  // --- 3.8 response shaping -------------------------------------------------

  it('excludes import-internal columns from the response body', async () => {
    const list = await service.list({ pageSize: 5 });
    const body = JSON.stringify(list);
    expect(body).not.toContain('fingerprint');
    expect(body).not.toContain('normalizedName');
    expect(body).not.toContain('sourceKey');

    const one = await service.findOne(list.data[0].id);
    const single = JSON.stringify(one);
    expect(single).not.toContain('fingerprint');
    expect(single).not.toContain('normalizedName');
    expect(single).not.toContain('sourceKey');
  });

  it('includes type-relevant attributes and resolved display values', async () => {
    const creature = await service.list({ type: 'creature', pageSize: 1 });
    expect(creature.data[0].creatureProfile).not.toBeNull();
    expect(creature.data[0].creatureProfile!.tribe).toHaveProperty('slug');

    const attack = await service.list({ type: 'attack', pageSize: 1 });
    expect(attack.data[0].attackProfile).not.toBeNull();
  });

  // --- 3.9 parameter validation --------------------------------------------

  describe('parameter validation', () => {
    it('rejects a non-numeric page, naming the parameter', async () => {
      await expect(service.list({ page: 'abc' })).rejects.toThrow(/'page'/);
    });

    it('rejects a non-positive page size, naming the parameter', async () => {
      await expect(service.list({ pageSize: 0 })).rejects.toThrow(/'pageSize'/);
      await expect(service.list({ pageSize: -5 })).rejects.toThrow(/'pageSize'/);
    });

    it('rejects a non-positive page, naming the parameter', async () => {
      await expect(service.list({ page: 0 })).rejects.toThrow(/'page'/);
    });

    it('rejects a playable value other than true or false', async () => {
      await expect(service.list({ playable: 'yes' })).rejects.toThrow(/'playable'/);
    });
  });

  // --- playable cards ------------------------------------------------------

  describe('playable filter', () => {
    it('keeps concept and prototype cards in the catalogue, marked as not playable', async () => {
      const all = await service.list({ name: '(Unused)', pageSize: 100 });
      expect(all.data.length).toBeGreaterThan(0);
      expect(all.data.every((c) => c.isPlayable === false)).toBe(true);
    });

    it('returns only playable cards with playable=true', async () => {
      const playable = await service.list({ playable: 'true', pageSize: 100 });
      expect(playable.data.every((c) => c.isPlayable)).toBe(true);
      expect(playable.data.some((c) => c.name.startsWith('(Unused)'))).toBe(false);
    });

    it('splits the catalogue exactly between playable and not playable', async () => {
      const [all, yes, no] = await Promise.all([
        service.list({}),
        service.list({ playable: 'true' }),
        service.list({ playable: 'false' }),
      ]);
      expect(yes.meta.total + no.meta.total).toBe(all.meta.total);
      expect(no.meta.total).toBeGreaterThan(0);
    });
  });
});
