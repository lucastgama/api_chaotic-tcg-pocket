import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { Prisma } from '../generated/prisma/client';
import { presentDeck, presentDeckSummary } from '../common/deck-presenter';
import { DECK_SUMMARY, DECK_WITH_COMPOSITION } from '../common/deck-query';
import {
  parseCommunityQuery,
  type CommunityQuery,
  type CommunityQueryDto,
} from './dto/community-query.dto';

/**
 * What the community sees: the decks that were made public.
 *
 * The listing returns the summary of each deck and never its composition,
 * because a deck holds a few dozen cards and a listing is a page of many
 * decks (design D18).
 */
@Injectable()
export class CommunityService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Lists the public decks.
   *
   * Only public decks are ever in the result, whatever the search and the
   * filter.
   */
  async list(rawQuery: CommunityQueryDto) {
    const query = parseCommunityQuery(rawQuery);
    const { page, pageSize } = query;

    const where = await this.buildWhere(query);
    const total = await this.prisma.deck.count({ where });
    const ids = await this.orderedIds(query, where);

    const decks = await this.prisma.deck.findMany({
      where: { id: { in: ids } },
      include: DECK_SUMMARY,
    });

    // The rows come back in the order of the database, so the order the
    // listing asked for is put back.
    const byId = new Map(decks.map((deck) => [deck.id, deck]));
    const ordered = ids
      .map((id) => byId.get(id))
      .filter((deck): deck is NonNullable<typeof deck> => deck !== undefined);

    return {
      data: ordered.map((deck) => presentDeckSummary(deck)),
      meta: {
        page,
        pageSize,
        total,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
      },
    };
  }

  /**
   * Reads one public deck with its composition and its owner.
   *
   * A private deck is not found, the same as a deck that does not exist, so
   * that its existence stays hidden.
   */
  async findOne(id: string) {
    const deck = await this.prisma.deck.findUnique({
      where: { id },
      include: DECK_WITH_COMPOSITION,
    });

    if (!deck || deck.visibility !== 'public') {
      throw new NotFoundException('Deck not found');
    }

    return presentDeck(deck);
  }

  /**
   * The decks that match the search and the filter.
   *
   * A format the system does not know is refused by name, rather than
   * silently returning an unfiltered list.
   */
  private async buildWhere(query: CommunityQuery): Promise<Prisma.DeckWhereInput> {
    const where: Prisma.DeckWhereInput = { visibility: 'public' };

    if (query.query !== undefined) {
      where.name = { contains: query.query, mode: 'insensitive' };
    }

    if (query.format !== undefined) {
      const format = await this.prisma.deckFormat.findUnique({
        where: { slug: query.format },
        select: { id: true },
      });
      if (!format) {
        throw new BadRequestException(
          `Query parameter 'format' must be one of the known formats, and '${query.format}' is not one`,
        );
      }
      where.formatId = format.id;
    }

    return where;
  }

  /**
   * The identifiers of the page, in the order the listing asked for.
   */
  private async orderedIds(
    query: CommunityQuery,
    where: Prisma.DeckWhereInput,
  ): Promise<string[]> {
    const skip = (query.page - 1) * query.pageSize;

    if (query.orderBy === 'rating') {
      return this.idsByAverageRating(query, where, skip);
    }

    const orderBy: Prisma.DeckOrderByWithRelationInput[] =
      query.orderBy === 'ratings'
        ? [
            { ratings: { _count: 'desc' } },
            { createdAt: 'desc' },
            { id: 'asc' },
          ]
        : [{ createdAt: 'desc' }, { id: 'asc' }];

    const rows = await this.prisma.deck.findMany({
      where,
      orderBy,
      skip,
      take: query.pageSize,
      select: { id: true },
    });
    return rows.map((row) => row.id);
  }

  /**
   * The identifiers of the page, ordered by the average of the ratings.
   *
   * Prisma cannot order by the average of a relation — only by its count — so
   * the order comes from a query that joins the ratings. The average is still
   * derived from the rows; nothing is stored.
   *
   * The decks with no rating come last: a deck nobody rated has no average to
   * compare.
   */
  private async idsByAverageRating(
    query: CommunityQuery,
    where: Prisma.DeckWhereInput,
    skip: number,
  ): Promise<string[]> {
    const conditions: Prisma.Sql[] = [Prisma.sql`d.visibility = 'public'`];

    const name = where.name as
      | { contains: string; mode?: 'insensitive' }
      | undefined;
    if (name?.contains !== undefined) {
      conditions.push(Prisma.sql`d.name ILIKE ${`%${name.contains}%`}`);
    }
    if (typeof where.formatId === 'string') {
      conditions.push(Prisma.sql`d."formatId" = ${where.formatId}::uuid`);
    }

    const rows = await this.prisma.$queryRaw<{ id: string }[]>(Prisma.sql`
      SELECT d.id
      FROM "deck" d
      LEFT JOIN "deck_rating" r ON r."deckId" = d.id
      WHERE ${Prisma.join(conditions, ' AND ')}
      GROUP BY d.id
      ORDER BY AVG(r.score) DESC NULLS LAST, d."createdAt" DESC, d.id ASC
      LIMIT ${query.pageSize} OFFSET ${skip}
    `);

    return rows.map((row) => row.id);
  }
}
