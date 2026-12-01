import { BadRequestException } from '@nestjs/common';

/**
 * Query-parameter handling shared by the card and booster endpoints, so that
 * a parameter behaves identically wherever it is accepted.
 */

export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 100;

/** A positive integer, or undefined when absent. Anything else is rejected. */
export function positiveInt(raw: unknown, field: string): number | undefined {
  if (raw === undefined || raw === null || raw === '') return undefined;
  const n = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isInteger(n) || n < 1) {
    throw new BadRequestException(`Query parameter '${field}' must be a positive integer`);
  }
  return n;
}

/** A trimmed non-empty string, or undefined when absent. */
export function trimmed(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const v = raw.trim();
  return v === '' ? undefined : v;
}

/** `true` / `false`, or undefined when absent. Anything else is rejected. */
export function optionalBoolean(raw: unknown, field: string): boolean | undefined {
  const v = trimmed(raw)?.toLowerCase();
  if (v === undefined) return undefined;
  if (v === 'true') return true;
  if (v === 'false') return false;
  throw new BadRequestException(`Query parameter '${field}' must be 'true' or 'false'`);
}

export interface Page {
  page: number;
  pageSize: number;
}

/**
 * Resolves the pagination parameters, rejecting a page size above the
 * maximum by naming the parameter.
 */
export function resolvePage(pageRaw: unknown, pageSizeRaw: unknown): Page {
  const pageSize = positiveInt(pageSizeRaw, 'pageSize');
  if (pageSize !== undefined && pageSize > MAX_PAGE_SIZE) {
    throw new BadRequestException(
      `Query parameter 'pageSize' must not exceed ${MAX_PAGE_SIZE}`,
    );
  }
  return {
    page: positiveInt(pageRaw, 'page') ?? 1,
    pageSize: pageSize ?? DEFAULT_PAGE_SIZE,
  };
}
