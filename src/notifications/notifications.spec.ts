import 'dotenv/config';
import { NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { AuthModule } from '../auth/auth.module';
import { UsersModule } from '../users/users.module';
import { PrismaModule } from '../prisma/prisma.module';
import { PrismaService } from '../prisma/prisma.service';
import { DeckRatingsModule } from '../deck-ratings/deck-ratings.module';
import { DeckRatingsService } from '../deck-ratings/deck-ratings.service';
import { NotificationsModule } from './notifications.module';
import { NotificationsService } from './notifications.service';

/** Runs against the live database, like the other suites. */
describe('Notifications', () => {
  let prisma: PrismaService;
  let ratings: DeckRatingsService;
  let notifications: NotificationsService;

  // A prefix unique to this file: the suites run in parallel on one database.
  const run = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const nameOf = (what: string) => `notif-${run}-${what}`;

  beforeAll(async () => {
    // The guards need the JWT service, which the auth module provides.
    process.env.JWT_SECRET = process.env.JWT_SECRET ?? 'test-secret-for-the-suite';
    const moduleRef: TestingModule = await Test.createTestingModule({
      imports: [PrismaModule, UsersModule, AuthModule, NotificationsModule, DeckRatingsModule],
    }).compile();
    prisma = moduleRef.get(PrismaService, { strict: false });
    ratings = moduleRef.get(DeckRatingsService);
    notifications = moduleRef.get(NotificationsService);
    await prisma.$connect();
  });

  afterAll(async () => {
    await prisma.user.deleteMany({
      where: { usernameNormalized: { startsWith: `notif-${run}-` } },
    });
    await prisma.$disconnect();
  });

  const user = (what: string, notificationsEnabled = true) => {
    const username = nameOf(what);
    return prisma.user.create({
      data: {
        username,
        usernameNormalized: username,
        email: `${username}@example.com`,
        emailNormalized: `${username}@example.com`,
        passwordHash: 'x',
        notificationsEnabled,
      },
    });
  };

  const publicDeck = async (ownerId: string) => {
    const format = await prisma.deckFormat.findFirstOrThrow();
    return prisma.deck.create({
      data: { name: 'Deck notificado', formatId: format.id, ownerId, visibility: 'public' },
    });
  };

  it('tells the owner when somebody rates their deck', async () => {
    const owner = await user('dono');
    const rater = await user('avaliador');
    const deck = await publicDeck(owner.id);

    await ratings.rate(deck.id, rater.id, { score: 4 });

    const list = await notifications.list(owner.id, undefined, undefined);
    expect(list.meta.unread).toBe(1);
    expect(list.data).toHaveLength(1);
    expect(list.data[0]).toMatchObject({
      type: 'deck_rated',
      deck: { id: deck.id, name: 'Deck notificado' },
      actor: { id: rater.id, username: rater.username },
      score: 4,
      read: false,
    });
    // The rater is not notified of their own action.
    expect((await notifications.unreadCount(rater.id)).unread).toBe(0);
  });

  it('refreshes the same notice when the score changes, and ignores a repeated score', async () => {
    const owner = await user('dono-troca');
    const rater = await user('avaliador-troca');
    const deck = await publicDeck(owner.id);

    await ratings.rate(deck.id, rater.id, { score: 2 });
    await notifications.markAllRead(owner.id);

    // Same score again: not news, stays read.
    await ratings.rate(deck.id, rater.id, { score: 2 });
    expect((await notifications.unreadCount(owner.id)).unread).toBe(0);

    // New score: the one notice becomes unread with the new score.
    await ratings.rate(deck.id, rater.id, { score: 5 });
    const list = await notifications.list(owner.id, undefined, undefined);
    expect(list.data).toHaveLength(1);
    expect(list.data[0]).toMatchObject({ score: 5, read: false });
  });

  it('writes nothing when the owner turned notifications off', async () => {
    const owner = await user('dono-off', false);
    const rater = await user('avaliador-off');
    const deck = await publicDeck(owner.id);

    await ratings.rate(deck.id, rater.id, { score: 3 });

    expect((await notifications.list(owner.id, undefined, undefined)).data).toEqual([]);
  });

  it('removes the notice when the rating is withdrawn', async () => {
    const owner = await user('dono-retira');
    const rater = await user('avaliador-retira');
    const deck = await publicDeck(owner.id);

    await ratings.rate(deck.id, rater.id, { score: 1 });
    await ratings.withdraw(deck.id, rater.id);

    expect((await notifications.list(owner.id, undefined, undefined)).data).toEqual([]);
  });

  it('marks one notice as read, and never somebody else’s', async () => {
    const owner = await user('dono-lida');
    const rater = await user('avaliador-lida');
    const deck = await publicDeck(owner.id);
    await ratings.rate(deck.id, rater.id, { score: 4 });
    const [notice] = (await notifications.list(owner.id, undefined, undefined)).data;

    await expect(notifications.markRead(rater.id, notice.id)).rejects.toThrow(NotFoundException);

    await notifications.markRead(owner.id, notice.id);
    expect((await notifications.unreadCount(owner.id)).unread).toBe(0);
  });
});
