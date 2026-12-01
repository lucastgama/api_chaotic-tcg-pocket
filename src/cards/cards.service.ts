import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import type { Prisma } from '../generated/prisma/client';
import { presentCard } from '../common/card-presenter';
import { playableCardWhere } from '../common/card-legality';
import {
  DEFAULT_PAGE_SIZE,
  MAX_PAGE_SIZE,
  parseCardQuery,
  type CardFilters,
  type CardQueryDto,
} from './dto/cards-query.dto';

@Injectable()
export class CardsService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Rarity and set belong to an EDITION, not to a card (design D6). Filtering by
   * either is therefore an existence check across `print`, which also means a
   * card with editions in two sets is returned once rather than twice.
   */
  async list(rawQuery: CardQueryDto) {
    const query = parseCardQuery(rawQuery);
    const { page, pageSize } = query;
    const where = await this.buildWhere(query);

    const [total, cards] = await this.prisma.$transaction(
      [
        this.prisma.card.count({ where }),
        this.prisma.card.findMany({
          where,
          // Stable across pages: name then id, so two rows can never swap places
          // between requests and repeat or skip a card.
          orderBy: [{ name: 'asc' }, { id: 'asc' }],
          skip: (page - 1) * pageSize,
          take: pageSize,
          include: {
            cardType: true,
            elements: { include: { element: true } },
            costs: { include: { element: true } },
            creatureProfile: { include: { tribe: true } },
            attackProfile: true,
            mugicProfile: { include: { tribe: true } },
            battlegearProfile: { include: { loyalTribe: true } },
            locationProfile: true,
            prints: { include: { set: true, rarity: true } },
          },
        }),
      ],
      // The default two-second wait for a connection is too tight when
      // several processes query the same database at once.
      { maxWait: 15_000, timeout: 30_000 },
    );

    return {
      data: cards.map((c) => presentCard(c)),
      meta: {
        page,
        pageSize,
        total,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
      },
    };
  }

  async findOne(id: string) {
    const card = await this.prisma.card.findUnique({
      where: { id },
      include: {
        cardType: true,
        elements: { include: { element: true } },
        costs: { include: { element: true } },
        creatureProfile: { include: { tribe: true } },
        attackProfile: true,
        mugicProfile: { include: { tribe: true } },
        battlegearProfile: { include: { loyalTribe: true } },
        locationProfile: true,
        prints: { include: { set: true, rarity: true } },
      },
    });
    if (!card) throw new NotFoundException(`Card ${id} not found`);
    return presentCard(card);
  }

  private async buildWhere(query: CardFilters): Promise<Prisma.CardWhereInput> {
    const where: Prisma.CardWhereInput = {};
    const printFilter: Prisma.PrintWhereInput = {};

    if (query.name) {
      where.name = { contains: query.name, mode: 'insensitive' };
    }

    if (query.type) {
      const type = await this.prisma.cardType.findUnique({ where: { slug: query.type } });
      if (!type) throw new BadRequestException(`Unknown card type '${query.type}'`);
      where.cardTypeId = type.id;
    }

    if (query.rarity) {
      const rarity = await this.prisma.rarity.findUnique({
        where: { slug: query.rarity },
      });
      if (!rarity) throw new BadRequestException(`Unknown rarity '${query.rarity}'`);
      printFilter.rarityId = rarity.id;
    }

    if (query.set) {
      const set = await this.prisma.cardSet.findUnique({ where: { code: query.set } });
      if (!set) throw new BadRequestException(`Unknown set '${query.set}'`);
      printFilter.setId = set.id;
    }

    if (Object.keys(printFilter).length > 0) {
      where.prints = { some: printFilter };
    }

    if (query.tribe) {
      const tribe = await this.prisma.tribe.findUnique({ where: { slug: query.tribe } });
      if (!tribe) throw new BadRequestException(`Unknown tribe '${query.tribe}'`);
      where.OR = [
        { creatureProfile: { tribeId: tribe.id } },
        { mugicProfile: { tribeId: tribe.id } },
      ];
    }

    // Kept under AND so it never collides with the other `prints` / `OR` keys.
    if (query.playable === true) {
      where.AND = [playableCardWhere()];
    } else if (query.playable === false) {
      where.AND = [{ NOT: playableCardWhere() }];
    }

    return where;
  }

}

export { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE };