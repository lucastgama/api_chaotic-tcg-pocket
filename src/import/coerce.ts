/**
 * Value coercion for the string-valued source records.
 *
 * Every value in `mock/*.json` is a string. These helpers convert to the stored
 * representation and, critically, distinguish "absent" from "present but zero".
 * A card with no energy cost must store no cost rows; a card costing 0 must store
 * an amount of 0. Collapsing the two would make "no cost" unqueryable.
 */

/** Values that are placeholders or artefacts rather than real data. */
export const PLACEHOLDERS = new Set(['undefined', 'null', '?', 'n/a', '-']);

/** Trims, and returns null for anything empty or placeholder. */
export function toText(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null;
  const v = String(raw).trim();
  if (v === '' || PLACEHOLDERS.has(v)) return null;
  return v;
}

/**
 * Distinguishes three cases the import needs to treat differently:
 *  - absent (null/undefined)      -> no value, no anomaly
 *  - blank or placeholder          -> no value, reported as an anomaly
 *  - a real value                  -> the value
 */
export function classifyReference(
  raw: unknown,
): { value: string | null; anomaly: 'blank' | 'placeholder' | null } {
  if (raw === null || raw === undefined) return { value: null, anomaly: null };
  const v = String(raw).trim();
  if (v === '') return { value: null, anomaly: 'blank' };
  if (PLACEHOLDERS.has(v)) return { value: null, anomaly: 'placeholder' };
  return { value: v, anomaly: null };
}

/** Integer or null. Non-numeric junk is not silently coerced to 0. */
export function toInt(raw: unknown): number | null {
  const v = toText(raw);
  if (v === null) return null;
  if (!/^-?\d+$/.test(v)) return null;
  return Number(v);
}

/** Source booleans are the literal string "1", or occasionally "true". */
export function toBool(raw: unknown): boolean {
  const v = toText(raw);
  if (v === null) return false;
  return v === '1' || v.toLowerCase() === 'true';
}

/** Case- and whitespace-insensitive key used for card identity (design D2). */
export function normalizeName(raw: unknown): string {
  if (raw === null || raw === undefined) return '';
  return String(raw).trim().replace(/\s+/g, ' ').toLowerCase();
}

/** URL-safe slug used for `card.code` and for `print.source_key`. */
export function slugify(raw: unknown): string {
  return normalizeName(raw)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/['\u2019]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Splits a collector number such as "87/232" into its numerator and the
 * unreliable denominator hint. The denominator varies per set and is absent on
 * 171 records, so it is stored as a hint only and never validated against.
 */
export function parseCollectorNumber(
  raw: unknown,
): { collectorNumber: string | null; setSizeHint: number | null; raw: string | null } {
  const v = toText(raw);
  if (v === null) return { collectorNumber: null, setSizeHint: null, raw: null };
  const m = v.match(/^(\d+)\s*\/\s*(\d+)$/);
  if (!m) return { collectorNumber: v, setSizeHint: null, raw: v };
  return { collectorNumber: m[1], setSizeHint: Number(m[2]), raw: v };
}

/** Splits the comma-joined `elements` field into its values. */
export function splitElements(raw: unknown): string[] {
  const v = toText(raw);
  if (v === null) return [];
  return v
    .split(',')
    .map((e) => e.trim())
    .filter((e) => e !== '' && !PLACEHOLDERS.has(e));
}