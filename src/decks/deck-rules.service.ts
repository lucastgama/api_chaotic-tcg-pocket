import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { isPlayable } from '../common/card-legality';
import type { CompositionEntry } from './dto/decks.dto';

/**
 * The rules of a format, and the evaluation of a composition against them.
 *
 * The limits are data, read from `deck_format_rule`, so a corrected limit is
 * an edit to the seed and a re-run (design D4). This service only reads them
 * and applies them.
 */

/** What the evaluation needs to know about one card of the catalogue. */
export interface CardForRules {
  id: string;
  name: string;
  cardType: { slug: string; name: string };
  creatureProfile: { mugicCounters: number | null; tribe: { slug: string } | null } | null;
  attackProfile: { buildPoints: number | null } | null;
  battlegearProfile: {
    isLoyal: boolean;
    loyalTribe: { slug: string; name: string } | null;
  } | null;
  prints: { set: { code: string } | null }[];
}

export interface FormatRules {
  format: { id: string; slug: string; name: string };
  maxCreatures: number;
  maxBattlegear: number;
  maxAttacks: number;
  maxBuildPoints: number;
  maxCopiesPerCard: number;
  maxLocations: number;
  permittedCardTypes: string[];
}

@Injectable()
export class DeckRulesService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Reads the rules of a format.
   *
   * A format the system does not know is refused by name, and a format
   * without rules is refused too: a deck cannot be checked against limits
   * that do not exist.
   */
  async rulesOf(formatSlug: string): Promise<FormatRules> {
    const format = await this.prisma.deckFormat.findUnique({
      where: { slug: formatSlug },
      include: {
        rule: true,
        permittedCardTypes: { include: { cardType: true } },
      },
    });

    if (!format) {
      throw new BadRequestException(
        `Field 'format' must be one of the known formats, and '${formatSlug}' is not one`,
      );
    }
    if (!format.rule) {
      throw new BadRequestException(
        `The format '${format.slug}' has no rules to check a deck against`,
      );
    }

    return {
      format: { id: format.id, slug: format.slug, name: format.name },
      maxCreatures: format.rule.maxCreatures,
      maxBattlegear: format.rule.maxBattlegear,
      maxAttacks: format.rule.maxAttacks,
      maxBuildPoints: format.rule.maxBuildPoints,
      maxCopiesPerCard: format.rule.maxCopiesPerCard,
      maxLocations: format.rule.maxLocations,
      permittedCardTypes: format.permittedCardTypes.map((t) => t.cardType.slug),
    };
  }

  /**
   * The cards of a composition, fetched in one query.
   *
   * A composition holds a few dozen entries at most; fetching them one at a
   * time would be a round trip per card, multiplied by every request that
   * writes a composition (design D15).
   */
  async fetchCards(
    entries: CompositionEntry[],
  ): Promise<Map<string, CardForRules>> {
    const ids = [...new Set(entries.map((entry) => entry.cardId))];
    const cards = await this.prisma.card.findMany({
      where: { id: { in: ids } },
      select: {
        id: true,
        name: true,
        cardType: { select: { slug: true, name: true } },
        creatureProfile: {
          select: { mugicCounters: true, tribe: { select: { slug: true } } },
        },
        attackProfile: { select: { buildPoints: true } },
        battlegearProfile: {
          select: { isLoyal: true, loyalTribe: { select: { slug: true, name: true } } },
        },
        prints: { select: { set: { select: { code: true } } } },
      },
    });

    return new Map(cards.map((card) => [card.id, card as CardForRules]));
  }

  /**
   * Evaluates a composition against the rules of a format.
   *
   * The whole composition is checked before anything is written, so a
   * rejected composition leaves the deck exactly as it was (design D14).
   *
   * Every count is over **copies**: a deck with two copies of a creature
   * holds two creatures, and two copies of an attack spend its build points
   * twice.
   */
  evaluate(
    rules: FormatRules,
    entries: CompositionEntry[],
    cards: Map<string, CardForRules>,
  ): void {
    this.checkCardsExist(entries, cards);
    this.checkPlayable(entries, cards);
    this.checkPermittedTypes(rules, entries, cards);
    this.checkCopiesPerCard(rules, entries, cards);
    this.checkCounts(rules, entries, cards);
    this.checkBuildPoints(rules, entries, cards);
    this.checkMugic(rules, entries, cards);
    this.checkLoyalBattlegear(entries, cards);
  }

  /** Every entry has to name a card the catalogue holds. */
  private checkCardsExist(
    entries: CompositionEntry[],
    cards: Map<string, CardForRules>,
  ): void {
    for (const entry of entries) {
      if (!cards.has(entry.cardId)) {
        throw new BadRequestException(
          `The card '${entry.cardId}' is not in the catalogue`,
        );
      }
    }
  }

  /**
   * Concept and prototype cards were never released: they are shown in the
   * catalogue but are not valid in a deck.
   */
  private checkPlayable(
    entries: CompositionEntry[],
    cards: Map<string, CardForRules>,
  ): void {
    for (const entry of entries) {
      const card = cards.get(entry.cardId)!;
      if (!isPlayable(card)) {
        throw new BadRequestException(
          `The card '${card.name}' was never officially released and cannot be used in a deck`,
        );
      }
    }
  }

  /** Every card type in the composition has to be one the format permits. */
  private checkPermittedTypes(
    rules: FormatRules,
    entries: CompositionEntry[],
    cards: Map<string, CardForRules>,
  ): void {
    for (const entry of entries) {
      const card = cards.get(entry.cardId)!;
      if (!rules.permittedCardTypes.includes(card.cardType.slug)) {
        throw new BadRequestException(
          `The format '${rules.format.slug}' does not permit the card type '${card.cardType.slug}', and the card '${card.name}' is one`,
        );
      }
    }
  }

  /** No card may be held in more copies than the format permits. */
  private checkCopiesPerCard(
    rules: FormatRules,
    entries: CompositionEntry[],
    cards: Map<string, CardForRules>,
  ): void {
    for (const entry of entries) {
      if (entry.quantity > rules.maxCopiesPerCard) {
        const card = cards.get(entry.cardId)!;
        throw new BadRequestException(
          `The deck holds ${entry.quantity} copies of '${card.name}', and the format '${rules.format.slug}' permits at most ${rules.maxCopiesPerCard}`,
        );
      }
    }
  }

  /** The number of creatures, of Battlegear, of attacks and of locations stays within the limits. */
  private checkCounts(
    rules: FormatRules,
    entries: CompositionEntry[],
    cards: Map<string, CardForRules>,
  ): void {
    let creatures = 0;
    let battlegear = 0;
    let attacks = 0;
    let locations = 0;

    for (const entry of entries) {
      const card = cards.get(entry.cardId)!;
      switch (card.cardType.slug) {
        case 'creature':
          creatures += entry.quantity;
          break;
        case 'battlegear':
          battlegear += entry.quantity;
          break;
        case 'attack':
          attacks += entry.quantity;
          break;
        case 'location':
          locations += entry.quantity;
          break;
        default:
          break;
      }
    }

    if (creatures > rules.maxCreatures) {
      throw new BadRequestException(
        `The deck holds ${creatures} creatures, and the format '${rules.format.slug}' permits at most ${rules.maxCreatures}`,
      );
    }
    if (attacks > rules.maxAttacks) {
      throw new BadRequestException(
        `The deck holds ${attacks} attacks, and the format '${rules.format.slug}' permits at most ${rules.maxAttacks}`,
      );
    }
    if (battlegear > rules.maxBattlegear) {
      throw new BadRequestException(
        `The deck holds ${battlegear} Battlegear, and the format '${rules.format.slug}' permits at most ${rules.maxBattlegear}`,
      );
    }
    if (locations > rules.maxLocations) {
      throw new BadRequestException(
        `The deck holds ${locations} locations, and the format '${rules.format.slug}' permits at most ${rules.maxLocations}`,
      );
    }
  }

  /**
   * The attacks of the deck do not spend more build points than the format
   * permits.
   *
   * An attack with no build points in the source spends none: the limit is
   * then off by the amount that is missing, which is more permissive than
   * refusing a deck that holds one of the ten such attacks (design D16).
   */
  private checkBuildPoints(
    rules: FormatRules,
    entries: CompositionEntry[],
    cards: Map<string, CardForRules>,
  ): void {
    let total = 0;
    for (const entry of entries) {
      const card = cards.get(entry.cardId)!;
      if (card.cardType.slug !== 'attack') continue;
      total += (card.attackProfile?.buildPoints ?? 0) * entry.quantity;
    }

    if (total > rules.maxBuildPoints) {
      throw new BadRequestException(
        `The attacks of the deck spend ${total} build points, and the format '${rules.format.slug}' permits at most ${rules.maxBuildPoints}`,
      );
    }
  }

  /**
   * The deck holds no more Mugic than its creatures allow.
   *
   * The allowance is the sum of the Mugic counters of every creature copy in
   * the deck; a creature without counters allows nothing (design D7).
   */
  private checkMugic(
    rules: FormatRules,
    entries: CompositionEntry[],
    cards: Map<string, CardForRules>,
  ): void {
    let allowance = 0;
    let mugic = 0;

    for (const entry of entries) {
      const card = cards.get(entry.cardId)!;
      if (card.cardType.slug === 'creature') {
        allowance += (card.creatureProfile?.mugicCounters ?? 0) * entry.quantity;
      } else if (card.cardType.slug === 'mugic') {
        mugic += entry.quantity;
      }
    }

    if (mugic > allowance) {
      throw new BadRequestException(
        `The deck holds ${mugic} Mugic, and its creatures allow at most ${allowance}`,
      );
    }
  }

  /**
   * A Battlegear loyal to a tribe needs a creature of that tribe.
   *
   * The comparison is on the tribe itself: the `generic` tribe is its own
   * tribe and does not stand in for another (design D6).
   */
  private checkLoyalBattlegear(
    entries: CompositionEntry[],
    cards: Map<string, CardForRules>,
  ): void {
    const tribes = new Set<string>();
    for (const entry of entries) {
      const card = cards.get(entry.cardId)!;
      if (card.cardType.slug !== 'creature') continue;
      const tribe = card.creatureProfile?.tribe?.slug;
      if (tribe) tribes.add(tribe);
    }

    for (const entry of entries) {
      const card = cards.get(entry.cardId)!;
      if (card.cardType.slug !== 'battlegear') continue;
      const loyalTribe = card.battlegearProfile?.loyalTribe;
      if (!loyalTribe) continue;
      if (!tribes.has(loyalTribe.slug)) {
        throw new BadRequestException(
          `The Battlegear '${card.name}' is loyal to the tribe '${loyalTribe.name}', and the deck holds no creature of that tribe`,
        );
      }
    }
  }
}
