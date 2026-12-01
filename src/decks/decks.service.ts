import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { presentDeck, presentDeckSummary } from '../common/deck-presenter';
import { DECK_WITH_COMPOSITION } from '../common/deck-query';
import { DeckRulesService } from './deck-rules.service';
import {
  parseComposition,
  parseCreateDeck,
  parseUpdateDeck,
  type CompositionEntry,
  type CreateDeckDto,
  type UpdateDeckDto,
} from './dto/decks.dto';

/**
 * How many decks one user may own.
 *
 * The counter on the user row is the mechanism that enforces this, not a
 * cache of it (design D13).
 */
export const MAX_DECKS_PER_USER = 5;

@Injectable()
export class DecksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly rules: DeckRulesService,
  ) {}

  /**
   * Creates a deck for its owner.
   *
   * The owner comes from the credential and never from the body, so a body
   * that names an owner is not read at all (design D11).
   */
  async create(ownerId: string, raw: CreateDeckDto) {
    const input = parseCreateDeck(raw);

    // The format has to be one the system knows, before anything is written.
    const rules = await this.rules.rulesOf(input.format);

    const deck = await this.prisma.$transaction(
      async (tx) => {
        // The conditional update is what makes the limit hold when several
        // requests arrive at once: the second of two simultaneous creations
        // sees the first one's result and is refused.
        const claimed = await tx.user.updateMany({
          where: { id: ownerId, deckCount: { lt: MAX_DECKS_PER_USER } },
          data: { deckCount: { increment: 1 } },
        });

        if (claimed.count === 0) {
          throw new BadRequestException(
            `A user may own at most ${MAX_DECKS_PER_USER} decks`,
          );
        }

        return tx.deck.create({
          data: {
            name: input.name,
            description: input.description,
            formatId: rules.format.id,
            visibility: input.visibility as never,
            ownerId,
          },
        });
      },
      { maxWait: 15_000, timeout: 30_000 },
    );

    return this.present(await this.loadDeck(deck.id));
  }

  /**
   * Reads a deck.
   *
   * The owner reads it whether it is private or public; anybody else reads it
   * only when it is public. A deck the caller may not read is answered as
   * not found, the same as a deck that does not exist (design D12).
   */
  async findOne(id: string, callerId: string) {
    const deck = await this.loadDeck(id);
    if (!deck) {
      throw new NotFoundException('Deck not found');
    }
    if (deck.ownerId !== callerId && deck.visibility !== 'public') {
      throw new NotFoundException('Deck not found');
    }
    return this.present(deck);
  }

  /**
   * Changes a deck.
   *
   * Only the owner may change it. A change of format is checked against the
   * rules of the format being changed to, and the deck keeps its previous
   * format when the composition breaks them.
   */
  async update(id: string, callerId: string, raw: UpdateDeckDto) {
    const input = parseUpdateDeck(raw);
    const deck = await this.requireOwned(id, callerId);

    const data: Record<string, unknown> = {};
    if (input.name !== undefined) data.name = input.name;
    if (input.description !== undefined) data.description = input.description;
    if (input.visibility !== undefined) data.visibility = input.visibility;

    if (input.format !== undefined) {
      const rules = await this.rules.rulesOf(input.format);
      // The composition has to satisfy the rules of the format it is moving
      // to, not only those of the format it is leaving.
      const entries = await this.entriesOf(deck.id);
      const cards = await this.rules.fetchCards(entries);
      this.rules.evaluate(rules, entries, cards);
      data.formatId = rules.format.id;
    }

    await this.prisma.deck.update({ where: { id: deck.id }, data });
    return this.present(await this.loadDeck(deck.id));
  }

  /**
   * Deletes a deck.
   *
   * The counter of the owner falls in the same transaction, so it cannot
   * drift away from the decks that exist.
   */
  async remove(id: string, callerId: string): Promise<void> {
    const deck = await this.requireOwned(id, callerId);

    await this.prisma.$transaction(
      async (tx) => {
        await tx.deck.delete({ where: { id: deck.id } });
        await tx.user.updateMany({
          where: { id: deck.ownerId, deckCount: { gt: 0 } },
          data: { deckCount: { decrement: 1 } },
        });
      },
      { maxWait: 15_000, timeout: 30_000 },
    );
  }

  /**
   * Replaces the whole composition of a deck.
   *
   * The composition is read, checked and reduced in memory first; only then
   * does a transaction delete the previous entries and insert the new ones.
   * A rejected composition therefore leaves the deck exactly as it was
   * (design D14).
   */
  async replaceComposition(
    id: string,
    callerId: string,
    raw: { cards?: unknown },
  ) {
    const deck = await this.requireOwned(id, callerId);
    const entries = parseComposition(raw ?? {});

    // Two entries for the same card are refused: the copies of a card are
    // held by the quantity of one entry.
    const seen = new Set<string>();
    for (const entry of entries) {
      if (seen.has(entry.cardId)) {
        throw new BadRequestException(
          `The composition holds the card '${entry.cardId}' in more than one entry`,
        );
      }
      seen.add(entry.cardId);
    }

    const rules = await this.rules.rulesOf(deck.format.slug);
    const cards = await this.rules.fetchCards(entries);
    this.rules.evaluate(rules, entries, cards);

    await this.prisma.$transaction(
      async (tx) => {
        await tx.deckCard.deleteMany({ where: { deckId: deck.id } });
        if (entries.length > 0) {
          await tx.deckCard.createMany({
            data: entries.map((entry) => ({
              deckId: deck.id,
              cardId: entry.cardId,
              quantity: entry.quantity,
              position: entry.position,
            })),
          });
        }
      },
      { maxWait: 15_000, timeout: 30_000 },
    );

    return this.present(await this.loadDeck(deck.id));
  }

  /** The deck with everything a response needs. */
  private async loadDeck(id: string) {
    return this.prisma.deck.findUnique({
      where: { id },
      include: DECK_WITH_COMPOSITION,
    });
  }

  /** The entries of a composition. */
  private async entriesOf(deckId: string): Promise<CompositionEntry[]> {
    const rows = await this.prisma.deckCard.findMany({
      where: { deckId },
      orderBy: [{ position: 'asc' }, { id: 'asc' }],
      select: { cardId: true, quantity: true, position: true },
    });
    return rows.map((row) => ({
      cardId: row.cardId,
      quantity: row.quantity,
      position: row.position,
    }));
  }

  /**
   * The deck the caller is allowed to change.
   *
   * A deck that does not exist and a private deck of somebody else are
   * answered the same way; a public deck of somebody else is refused as
   * forbidden, because its existence is already public (design D12).
   */
  private async requireOwned(id: string, callerId: string) {
    const deck = await this.prisma.deck.findUnique({
      where: { id },
      include: { format: true },
    });
    if (!deck) {
      throw new NotFoundException('Deck not found');
    }
    if (deck.ownerId !== callerId) {
      if (deck.visibility !== 'public') {
        throw new NotFoundException('Deck not found');
      }
      throw new ForbiddenException('Only the owner may change this deck');
    }
    return deck;
  }

  /** Presents a deck, with its composition. */
  private present(deck: any) {
    return presentDeck(deck);
  }
}
