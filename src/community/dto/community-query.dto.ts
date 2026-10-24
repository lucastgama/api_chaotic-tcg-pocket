import { BadRequestException } from '@nestjs/common';
import {
  DEFAULT_PAGE_SIZE,
  MAX_PAGE_SIZE,
  positiveInt,
  resolvePage,
  trimmed,
} from '../../common/query-params';

/**
 * The query of the community listing.
 */

export interface CommunityQueryDto {
  page?: unknown;
  pageSize?: unknown;
  query?: unknown;
  format?: unknown;
  orderBy?: unknown;
}

/** How the listing may be ordered. */
export const COMMUNITY_ORDERINGS = ['created', 'rating', 'ratings'] as const;

export type CommunityOrdering = (typeof COMMUNITY_ORDERINGS)[number];

export interface CommunityQuery {
  page: number;
  pageSize: number;
  /** A fragment of the deck's name. */
  query?: string;
  /** The slug of a format. */
  format?: string;
  orderBy: CommunityOrdering;
}

/**
 * Validates the query of the community listing.
 *
 * The ordering is named by a value the system knows: an unknown one is
 * refused rather than quietly falling back to a default, because the caller
 * asked for something in particular.
 */
export function parseCommunityQuery(raw: CommunityQueryDto): CommunityQuery {
  const { page, pageSize } = resolvePage(raw.page, raw.pageSize);
  const query = trimmed(raw.query);
  const format = trimmed(raw.format);
  const orderBy = trimmed(raw.orderBy) ?? 'created';

  if (!(COMMUNITY_ORDERINGS as readonly string[]).includes(orderBy)) {
    throw new BadRequestException(
      `Query parameter 'orderBy' must be one of: ${COMMUNITY_ORDERINGS.join(', ')}`,
    );
  }

  const parsed: CommunityQuery = {
    page,
    pageSize,
    orderBy: orderBy as CommunityOrdering,
  };
  if (query !== undefined) parsed.query = query;
  if (format !== undefined) parsed.format = format;

  return parsed;
}

export { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE, positiveInt };
