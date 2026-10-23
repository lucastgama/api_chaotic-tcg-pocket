import { BadRequestException } from '@nestjs/common';

export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 100;

export interface CardQueryDto {
  page?: unknown;
  pageSize?: unknown;
  name?: unknown;
  type?: unknown;
  tribe?: unknown;
  rarity?: unknown;
  set?: unknown;
}

export interface CardFilters {
  page: number;
  pageSize: number;
  name?: string;
  type?: string;
  tribe?: string;
  rarity?: string;
  set?: string;
}

function positiveInt(raw: unknown, field: string): number | undefined {
  if (raw === undefined || raw === null || raw === '') return undefined;
  const n = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isInteger(n) || n < 1) {
    throw new BadRequestException(`Query parameter '${field}' must be a positive integer`);
  }
  return n;
}

function trimmed(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const v = raw.trim();
  return v === '' ? undefined : v;
}

/**
 * Validates and normalises the query string. Malformed values are rejected with
 * a message naming the offending parameter rather than silently coerced.
 */
export function parseCardQuery(raw: CardQueryDto): CardFilters {
  const pageSize = positiveInt(raw.pageSize, 'pageSize');
  if (pageSize !== undefined && pageSize > MAX_PAGE_SIZE) {
    throw new BadRequestException(
      `Query parameter 'pageSize' must not exceed ${MAX_PAGE_SIZE}`,
    );
  }

  return {
    page: positiveInt(raw.page, 'page') ?? 1,
    pageSize: pageSize ?? DEFAULT_PAGE_SIZE,
    name: trimmed(raw.name),
    type: trimmed(raw.type),
    tribe: trimmed(raw.tribe),
    rarity: trimmed(raw.rarity),
    set: trimmed(raw.set),
  };
}