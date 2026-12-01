import { trimmed } from '../../common/query-params';
import {
  parseCardQuery,
  type CardFilters,
} from '../../cards/dto/cards-query.dto';

export interface BoosterQueryDto {
  page?: unknown;
  pageSize?: unknown;
  /** Free-text search matching a booster's code or name. */
  query?: unknown;
  /** The code of the set the booster belongs to. */
  set?: unknown;

  // The card filters accepted inside a booster. They are parsed by the card
  // listing's own rules, so a filter behaves identically in both places.
  name?: unknown;
  type?: unknown;
  tribe?: unknown;
  rarity?: unknown;
}

export interface BoosterFilters {
  page: number;
  pageSize: number;
  query?: string;
  set?: string;
  /** The card filters, parsed exactly as the card listing parses them. */
  card: CardFilters;
}

/**
 * Validates and normalises the booster query string.
 */
export function parseBoosterQuery(raw: BoosterQueryDto): BoosterFilters {
  const card = parseCardQuery(raw);

  return {
    page: card.page,
    pageSize: card.pageSize,
    query: trimmed(raw.query),
    set: trimmed(raw.set),
    card,
  };
}
