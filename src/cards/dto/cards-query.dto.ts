import {
  DEFAULT_PAGE_SIZE,
  MAX_PAGE_SIZE,
  optionalBoolean,
  resolvePage,
  trimmed,
} from '../../common/query-params';

export { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE };

export interface CardQueryDto {
  page?: unknown;
  pageSize?: unknown;
  name?: unknown;
  type?: unknown;
  tribe?: unknown;
  rarity?: unknown;
  set?: unknown;
  playable?: unknown;
}

export interface CardFilters {
  page: number;
  pageSize: number;
  name?: string;
  type?: string;
  tribe?: string;
  rarity?: string;
  set?: string;
  /**
   * `true`: only cards that may be used in a deck. `false`: only the concept
   * and prototype cards. Absent: every card (the catalogue shows both).
   */
  playable?: boolean;
}

/**
 * Validates and normalises the query string. Malformed values are rejected with
 * a message naming the offending parameter rather than silently coerced.
 */
export function parseCardQuery(raw: CardQueryDto): CardFilters {
  const { page, pageSize } = resolvePage(raw.page, raw.pageSize);

  return {
    page,
    pageSize,
    name: trimmed(raw.name),
    type: trimmed(raw.type),
    tribe: trimmed(raw.tribe),
    rarity: trimmed(raw.rarity),
    set: trimmed(raw.set),
    playable: optionalBoolean(raw.playable, 'playable'),
  };
}
