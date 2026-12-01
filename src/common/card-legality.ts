import type { Prisma } from '../generated/prisma/client';

/**
 * Whether a card may be used in play (decks, boosters).
 *
 * The catalogue also holds cards that were never released: concept designs
 * imported with no set at all (named "(Unused) …") and the prototypes of the
 * PROTO set. They stay visible in the catalogue so players can see what was
 * planned, but they are not valid cards.
 *
 * The rule is derived from the data rather than stored, so a re-import can
 * never leave it stale: a card is playable when at least one of its editions
 * belongs to an official set, and its name is not marked "(Unused)".
 */

/** Sets that exist in the catalogue but were never an official product. */
export const NON_OFFICIAL_SET_CODES: readonly string[] = ['PROTO'];

/** The prefix the source puts on concept cards that were never released. */
export const UNUSED_NAME_PREFIX = '(Unused)';

/** Prisma filter matching only playable cards. */
export function playableCardWhere(): Prisma.CardWhereInput {
  return {
    prints: {
      some: { set: { is: { code: { notIn: [...NON_OFFICIAL_SET_CODES] } } } },
    },
    NOT: { name: { startsWith: UNUSED_NAME_PREFIX } },
  };
}

/** Prisma filter matching boosters of official sets only. */
export function officialBoosterWhere(): Prisma.BoosterWhereInput {
  return {
    NOT: { set: { is: { code: { in: [...NON_OFFICIAL_SET_CODES] } } } },
  };
}

export interface CardForLegality {
  name: string;
  prints: { set: { code: string } | null }[];
}

/** The same rule as `playableCardWhere`, for a card already loaded. */
export function isPlayable(card: CardForLegality): boolean {
  if (card.name.startsWith(UNUSED_NAME_PREFIX)) return false;
  return card.prints.some(
    (print) => print.set !== null && !NON_OFFICIAL_SET_CODES.includes(print.set.code),
  );
}
