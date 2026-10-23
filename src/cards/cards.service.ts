import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import type { Prisma } from '../generated/prisma/client';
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

    const [total, cards] = await this.prisma.$transaction([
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
    ]);

    return {
      data: cards.map((c) => this.shape(c)),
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
    return this.shape(card);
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

    return where;
  }

  /**
   * Resolves vocabulary references to display values and drops import-internal
   * columns (fingerprint, normalised name, source key) from the response.
   */
  private shape(c: any) {
    const { normalizedName, fingerprint, ...rest } = c;
    const ref = (r: any) => (r ? { slug: r.slug, name: r.name } : null);

    return {
      id: rest.id,
      code: rest.code,
      name: rest.name,
      cardType: {
        slug: rest.cardType.slug,
        name: rest.cardType.name,
      },
      ability: rest.ability,
      flavorText: rest.flavorText,
      artist: rest.artist,
      exclusive: rest.exclusive,
      isUnique: rest.isUnique,
      isAnimated: rest.isAnimated,
      isActive: rest.isActive,
      elements: rest.elements.map((e: any) => ref(e.element)),
      // Present only for attacks: no cost is not the same as a cost of zero.
      ...(rest.costs.length ? { costs: rest.costs.map((e: any) => ({ element: ref(e.element), amount: e.amount })) } : {}),
      creatureProfile: rest.creatureProfile
        ? {
            tribe: ref(rest.creatureProfile.tribe),
            courage: rest.creatureProfile.courage,
            power: rest.creatureProfile.power,
            wisdom: rest.creatureProfile.wisdom,
            speed: rest.creatureProfile.speed,
            energy: rest.creatureProfile.energy,
            mugicCounters: rest.creatureProfile.mugicCounters,
            gender: rest.creatureProfile.gender,
            isBrainwashed: rest.creatureProfile.isBrainwashed,
            brainwashedEffect: rest.creatureProfile.brainwashedEffect,
            isLoyal: rest.creatureProfile.isLoyal,
            isLegendary: rest.creatureProfile.isLegendary,
          }
        : null,
      attackProfile: rest.attackProfile
        ? { buildPoints: rest.attackProfile.buildPoints, baseDamage: rest.attackProfile.baseDamage }
        : null,
      mugicProfile: rest.mugicProfile
        ? {
            tribe: ref(rest.mugicProfile.tribe),
            cost: rest.mugicProfile.cost,
            costNotes: rest.mugicProfile.costNotes,
          }
        : null,
      battlegearProfile: rest.battlegearProfile
        ? {
            isLoyal: rest.battlegearProfile.isLoyal,
            isLegendary: rest.battlegearProfile.isLegendary,
            loyalTribe: ref(rest.battlegearProfile.loyalTribe),
          }
        : null,
      locationProfile: rest.locationProfile
        ? { initiative: rest.locationProfile.initiative }
        : null,
      prints: rest.prints
        .map((p: any) => ({
          id: p.id,
          collectorNumber: p.collectorNumber,
          sourceCollectorNumber: p.sourceCollectorNumber,
          set: p.set ? { code: p.set.code, name: p.set.name, releaseDate: p.set.releaseDate } : null,
          rarity: p.rarity
            ? {
                slug: p.rarity.slug,
                name: p.rarity.name,
                displayName: p.rarity.displayName,
                colorHex: p.rarity.colorHex,
              }
            : null,
          // The opaque source asset ids are exposed alongside the URLs, so the
          // later S3 migration can map one to the other without a second query.
          imageAssetId: p.imageAssetId,
          thumbAssetId: p.thumbAssetId,
          splashAssetId: p.splashAssetId,
          imageAltAssetId: p.imageAltAssetId,
          imageAlt2AssetId: p.imageAlt2AssetId,
          avatarAssetId: p.avatarAssetId,
          animatedAssetId: p.animatedAssetId,
          imageUrl: p.imageUrl,
          imageFullUrl: p.imageFullUrl,
          imageAvatarUrl: p.imageAvatarUrl,
        }))
        .sort((a: any, b: any) => (a.collectorNumber ?? '').localeCompare(b.collectorNumber ?? '')),
    };
  }
}

export { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE };