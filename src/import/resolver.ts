/**
 * Reference resolution (design D4).
 *
 * Three cases are handled differently, and conflating any two of them fabricates
 * data:
 *
 *   a real value with no row yet  -> register it, then link it
 *   an absent or blank value      -> leave NULL, register nothing
 *   a recognised placeholder      -> leave NULL, register nothing, report it
 *
 * The last case is why `"?"` (one Mugic record) never becomes a tribe, and why
 * the blank rarity on 80 records never becomes a rarity row.
 */
import type { PrismaClient } from '../generated/prisma/client';
import { classifyReference, slugify } from './coerce';

export interface Vocabularies {
  cardTypeBySlug: Map<string, string>;
  tribeByName: Map<string, string>;
  rarityByName: Map<string, string>;
  elementByName: Map<string, string>;
  setByCode: Map<string, string>;
}

export async function loadVocabularies(prisma: PrismaClient): Promise<Vocabularies> {
  const [types, tribes, rarities, elements, sets] = await Promise.all([
    prisma.cardType.findMany(),
    prisma.tribe.findMany(),
    prisma.rarity.findMany(),
    prisma.element.findMany(),
    prisma.cardSet.findMany(),
  ]);
  return {
    cardTypeBySlug: new Map(types.map((r) => [r.slug, r.id])),
    tribeByName: new Map(tribes.map((r) => [r.name, r.id])),
    rarityByName: new Map(rarities.map((r) => [r.name, r.id])),
    elementByName: new Map(elements.map((r) => [r.name, r.id])),
    setByCode: new Map(sets.map((r) => [r.code, r.id])),
  };
}

/** Registers a set code seen in the source but not yet in `card_set`. */
export async function resolveSet(
  prisma: PrismaClient,
  vocab: Vocabularies,
  code: string,
): Promise<string> {
  const existing = vocab.setByCode.get(code);
  if (existing) return existing;
  const created = await prisma.cardSet.create({ data: { code, name: null } });
  vocab.setByCode.set(code, created.id);
  return created.id;
}

export interface ResolvedReference {
  id: string | null;
  /** A real, non-placeholder value that has no reference row. This is the only
   *  outcome worth reporting: an absent optional field is normal data, not a
   *  defect. */
  unregistered: boolean;
  /** The raw value was blank or a recognised placeholder. */
  anomaly: 'blank' | 'placeholder' | null;
}

/**
 * Resolves a vocabulary value that is expected to already be seeded. Registers
 * nothing: an unregistered tribe or rarity is a data problem to report, because
 * seeding arbitrary values would let junk into a table the API serves.
 *
 * An absent value resolves to null WITHOUT being an anomaly — most fields are
 * optional, and reporting them would drown the real findings.
 */
export function resolveSeeded(
  index: Map<string, string>,
  raw: unknown,
): ResolvedReference {
  const { value, anomaly } = classifyReference(raw);
  if (value === null) return { id: null, unregistered: false, anomaly };
  const id = index.get(value);
  if (id) return { id, unregistered: false, anomaly: null };
  return { id: null, unregistered: true, anomaly: null };
}

export function slugFor(name: string): string {
  return slugify(name) || 'unknown';
}