import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { resolvePage } from '../common/query-params';

/**
 * In-app notifications.
 *
 * The only kind today is `deck_rated`: somebody rated one of the user's
 * decks. A notice is keyed by (type, deck, actor), so rating the same deck
 * again refreshes the existing notice instead of adding another one.
 */

export interface PresentedNotification {
  id: string;
  type: 'deck_rated';
  deck: { id: string; name: string };
  actor: { id: string; username: string };
  score: number | null;
  read: boolean;
  /** When the notice last changed: a re-rating moves it back to the top. */
  createdAt: Date;
}

@Injectable()
export class NotificationsService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Records that `actorId` rated `deckId` with `score`.
   *
   * Nothing is written when the owner turned notifications off, or when the
   * actor is the owner (the API already refuses rating one's own deck).
   */
  async deckRated(deckId: string, actorId: string, score: number): Promise<void> {
    const deck = await this.prisma.deck.findUnique({
      where: { id: deckId },
      select: { ownerId: true, owner: { select: { notificationsEnabled: true } } },
    });
    if (!deck || deck.ownerId === actorId || !deck.owner.notificationsEnabled) return;

    await this.prisma.notification.upsert({
      where: { type_deckId_actorId: { type: 'deck_rated', deckId, actorId } },
      create: { type: 'deck_rated', userId: deck.ownerId, deckId, actorId, score },
      // A changed rating is news again: new score, unread.
      update: { score, readAt: null },
    });
  }

  /** A withdrawn rating takes its notice with it. */
  async ratingWithdrawn(deckId: string, actorId: string): Promise<void> {
    await this.prisma.notification.deleteMany({
      where: { type: 'deck_rated', deckId, actorId },
    });
  }

  /** The caller's notices, newest first. */
  async list(userId: string, rawPage: unknown, rawPageSize: unknown) {
    const { page, pageSize } = resolvePage(rawPage, rawPageSize);
    const where = { userId };

    const [total, unread, rows] = await this.prisma.$transaction([
      this.prisma.notification.count({ where }),
      this.prisma.notification.count({ where: { userId, readAt: null } }),
      this.prisma.notification.findMany({
        where,
        orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: {
          deck: { select: { id: true, name: true } },
          actor: { select: { id: true, username: true } },
        },
      }),
    ]);

    return {
      data: rows.map(
        (n): PresentedNotification => ({
          id: n.id,
          type: n.type,
          deck: n.deck,
          actor: n.actor,
          score: n.score,
          read: n.readAt !== null,
          createdAt: n.updatedAt,
        }),
      ),
      meta: {
        page,
        pageSize,
        total,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
        unread,
      },
    };
  }

  async unreadCount(userId: string): Promise<{ unread: number }> {
    return { unread: await this.prisma.notification.count({ where: { userId, readAt: null } }) };
  }

  /**
   * Marks one notice as read. Someone else's notice is not found, the same
   * as a notice that does not exist.
   */
  async markRead(userId: string, id: string): Promise<void> {
    const { count } = await this.prisma.notification.updateMany({
      where: { id, userId, readAt: null },
      data: { readAt: new Date() },
    });
    if (count === 0) {
      const exists = await this.prisma.notification.count({ where: { id, userId } });
      if (!exists) throw new NotFoundException('Notification not found');
    }
  }

  async markAllRead(userId: string): Promise<void> {
    await this.prisma.notification.updateMany({
      where: { userId, readAt: null },
      data: { readAt: new Date() },
    });
  }
}
