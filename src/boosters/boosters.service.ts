import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { presentCard } from '../common/card-presenter';
import {
  NON_OFFICIAL_SET_CODES,
  officialBoosterWhere,
} from '../common/card-legality';
import type { Prisma } from '../generated/prisma/client';
import {
  parseBoosterQuery,
  type BoosterFilters,
  type BoosterQueryDto,
} from './dto/boosters-query.dto';

/**
 * The read-only booster surface.
 *
 * A booster is the product of a set. Its contents are resolved at request
 * time by joining its set to the prints in it — no composition row is ever
 * written, so the catalogue holds no pack contents it cannot attribute to a
 * real card (design D1, D2).
 */
@Injectable()
export class BoostersService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Lists boosters. The listing carries the booster and how many cards it
   * contains, not the cards themselves: the largest set holds 246 cards, so
   * listing every booster with its contents would carry the whole catalogue.
   */
  async list(rawQuery: BoosterQueryDto) {
    const filters = parseBoosterQuery(rawQuery);
    const where = await this.buildBoosterWhere(filters);

    const [total, boosters] = await this.prisma.$transaction(
      [
        this.prisma.booster.count({ where }),
        this.prisma.booster.findMany({
          where,
          // Stable across pages: code then id, so no booster can swap places
          // between requests and repeat or skip.
          orderBy: [{ code: 'asc' }, { id: 'asc' }],
          skip: (filters.page - 1) * filters.pageSize,
          take: filters.pageSize,
          include: {
            set: { include: { _count: { select: { prints: true } } } },
          },
        }),
      ],
      // The default two-second wait for a connection is too tight when
      // several processes query the same database at once.
      { maxWait: 15_000, timeout: 30_000 },
    );

    return {
      data: boosters.map((b) => this.shapeBooster(b)),
      meta: {
        page: filters.page,
        pageSize: filters.pageSize,
        total,
        totalPages: Math.max(1, Math.ceil(total / filters.pageSize)),
      },
    };
  }

  /**
   * Returns one booster with the cards it contains. The cards are presented
   * exactly as the card listing presents them, with only this booster's own
   * edition listed for each of them.
   */
  async findOne(id: string, rawQuery: BoosterQueryDto) {
    const filters = parseBoosterQuery(rawQuery);

    const booster = await this.prisma.booster.findUnique({
      where: { id },
      include: {
        set: { include: { _count: { select: { prints: true } } } },
      },
    });
    if (!booster || NON_OFFICIAL_SET_CODES.includes(booster.set?.code ?? '')) {
      throw new NotFoundException(`Booster ${id} not found`);
    }

    const cards = await this.cardsOf(booster, filters);

    return { ...this.shapeBooster(booster), cards };
  }

  private shapeBooster(booster: any) {
    return {
      id: booster.id,
      code: booster.code,
      // No source provides a display name, so the code is the fallback: a
      // client never receives an empty label (design D3).
      name: booster.name ?? booster.code,
      set: booster.set
        ? { code: booster.set.code, name: booster.set.name }
        : null,
      // The number of prints in the booster's set. Not a count of composition
      // rows — that table is empty by design.
      cardCount: booster.set?._count?.prints ?? 0,
    };
  }

  /**
   * The cards of a booster, resolved by joining its set to the prints in it.
   */
  private async cardsOf(booster: any, filters: BoosterFilters) {
    if (!booster.setId) return [];

    const where = await this.buildCardWhere(filters, booster.setId);

    const cards = await this.prisma.card.findMany({
      where,
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      include: {
        cardType: true,
        elements: { include: { element: true } },
        costs: { include: { element: true } },
        creatureProfile: { include: { tribe: true } },
        attackProfile: true,
        mugicProfile: { include: { tribe: true } },
        battlegearProfile: { include: { loyalTribe: true } },
        locationProfile: true,
        // Only this booster's own edition is loaded for each card.
        prints: {
          where: { setId: booster.setId },
          include: { set: true, rarity: true },
        },
      },
    });

    return cards.map((c) => presentCard(c, { withinSetId: booster.setId }));
  }

  private async buildBoosterWhere(
    filters: BoosterFilters,
  ): Promise<Prisma.BoosterWhereInput> {
    // Prototype sets were never sold: their boosters do not exist for players.
    const where: Prisma.BoosterWhereInput = { AND: [officialBoosterWhere()] };

    if (filters.query) {
      // Matches the code or the name, without regard to case.
      where.OR = [
        { code: { contains: filters.query, mode: 'insensitive' } },
        { name: { contains: filters.query, mode: 'insensitive' } },
      ];
    }

    if (filters.set) {
      const set = await this.prisma.cardSet.findUnique({
        where: { code: filters.set },
      });
      if (!set) throw new BadRequestException(`Unknown set '${filters.set}'`);
      where.setId = set.id;
    }

    return where;
  }

  /**
   * The card filters applied to a booster's contents. They follow the card
   * listing's rules, so a rarity filter considers the edition within this
   * booster rather than the card's rarities across sets.
   */
  private async buildCardWhere(
    filters: BoosterFilters,
    boosterSetId: string,
  ): Promise<Prisma.CardWhereInput> {
    const where: Prisma.CardWhereInput = {};
    const card = filters.card;

    if (card.name) {
      where.name = { contains: card.name, mode: 'insensitive' };
    }

    if (card.type) {
      const type = await this.prisma.cardType.findUnique({
        where: { slug: card.type },
      });
      if (!type) throw new BadRequestException(`Unknown card type '${card.type}'`);
      where.cardTypeId = type.id;
    }

    // The booster's own set is what gives a card its edition, so it is always
    // the set the cards are looked up in.
    const printFilter: Prisma.PrintWhereInput = { setId: boosterSetId };
    if (card.rarity) {
      const rarity = await this.prisma.rarity.findUnique({
        where: { slug: card.rarity },
      });
      if (!rarity) throw new BadRequestException(`Unknown rarity '${card.rarity}'`);
      // The rarity of the edition within this booster.
      printFilter.rarityId = rarity.id;
    }

    where.prints = { some: printFilter };

    if (card.set) {
      const set = await this.prisma.cardSet.findUnique({
        where: { code: card.set },
      });
      if (!set) throw new BadRequestException(`Unknown set '${card.set}'`);
      if (set.id !== boosterSetId) {
        // Narrow to the cards that are also published in that set. A second
        // existence check rather than a different set, so a card still
        // carries this booster's edition.
        where.AND = [{ prints: { some: { setId: set.id } } }];
      }
    }

    if (card.tribe) {
      const tribe = await this.prisma.tribe.findUnique({
        where: { slug: card.tribe },
      });
      if (!tribe) throw new BadRequestException(`Unknown tribe '${card.tribe}'`);
      // Tribe lives on two relations, never on the card.
      where.OR = [
        { creatureProfile: { tribeId: tribe.id } },
        { mugicProfile: { tribeId: tribe.id } },
      ];
    }

    return where;
  }
}
