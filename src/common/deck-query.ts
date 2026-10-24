import type { Prisma } from '../generated/prisma/client';

/**
 * The relations a deck is read with.
 *
 * They are declared once so that a deck looks the same wherever it is read:
 * the deck endpoint, the community endpoint and the profile listing all use
 * these, and the card inside a deck carries the same attributes as a card
 * from the card endpoint.
 */

/** The relations of a card that the card presenter needs. */
export const CARD_DETAILS = {
  cardType: true,
  elements: { include: { element: true } },
  costs: { include: { element: true } },
  creatureProfile: { include: { tribe: true } },
  attackProfile: true,
  mugicProfile: { include: { tribe: true } },
  battlegearProfile: { include: { loyalTribe: true } },
  locationProfile: true,
  prints: { include: { set: true, rarity: true } },
} satisfies Prisma.CardInclude;

/** A deck with its summary relations but without its composition. */
export const DECK_SUMMARY = {
  format: true,
  owner: true,
  ratings: { select: { score: true } },
  _count: { select: { cards: true } },
} satisfies Prisma.DeckInclude;

/** A deck with its summary relations and its composition. */
export const DECK_WITH_COMPOSITION = {
  ...DECK_SUMMARY,
  cards: {
    orderBy: [{ position: 'asc' }, { id: 'asc' }],
    include: { card: { include: CARD_DETAILS } },
  },
} satisfies Prisma.DeckInclude;
