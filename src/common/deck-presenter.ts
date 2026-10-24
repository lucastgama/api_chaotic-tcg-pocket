/**
 * The deck response shape.
 *
 * One implementation, used by the deck endpoints, by the profile listing and
 * by the community listing, so that a deck cannot look different depending on
 * which endpoint produced it.
 *
 * The rating is derived from the rating rows on every read, never from a
 * stored number, so the average cannot drift away from the ratings that
 * produced it (design D17).
 */

import { presentCard, type PresentedCard } from './card-presenter';

export interface PresentedDeckOwner {
  id: string;
  username: string;
}

export interface PresentedDeckFormat {
  slug: string;
  name: string;
}

export interface PresentedDeckRating {
  /** The average of the scores, or null when nobody rated the deck. */
  average: number | null;
  /** How many ratings the deck has. */
  count: number;
}

export interface PresentedDeckSummary {
  id: string;
  name: string;
  description: string | null;
  format: PresentedDeckFormat;
  visibility: string;
  owner: PresentedDeckOwner;
  /** How many distinct cards the deck holds. */
  cardCount: number;
  rating: PresentedDeckRating;
  createdAt: Date;
  updatedAt: Date;
}

export interface PresentedDeckCard {
  card: PresentedCard;
  quantity: number;
  position: number;
}

export interface PresentedDeck extends PresentedDeckSummary {
  cards: PresentedDeckCard[];
}

/**
 * The rating of a deck, computed from its rows.
 *
 * The average is rounded to one decimal place: a score is a whole number
 * from one to five, and a long fraction would suggest a precision the
 * ratings do not have.
 */
export function presentRating(scores: number[]): PresentedDeckRating {
  if (scores.length === 0) return { average: null, count: 0 };
  const total = scores.reduce((sum, score) => sum + score, 0);
  return {
    average: Math.round((total / scores.length) * 10) / 10,
    count: scores.length,
  };
}

/**
 * Presents the summary of a deck.
 *
 * The input is a Prisma payload that already carries the format, the owner,
 * the card count and the rating rows.
 */
export function presentDeckSummary(deck: any): PresentedDeckSummary {
  return {
    id: deck.id,
    name: deck.name,
    description: deck.description,
    format: {
      slug: deck.format.slug,
      name: deck.format.name,
    },
    visibility: deck.visibility,
    owner: {
      id: deck.owner.id,
      username: deck.owner.username,
    },
    cardCount: deck._count?.cards ?? 0,
    rating: presentRating((deck.ratings ?? []).map((r: any) => r.score)),
    createdAt: deck.createdAt,
    updatedAt: deck.updatedAt,
  };
}

/**
 * Presents a deck with its composition.
 *
 * The cards are shown in the order the deck declares them, and each entry
 * carries the card design it points at — never an edition, because a deck
 * is built from designs (design D1).
 */
export function presentDeck(deck: any): PresentedDeck {
  return {
    ...presentDeckSummary(deck),
    cards: (deck.cards ?? [])
      .map((entry: any) => ({
        card: presentCard(entry.card),
        quantity: entry.quantity,
        position: entry.position,
      }))
      .sort((a: PresentedDeckCard, b: PresentedDeckCard) => a.position - b.position),
  };
}
