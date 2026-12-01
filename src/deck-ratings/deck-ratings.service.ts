import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { parseRating, type RatingDto } from './dto/ratings.dto';

/**
 * The ratings of a deck.
 *
 * The average, the count and the distribution are derived from the rating rows
 * on every read; no counter is kept on the deck, so a number that disagrees
 * with the ratings cannot exist (design D17).
 */

export interface PresentedRating {
  deckId: string;
  /** The average of the scores, or null when nobody rated the deck. */
  average: number | null;
  /** How many ratings the deck has. */
  count: number;
  /** How many ratings carry each score, from one to five. */
  distribution: Record<string, number>;
  /** The score the caller gave, or null when the caller gave none. */
  myRating: number | null;
}

@Injectable()
export class DeckRatingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  /**
   * Rates a deck, or changes the caller's rating of it.
   *
   * A rating is one per user and deck: giving a second one changes the first
   * rather than adding another.
   */
  async rate(deckId: string, callerId: string, raw: RatingDto) {
    const input = parseRating(raw);
    const deck = await this.requireVisible(deckId, callerId);

    if (deck.ownerId === callerId) {
      throw new ForbiddenException('You may not rate your own deck');
    }

    const previous = await this.prisma.deckRating.findUnique({
      where: { userId_deckId: { userId: callerId, deckId } },
      select: { score: true },
    });

    await this.prisma.deckRating.upsert({
      where: { userId_deckId: { userId: callerId, deckId } },
      update: { score: input.score },
      create: { userId: callerId, deckId, score: input.score },
    });

    // Tell the owner about a new rating or a changed score; re-sending the
    // same score is not news.
    if (previous?.score !== input.score) {
      await this.notifications.deckRated(deckId, callerId, input.score);
    }

    return this.read(deckId, callerId);
  }

  /**
   * Reads the score of a deck.
   *
   * The caller's own rating is reported when there is one, and the reading
   * works without a credential: the average, the count and the distribution
   * are not about anybody in particular.
   */
  async read(deckId: string, callerId?: string): Promise<PresentedRating> {
    await this.requireVisible(deckId, callerId);

    // The distribution and the count come from the same aggregation, and the
    // average is derived from it: the rows are the only source.
    const grouped = await this.prisma.deckRating.groupBy({
      by: ['score'],
      where: { deckId },
      _count: { score: true },
    });

    const distribution: Record<string, number> = {};
    let count = 0;
    let weighted = 0;
    for (const row of grouped) {
      const howMany = row._count.score;
      distribution[String(row.score)] = howMany;
      count += howMany;
      weighted += row.score * howMany;
    }

    const mine =
      callerId === undefined
        ? null
        : await this.prisma.deckRating.findUnique({
            where: { userId_deckId: { userId: callerId, deckId } },
            select: { score: true },
          });

    return {
      deckId,
      average:
        count === 0 ? null : Math.round((weighted / count) * 10) / 10,
      count,
      distribution,
      myRating: mine?.score ?? null,
    };
  }

  /**
   * Withdraws the caller's rating.
   *
   * A rating that is not the caller's is not found: the caller may only
   * withdraw their own.
   */
  async withdraw(deckId: string, callerId: string): Promise<void> {
    await this.requireVisible(deckId, callerId);

    const rating = await this.prisma.deckRating.findUnique({
      where: { userId_deckId: { userId: callerId, deckId } },
      select: { id: true },
    });
    if (!rating) {
      throw new NotFoundException('This deck carries no rating of yours');
    }

    await this.prisma.deckRating.delete({ where: { id: rating.id } });
    await this.notifications.ratingWithdrawn(deckId, callerId);
  }

  /**
   * The deck, if the caller may see it.
   *
   * A private deck of another user is not found, the same as a deck that
   * does not exist (design D12): the rating of a private deck is not public
   * either.
   */
  private async requireVisible(deckId: string, callerId?: string) {
    const deck = await this.prisma.deck.findUnique({
      where: { id: deckId },
      select: { id: true, ownerId: true, visibility: true },
    });
    if (!deck) {
      throw new NotFoundException('Deck not found');
    }
    if (deck.ownerId !== callerId && deck.visibility !== 'public') {
      throw new NotFoundException('Deck not found');
    }
    return deck;
  }
}
