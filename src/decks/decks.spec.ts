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
import { UsersService } from '../users/users.service';
import { PrismaModule } from '../prisma/prisma.module';
import { PrismaService } from '../prisma/prisma.service';
import { DecksModule } from './decks.module';
import { DecksService, MAX_DECKS_PER_USER } from './decks.service';
import { DeckRulesService } from './deck-rules.service';
import { playableCardWhere } from '../common/card-legality';

/**
 * These run against the live database, because the rules of a format and the
 * catalogue of cards are both facts about the database.
 *
 * Every user this file creates carries a name of its own, so the suite can be
 * run again over a database that already holds its rows.
 */
jest.setTimeout(120_000);

describe('Decks API', () => {
  let decks: DecksService;
  let rules: DeckRulesService;
  let auth: AuthService;
  let users: UsersService;
  let prisma: PrismaService;

  // The prefix has to be unique to this file. The suites run in parallel
  // against the same database and each one deletes its own users at the end,
  // so two files that shared a prefix would delete each other's users.
  const run = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const nameOf = (what: string) => `teste-${run}-${what}`;

  /** The users this suite works with. */
  const made = new Map<string, { id: string; token: string }>();

  beforeAll(async () => {
    process.env.JWT_SECRET = process.env.JWT_SECRET ?? 'test-secret-for-the-suite';
    process.env.AUTH_THROTTLE_LIMIT = '10000';

    const moduleRef: TestingModule = await Test.createTestingModule({
      imports: [PrismaModule, UsersModule, AuthModule, DecksModule],
    }).compile();

    decks = moduleRef.get(DecksService);
    rules = moduleRef.get(DeckRulesService);
    auth = moduleRef.get(AuthService);
    users = moduleRef.get(UsersService);
    prisma = moduleRef.get(PrismaService, { strict: false });
    await prisma.$connect();
  });

  afterAll(async () => {
    await prisma.user.deleteMany({
      where: { usernameNormalized: { startsWith: `teste-${run}-` } },
    });
    await prisma.$disconnect();
  });

  /** Registers a user of its own, or reuses the one already registered. */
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

  /** Creates a deck for a user. */
  const createDeck = async (
    ownerId: string,
    overrides: Record<string, unknown> = {},
  ) =>
    decks.create(ownerId, {
      name: 'Um baralho',
      format: 'six-vs-six',
      visibility: 'private',
      ...overrides,
    });

  // --- cards taken from the catalogue ---------------------------------------

  /** Distinct cards of a type, in a stable order. */
  const cardsOfType = async (slug: string, count: number) => {
    const rows = await prisma.card.findMany({
      where: { ...playableCardWhere(), cardType: { slug } },
      select: { id: true },
      orderBy: { id: 'asc' },
      take: count,
    });
    expect(rows).toHaveLength(count);
    return rows.map((r) => r.id);
  };

  /** Attacks with a known build-point cost. */
  const attacksWithCost = async (count: number) => {
    const rows = await prisma.card.findMany({
      where: { ...playableCardWhere(),
        cardType: { slug: 'attack' },
        attackProfile: { buildPoints: { gt: 0 } },
      },
      select: { id: true, attackProfile: { select: { buildPoints: true } } },
      orderBy: { id: 'asc' },
      take: count,
    });
    expect(rows).toHaveLength(count);
    return rows.map((r) => ({
      cardId: r.id,
      cost: r.attackProfile!.buildPoints!,
    }));
  };

  /** A creature of each of two different tribes. */
  const creaturesOfTwoTribes = async () => {
    const rows = await prisma.card.findMany({
      where: { ...playableCardWhere(), cardType: { slug: 'creature' } },
      select: {
        id: true,
        creatureProfile: {
          select: { mugicCounters: true, tribe: { select: { slug: true } } },
        },
      },
    });
    const byTribe = new Map<string, (typeof rows)[number]>();
    for (const row of rows) {
      const tribe = row.creatureProfile?.tribe?.slug;
      if (!tribe || byTribe.has(tribe)) continue;
      byTribe.set(tribe, row);
    }
    const tribes = [...byTribe.keys()];
    expect(tribes.length).toBeGreaterThanOrEqual(2);
    return { first: byTribe.get(tribes[0])!, second: byTribe.get(tribes[1])! };
  };

  // --- 4.1 creation ----------------------------------------------------------

  describe('creation', () => {
    it('creates the deck for the caller and ignores an owner in the body', async () => {
      const owner = await user('criacao-dono');
      const deck = await createDeck(owner.id, {
        ownerId: '00000000-0000-0000-0000-000000000000',
      });

      expect(deck.id).toBeTruthy();
      expect(deck.name).toBe('Um baralho');
      expect(deck.owner.id).toBe(owner.id);
      expect(deck.format.slug).toBe('six-vs-six');
      expect(deck.visibility).toBe('private');
      expect(deck.cards).toEqual([]);
    });

    it('refuses an unknown format and an unknown visibility', async () => {
      const owner = await user('criacao-formato');
      await expect(createDeck(owner.id, { format: 'nao-existe' })).rejects.toThrow(
        BadRequestException,
      );
      await expect(
        createDeck(owner.id, { visibility: 'secreto' }),
      ).rejects.toThrow(BadRequestException);
    });

    it('refuses a missing name, naming the field', async () => {
      const owner = await user('criacao-nome');
      await expect(
        decks.create(owner.id, { format: 'six-vs-six' } as never),
      ).rejects.toThrow(/'name'/);
    });

    it('holds the limit of five decks, and refuses the sixth', async () => {
      const owner = await user('limite-cinco');

      // Four decks, then a fifth.
      for (let i = 0; i < MAX_DECKS_PER_USER - 1; i++) {
        await createDeck(owner.id, { name: `Baralho ${i}` });
      }
      const fifth = await createDeck(owner.id, { name: 'O quinto' });
      expect(fifth.id).toBeTruthy();

      const before = await prisma.deck.count({ where: { ownerId: owner.id } });
      expect(before).toBe(MAX_DECKS_PER_USER);

      await expect(createDeck(owner.id, { name: 'O sexto' })).rejects.toThrow(
        BadRequestException,
      );

      const after = await prisma.deck.count({ where: { ownerId: owner.id } });
      expect(after).toBe(MAX_DECKS_PER_USER);
      // And the counter did not drift.
      const record = await prisma.user.findUnique({ where: { id: owner.id } });
      expect(record!.deckCount).toBe(MAX_DECKS_PER_USER);
    });

    it('holds the limit when two creations arrive at once', async () => {
      const owner = await user('limite-concorrencia');
      for (let i = 0; i < MAX_DECKS_PER_USER - 1; i++) {
        await createDeck(owner.id, { name: `Baralho ${i}` });
      }
      const results = await Promise.allSettled([
        createDeck(owner.id, { name: 'Simultaneo A' }),
        createDeck(owner.id, { name: 'Simultaneo B' }),
      ]);

      const created = results.filter((r) => r.status === 'fulfilled').length;
      expect(created).toBe(1);

      const count = await prisma.deck.count({ where: { ownerId: owner.id } });
      expect(count).toBe(MAX_DECKS_PER_USER);
      const record = await prisma.user.findUnique({ where: { id: owner.id } });
      expect(record!.deckCount).toBe(MAX_DECKS_PER_USER);
    });

    it('lowers the counter when a deck is deleted, so the user may build again', async () => {
      const owner = await user('limite-apos-eliminar');
      const created: { id: string }[] = [];
      for (let i = 0; i < MAX_DECKS_PER_USER; i++) {
        created.push(await createDeck(owner.id, { name: `Baralho ${i}` }));
      }
      await expect(createDeck(owner.id)).rejects.toThrow(BadRequestException);

      await decks.remove(created[0].id, owner.id);

      const record = await prisma.user.findUnique({ where: { id: owner.id } });
      expect(record!.deckCount).toBe(MAX_DECKS_PER_USER - 1);
      // And a new deck fits again.
      await expect(createDeck(owner.id)).resolves.toBeTruthy();
    });
  });

  // --- 4.2 reading -----------------------------------------------------------

  describe('reading', () => {
    it('gives the owner their own private deck', async () => {
      const owner = await user('leitura-dono');
      const deck = await createDeck(owner.id);
      const read = await decks.findOne(deck.id, owner.id);
      expect(read.id).toBe(deck.id);
    });

    it('gives anybody a public deck', async () => {
      const owner = await user('leitura-publico');
      const other = await user('leitura-outro');
      const deck = await createDeck(owner.id, { visibility: 'public' });

      const read = await decks.findOne(deck.id, other.id);
      expect(read.id).toBe(deck.id);
    });

    it('answers not found for a private deck of another user', async () => {
      const owner = await user('leitura-privado');
      const other = await user('leitura-estranho');
      const deck = await createDeck(owner.id, { visibility: 'private' });

      await expect(decks.findOne(deck.id, other.id)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('answers not found for a deck that does not exist', async () => {
      const owner = await user('leitura-inexistente');
      await expect(
        decks.findOne('00000000-0000-0000-0000-000000000000', owner.id),
      ).rejects.toThrow(NotFoundException);
    });

    it('lists the decks of the caller and no deck of anybody else', async () => {
      const owner = await user('lista-dono');
      const other = await user('lista-outro');
      const mine = await createDeck(owner.id);
      await createDeck(other.id);

      const listed = await users.listDecks(owner.id);
      expect(listed.map((d) => d.id)).toContain(mine.id);
      expect(listed.every((d) => d.ownerId === owner.id)).toBe(true);
    });
  });

  // --- 4.3 changing and deleting --------------------------------------------

  describe('changing and deleting', () => {
    it('lets the owner rename a deck and change its visibility', async () => {
      const owner = await user('mudar');
      const deck = await createDeck(owner.id);

      const renamed = await decks.update(deck.id, owner.id, { name: 'Novo nome' });
      expect(renamed.name).toBe('Novo nome');

      const shown = await decks.update(deck.id, owner.id, { visibility: 'public' });
      expect(shown.visibility).toBe('public');
    });

    it('refuses a change from anybody but the owner', async () => {
      const owner = await user('mudar-dono');
      const other = await user('mudar-outro');
      const deck = await createDeck(owner.id, { visibility: 'public' });

      await expect(
        decks.update(deck.id, other.id, { name: 'Intruso' }),
      ).rejects.toThrow(ForbiddenException);

      // And a private deck of somebody else is not even found.
      const privateDeck = await createDeck(owner.id, {
        visibility: 'private',
        name: 'Privado',
      });
      await expect(
        decks.update(privateDeck.id, other.id, { name: 'Intruso' }),
      ).rejects.toThrow(NotFoundException);
    });

    it('refuses a change of format while the composition breaks the new format', async () => {
      const owner = await user('mudar-formato');
      const deck = await createDeck(owner.id, { format: 'six-vs-six' });

      const creatures = await cardsOfType('creature', 2);
      await decks.replaceComposition(deck.id, owner.id, {
        cards: creatures.map((cardId) => ({ cardId, quantity: 1 })),
      });

      // One-versus-one allows a single creature, and the deck holds two.
      await expect(
        decks.update(deck.id, owner.id, { format: 'one-vs-one' }),
      ).rejects.toThrow(BadRequestException);

      const read = await decks.findOne(deck.id, owner.id);
      expect(read.format.slug).toBe('six-vs-six');
    });

    it('accepts a change of format the composition satisfies', async () => {
      const owner = await user('mudar-formato-ok');
      const deck = await createDeck(owner.id, { format: 'six-vs-six' });

      const creatures = await cardsOfType('creature', 1);
      await decks.replaceComposition(deck.id, owner.id, {
        cards: creatures.map((cardId) => ({ cardId, quantity: 1 })),
      });

      const changed = await decks.update(deck.id, owner.id, { format: 'one-vs-one' });
      expect(changed.format.slug).toBe('one-vs-one');
    });

    it('deletes the deck with its composition, and leaves the catalogue alone', async () => {
      const owner = await user('eliminar');
      const deck = await createDeck(owner.id);

      const creatures = await cardsOfType('creature', 1);
      await decks.replaceComposition(deck.id, owner.id, {
        cards: creatures.map((cardId) => ({ cardId, quantity: 1 })),
      });

      const cardsBefore = await prisma.card.count();
      const printsBefore = await prisma.print.count();

      await decks.remove(deck.id, owner.id);

      await expect(decks.findOne(deck.id, owner.id)).rejects.toThrow(
        NotFoundException,
      );
      expect(await prisma.deckCard.count({ where: { deckId: deck.id } })).toBe(0);
      expect(await prisma.card.count()).toBe(cardsBefore);
      expect(await prisma.print.count()).toBe(printsBefore);
    });

    it('refuses a deletion from anybody but the owner', async () => {
      const owner = await user('eliminar-dono');
      const other = await user('eliminar-outro');
      const deck = await createDeck(owner.id, { visibility: 'public' });

      await expect(decks.remove(deck.id, other.id)).rejects.toThrow(
        ForbiddenException,
      );
      expect(await prisma.deck.count({ where: { id: deck.id } })).toBe(1);
    });
  });

  // --- 5.1 the limits, at and past their boundary ---------------------------

  describe('the limits of a format', () => {
    it('accepts a composition with exactly as many creatures as the format permits', async () => {
      const owner = await user('limite-criaturas');
      const deck = await createDeck(owner.id, { format: 'six-vs-six' });
      const creatures = await cardsOfType('creature', 6);

      await expect(
        decks.replaceComposition(deck.id, owner.id, {
          cards: creatures.map((cardId) => ({ cardId, quantity: 1 })),
        }),
      ).resolves.toBeTruthy();
    });

    it('refuses one creature past the limit', async () => {
      const owner = await user('limite-criaturas-fora');
      const deck = await createDeck(owner.id, { format: 'six-vs-six' });
      const creatures = await cardsOfType('creature', 7);

      await expect(
        decks.replaceComposition(deck.id, owner.id, {
          cards: creatures.map((cardId) => ({ cardId, quantity: 1 })),
        }),
      ).rejects.toThrow(/creatures/);
    });

    it('counts the copies, not the entries', async () => {
      const owner = await user('limite-criaturas-copias');
      const deck = await createDeck(owner.id, { format: 'six-vs-six' });
      const creatures = await cardsOfType('creature', 4);

      // Four entries of two copies each is eight creatures, over the limit of
      // six, even though there are only four entries.
      await expect(
        decks.replaceComposition(deck.id, owner.id, {
          cards: creatures.map((cardId) => ({ cardId, quantity: 2 })),
        }),
      ).rejects.toThrow(/creatures/);
    });

    it('accepts exactly as many attacks as the format permits, and refuses one more', async () => {
      const owner = await user('limite-ataques');
      const deck = await createDeck(owner.id, { format: 'six-vs-six' });

      // Twenty attacks whose build points stay within twenty.
      const pool = await attacksWithCost(40);
      const cheapest = pool
        .slice()
        .sort((a, b) => a.cost - b.cost)
        .slice(0, 20);
      const spent = cheapest.reduce((sum, a) => sum + a.cost, 0);
      expect(spent).toBeLessThanOrEqual(20);

      await expect(
        decks.replaceComposition(deck.id, owner.id, {
          cards: cheapest.map((a) => ({ cardId: a.cardId, quantity: 1 })),
        }),
      ).resolves.toBeTruthy();

      // A twenty-first attack is refused.
      const more = await attacksWithCost(21);
      const cheapestMore = more
        .slice()
        .sort((a, b) => a.cost - b.cost)
        .slice(0, 21);

      await expect(
        decks.replaceComposition(deck.id, owner.id, {
          cards: cheapestMore.map((a) => ({ cardId: a.cardId, quantity: 1 })),
        }),
      ).rejects.toThrow(/attacks/);
    });

    it('accepts exactly as many Battlegear as the format permits, and refuses one more', async () => {
      const owner = await user('limite-battlegear');
      const deck = await createDeck(owner.id, { format: 'six-vs-six' });

      // Battlegear that is loyal to no tribe, so that the tribe rule does not
      // get in the way of the count.
      const gear = await prisma.card.findMany({
        where: { ...playableCardWhere(),
          cardType: { slug: 'battlegear' },
          battlegearProfile: { loyalTribeId: null },
        },
        select: { id: true },
        orderBy: { id: 'asc' },
        take: 7,
      });
      expect(gear).toHaveLength(7);

      await expect(
        decks.replaceComposition(deck.id, owner.id, {
          cards: gear.slice(0, 6).map((row) => ({ cardId: row.id, quantity: 1 })),
        }),
      ).resolves.toBeTruthy();

      await expect(
        decks.replaceComposition(deck.id, owner.id, {
          cards: gear.map((row) => ({ cardId: row.id, quantity: 1 })),
        }),
      ).rejects.toThrow(/Battlegear/);
    });

    it('accepts a total of exactly twenty build points, and refuses twenty-one', async () => {
      const owner = await user('limite-pontos');
      const deck = await createDeck(owner.id, { format: 'six-vs-six' });

      const attacks = await attacksWithCost(30);
      // Pick attacks whose cost adds up to exactly twenty.
      const chosen: typeof attacks = [];
      let total = 0;
      for (const attack of attacks) {
        if (total + attack.cost > 20) continue;
        chosen.push(attack);
        total += attack.cost;
        if (total === 20) break;
      }
      expect(total).toBe(20);

      await expect(
        decks.replaceComposition(deck.id, owner.id, {
          cards: chosen.map((a) => ({ cardId: a.cardId, quantity: 1 })),
        }),
      ).resolves.toBeTruthy();

      // One more point is refused.
      const extra = attacks.find(
        (a) => !chosen.some((c) => c.cardId === a.cardId),
      )!;
      await expect(
        decks.replaceComposition(deck.id, owner.id, {
          cards: [
            ...chosen.map((a) => ({ cardId: a.cardId, quantity: 1 })),
            { cardId: extra.cardId, quantity: 1 },
          ],
        }),
      ).rejects.toThrow(/build points/);
    });

    it('accepts two copies of a card, and refuses three', async () => {
      const owner = await user('limite-copias');
      const deck = await createDeck(owner.id, { format: 'six-vs-six' });
      const attacks = await attacksWithCost(1);

      await expect(
        decks.replaceComposition(deck.id, owner.id, {
          cards: [{ cardId: attacks[0].cardId, quantity: 2 }],
        }),
      ).resolves.toBeTruthy();

      await expect(
        decks.replaceComposition(deck.id, owner.id, {
          cards: [{ cardId: attacks[0].cardId, quantity: 3 }],
        }),
      ).rejects.toThrow(/copies/);
    });

    it('accepts exactly ten locations, and refuses eleven', async () => {
      const owner = await user('limite-locais');
      const deck = await createDeck(owner.id, { format: 'six-vs-six' });
      const locations = await cardsOfType('location', 11);

      await expect(
        decks.replaceComposition(deck.id, owner.id, {
          cards: locations.slice(0, 10).map((cardId) => ({ cardId, quantity: 1 })),
        }),
      ).resolves.toBeTruthy();

      await expect(
        decks.replaceComposition(deck.id, owner.id, {
          cards: locations.map((cardId) => ({ cardId, quantity: 1 })),
        }),
      ).rejects.toThrow(/locations/);
    });
  });

  // --- 5.2 the loyal Battlegear ----------------------------------------------

  describe('the loyal Battlegear', () => {
    it('refuses a loyal Battlegear without a creature of its tribe', async () => {
      const owner = await user('battlegear-leal');
      const deck = await createDeck(owner.id);

      const loyal = await prisma.battlegearProfile.findFirst({
        where: { card: playableCardWhere(), loyalTribeId: { not: null } },
        select: { cardId: true, loyalTribe: { select: { slug: true } } },
      });
      expect(loyal).not.toBeNull();

      // A creature of a tribe that is not the one the Battlegear is loyal to.
      const { first, second } = await creaturesOfTwoTribes();
      const other =
        first.creatureProfile!.tribe!.slug === loyal!.loyalTribe!.slug
          ? second
          : first;
      expect(other.creatureProfile!.tribe!.slug).not.toBe(
        loyal!.loyalTribe!.slug,
      );

      await expect(
        decks.replaceComposition(deck.id, owner.id, {
          cards: [{ cardId: other.id, quantity: 1 }, { cardId: loyal!.cardId, quantity: 1 }],
        }),
      ).rejects.toThrow(/loyal/);
    });

    it('accepts a loyal Battlegear with a creature of its tribe', async () => {
      const owner = await user('battlegear-leal-ok');
      const deck = await createDeck(owner.id);

      const loyal = await prisma.battlegearProfile.findFirst({
        where: { card: playableCardWhere(), loyalTribeId: { not: null } },
        select: { cardId: true, loyalTribe: { select: { slug: true } } },
      });

      const creature = await prisma.card.findFirst({
        where: { ...playableCardWhere(),
          cardType: { slug: 'creature' },
          creatureProfile: { tribe: { slug: loyal!.loyalTribe!.slug } },
        },
        select: { id: true },
      });
      expect(creature).not.toBeNull();

      await expect(
        decks.replaceComposition(deck.id, owner.id, {
          cards: [
            { cardId: creature!.id, quantity: 1 },
            { cardId: loyal!.cardId, quantity: 1 },
          ],
        }),
      ).resolves.toBeTruthy();
    });
  });

  // --- 5.3 the composition ---------------------------------------------------

  describe('cards that were never released', () => {
    it('refuses an "(Unused)" concept card, leaving the composition unchanged', async () => {
      const owner = await user('carta-unused');
      const deck = await createDeck(owner.id);
      const unused = await prisma.card.findFirst({
        where: { name: { startsWith: '(Unused)' } },
        select: { id: true },
      });
      expect(unused).not.toBeNull();

      await expect(
        decks.replaceComposition(deck.id, owner.id, {
          cards: [{ cardId: unused!.id, quantity: 1 }],
        }),
      ).rejects.toThrow(/never officially released/);
      expect(await prisma.deckCard.count({ where: { deckId: deck.id } })).toBe(0);
    });

    it('refuses a card whose only editions are in the PROTO set', async () => {
      const owner = await user('carta-proto');
      const deck = await createDeck(owner.id);
      const proto = await prisma.card.findFirst({
        where: {
          prints: { some: { set: { is: { code: 'PROTO' } } } },
          NOT: playableCardWhere(),
        },
        select: { id: true },
      });
      expect(proto).not.toBeNull();

      await expect(
        decks.replaceComposition(deck.id, owner.id, {
          cards: [{ cardId: proto!.id, quantity: 1 }],
        }),
      ).rejects.toThrow(/never officially released/);
    });
  });

  describe('the composition', () => {
    it('replaces the whole composition', async () => {
      const owner = await user('composicao-substituir');
      const deck = await createDeck(owner.id);

      const creatures = await cardsOfType('creature', 2);
      await decks.replaceComposition(deck.id, owner.id, {
        cards: creatures.map((cardId) => ({ cardId, quantity: 1 })),
      });

      const attacks = await attacksWithCost(1);
      const replaced = await decks.replaceComposition(deck.id, owner.id, {
        cards: [{ cardId: attacks[0].cardId, quantity: 2 }],
      });

      expect(replaced.cards).toHaveLength(1);
      expect(replaced.cards[0].card.id).toBe(attacks[0].cardId);
      expect(replaced.cards[0].quantity).toBe(2);
    });

    it('accepts an empty composition', async () => {
      const owner = await user('composicao-vazia');
      const deck = await createDeck(owner.id);

      const creatures = await cardsOfType('creature', 1);
      await decks.replaceComposition(deck.id, owner.id, {
        cards: creatures.map((cardId) => ({ cardId, quantity: 1 })),
      });

      const emptied = await decks.replaceComposition(deck.id, owner.id, {
        cards: [],
      });
      expect(emptied.cards).toEqual([]);
    });

    it('refuses a card the catalogue does not hold', async () => {
      const owner = await user('composicao-carta-fantasma');
      const deck = await createDeck(owner.id);

      await expect(
        decks.replaceComposition(deck.id, owner.id, {
          cards: [{ cardId: '00000000-0000-0000-0000-000000000000', quantity: 1 }],
        }),
      ).rejects.toThrow(/not in the catalogue/);
    });

    it('refuses two entries for the same card', async () => {
      const owner = await user('composicao-duplicada');
      const deck = await createDeck(owner.id);
      const attacks = await attacksWithCost(1);

      await expect(
        decks.replaceComposition(deck.id, owner.id, {
          cards: [
            { cardId: attacks[0].cardId, quantity: 1 },
            { cardId: attacks[0].cardId, quantity: 1 },
          ],
        }),
      ).rejects.toThrow(/more than one entry/);
    });

    it('refuses a composition from anybody but the owner', async () => {
      const owner = await user('composicao-dono');
      const other = await user('composicao-outro');
      const deck = await createDeck(owner.id, { visibility: 'public' });

      const attacks = await attacksWithCost(1);
      await expect(
        decks.replaceComposition(deck.id, other.id, {
          cards: [{ cardId: attacks[0].cardId, quantity: 1 }],
        }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('leaves the previous composition exactly as it was when one is refused', async () => {
      const owner = await user('composicao-intacta');
      const deck = await createDeck(owner.id);

      const creatures = await cardsOfType('creature', 2);
      const accepted = await decks.replaceComposition(deck.id, owner.id, {
        cards: creatures.map((cardId) => ({ cardId, quantity: 1 })),
      });

      await expect(
        decks.replaceComposition(deck.id, owner.id, {
          cards: [{ cardId: '00000000-0000-0000-0000-000000000000', quantity: 1 }],
        }),
      ).rejects.toThrow(BadRequestException);

      const read = await decks.findOne(deck.id, owner.id);
      expect(read.cards.map((c) => c.card.id)).toEqual(
        accepted.cards.map((c) => c.card.id),
      );
      expect(read.cards.map((c) => c.quantity)).toEqual(
        accepted.cards.map((c) => c.quantity),
      );
    });
  });

  // --- 5.4 the Mugic allowance ----------------------------------------------

  describe('the Mugic allowance', () => {
    it('accepts no more Mugic than the creatures allow', async () => {
      const owner = await user('mugic-dentro');
      const deck = await createDeck(owner.id);

      // A creature with three counters allows three Mugic.
      const creature = await prisma.card.findFirst({
        where: { ...playableCardWhere(),
          cardType: { slug: 'creature' },
          creatureProfile: { mugicCounters: { gt: 0 } },
        },
        select: { id: true, creatureProfile: { select: { mugicCounters: true } } },
        orderBy: { creatureProfile: { mugicCounters: 'desc' } },
      });
      const allowance = creature!.creatureProfile!.mugicCounters!;
      const mugic = await cardsOfType('mugic', allowance);

      await expect(
        decks.replaceComposition(deck.id, owner.id, {
          cards: [
            { cardId: creature!.id, quantity: 1 },
            ...mugic.map((cardId) => ({ cardId, quantity: 1 })),
          ],
        }),
      ).resolves.toBeTruthy();
    });

    it('refuses more Mugic than the creatures allow', async () => {
      const owner = await user('mugic-fora');
      const deck = await createDeck(owner.id);

      const creature = await prisma.card.findFirst({
        where: { ...playableCardWhere(),
          cardType: { slug: 'creature' },
          creatureProfile: { mugicCounters: { gt: 0 } },
        },
        select: { id: true, creatureProfile: { select: { mugicCounters: true } } },
        orderBy: { creatureProfile: { mugicCounters: 'desc' } },
      });
      const allowance = creature!.creatureProfile!.mugicCounters!;
      const mugic = await cardsOfType('mugic', allowance + 1);

      await expect(
        decks.replaceComposition(deck.id, owner.id, {
          cards: [
            { cardId: creature!.id, quantity: 1 },
            ...mugic.map((cardId) => ({ cardId, quantity: 1 })),
          ],
        }),
      ).rejects.toThrow(/Mugic/);
    });

    it('refuses Mugic in a deck with no creatures', async () => {
      const owner = await user('mugic-sem-criaturas');
      const deck = await createDeck(owner.id);
      const mugic = await cardsOfType('mugic', 1);

      await expect(
        decks.replaceComposition(deck.id, owner.id, {
          cards: mugic.map((cardId) => ({ cardId, quantity: 1 })),
        }),
      ).rejects.toThrow(/Mugic/);
    });
  });

  // --- 5.5 the rules of a format are read from the database ------------------

  describe('the rules of a format', () => {
    it('reads the limits of each format from the seeded rule row', async () => {
      for (const [slug, creatures] of [
        ['six-vs-six', 6],
        ['three-vs-three', 3],
        ['one-vs-one', 1],
      ] as const) {
        const formatRules = await rules.rulesOf(slug);
        expect(formatRules.maxCreatures).toBe(creatures);
        expect(formatRules.maxBattlegear).toBe(creatures);
        expect(formatRules.maxAttacks).toBe(20);
        expect(formatRules.maxBuildPoints).toBe(20);
        expect(formatRules.maxCopiesPerCard).toBe(2);
        expect(formatRules.maxLocations).toBe(10);
        expect(formatRules.permittedCardTypes.sort()).toEqual([
          'attack',
          'battlegear',
          'creature',
          'location',
          'mugic',
        ]);
      }
    });

    it('refuses a format the system does not know', async () => {
      await expect(rules.rulesOf('nao-existe')).rejects.toThrow(BadRequestException);
    });
  });

  // --- 5.6 the cards of a deck ----------------------------------------------

  describe('the cards of a deck', () => {
    it('presents them like any other card, without import-internal columns', async () => {
      const owner = await user('cartas-do-deck');
      const deck = await createDeck(owner.id);

      const creature = await prisma.card.findFirst({
        where: { ...playableCardWhere(), cardType: { slug: 'creature' } },
        select: { id: true },
      });
      await decks.replaceComposition(deck.id, owner.id, {
        cards: [{ cardId: creature!.id, quantity: 1 }],
      });

      const read = await decks.findOne(deck.id, owner.id);
      const card = read.cards[0].card;

      expect(card.cardType.slug).toBe('creature');
      expect(card.creatureProfile).not.toBeNull();
      expect(card.creatureProfile!.tribe).toHaveProperty('slug');
      expect(card.prints.length).toBeGreaterThan(0);
      expect(card.prints[0]).toHaveProperty('imageUrl');

      const body = JSON.stringify(read);
      expect(body).not.toContain('fingerprint');
      expect(body).not.toContain('normalizedName');
      expect(body).not.toContain('sourceKey');
    });
  });
});
