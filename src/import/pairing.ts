/**
 * Source reading and reprint pairing.
 *
 * `mock/` holds 1,478 records across five files that resolve to 1,372 distinct
 * card designs. Identity is normalised name + card type (design D2): it
 * survives an upstream rules-text edit, which a text-based key would not.
 */
import * as fs from 'fs';
import * as path from 'path';
import {
  normalizeName,
  parseCollectorNumber,
  slugify,
  splitElements,
  toBool,
  toText,
} from './coerce';

export type SourceRecord = Record<string, unknown>;

/** The five observed source types, mapped to the seeded card_type slugs. */
export const CARD_TYPE_SLUGS: Record<string, string> = {
  Creatures: 'creature',
  Attacks: 'attack',
  Mugic: 'mugic',
  Battlegear: 'battlegear',
  Locations: 'location',
};

/** Numeric attributes per type, used to fingerprint a design (design D2). */
const NUMERIC_FIELDS: Record<string, string[]> = {
  creature: ['courage', 'power', 'wisdom', 'speed', 'energy', 'mugicability'],
  attack: ['bp', 'base', 'fire', 'air', 'earth', 'water'],
  mugic: ['cost'],
  battlegear: [],
  location: [],
};

export interface SourceFile {
  file: string;
  records: SourceRecord[];
}

export function readSourceFiles(mockDir: string): SourceFile[] {
  return fs
    .readdirSync(mockDir)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((file) => ({
      file,
      records: JSON.parse(
        fs.readFileSync(path.join(mockDir, file), 'utf8'),
      ) as SourceRecord[],
    }));
}

/**
 * Deterministic idempotency key (design D1). The set and collector number
 * collapse to empty strings rather than NULL, so the key is total: every source
 * row produces exactly one and no two rows share one. This is what makes a
 * re-run match instead of inserting.
 */
export function sourceKeyFor(
  normalizedName: string,
  typeSlug: string,
  setCode: string | null,
  collectorNumber: string | null,
): string {
  return `${slugify(normalizedName)}|${typeSlug}|${setCode ?? ''}|${collectorNumber ?? ''}`;
}

/**
 * Fingerprint over the type's numeric attributes. Stored and used only to
 * REPORT drift on re-import — never as identity, because a reprint with
 * rebalanced stats would then split into two cards.
 */
export function fingerprintFor(typeSlug: string, record: SourceRecord): string {
  const fields = NUMERIC_FIELDS[typeSlug] ?? [];
  return fields.map((f) => `${f}=${toText(record[f]) ?? ''}`).join(',');
}

/** Canonical identity of a card design. */
export function cardKeyFor(record: SourceRecord): string | null {
  const typeSlug = CARD_TYPE_SLUGS[String(record.type ?? '')];
  const name = toText(record.name);
  if (!typeSlug || !name) return null;
  return `${normalizeName(name)}|${typeSlug}`;
}

export interface PairedPrint {
  sourceKey: string;
  sourceFile: string;
  setCode: string | null;
  collectorNumber: string | null;
  sourceCollectorNumber: string | null;
  setSizeHint: number | null;
  rarityName: string | null;
  rarityAnomaly: 'blank' | 'placeholder' | null;
  setAnomaly: 'blank' | 'placeholder' | null;
  exclusive: string | null;
  exclusiveAnomaly: 'blank' | 'placeholder' | null;
  imageAssetId: string | null;
  thumbAssetId: string | null;
  splashAssetId: string | null;
  imageAltAssetId: string | null;
  imageAlt2AssetId: string | null;
  avatarAssetId: string | null;
  animatedAssetId: string | null;
  imageUrl: string | null;
  imageFullUrl: string | null;
  imageAvatarUrl: string | null;
  raw: SourceRecord;
}

export interface PairedCard {
  key: string;
  name: string;
  typeSlug: string;
  fingerprint: string;
  /** Every source record for this design, so errata can be reported. */
  records: SourceRecord[];
  prints: PairedPrint[];
}

export interface PairingResult {
  cards: PairedCard[];
  errored: { sourceFile: string; reason: string; record: SourceRecord }[];
  /** Designs whose two source records carry different ability text. */
  divergentDesigns: { name: string; files: string[] }[];
}

const normalizeWs = (s: unknown) => String(s ?? '').replace(/\s+/g, ' ').trim();

/**
 * Groups source records into cards (one per name+type) with one print per
 * record. Every record yields exactly one print, whether or not it pairs.
 */
export function pairRecords(files: SourceFile[]): PairingResult {
  const byKey = new Map<string, PairedCard>();
  const errored: PairingResult['errored'] = [];

  for (const { file, records } of files) {
    for (const record of records) {
      const typeSlug = CARD_TYPE_SLUGS[String(record.type ?? '')];
      const name = toText(record.name);

      if (!typeSlug) {
        errored.push({ sourceFile: file, reason: 'unknown card type', record });
        continue;
      }
      if (!name) {
        errored.push({ sourceFile: file, reason: 'no usable name', record });
        continue;
      }

      const key = `${normalizeName(name)}|${typeSlug}`;
      if (!byKey.has(key)) {
        byKey.set(key, {
          key,
          name,
          typeSlug,
          fingerprint: fingerprintFor(typeSlug, record),
          records: [],
          prints: [],
        });
      }
      const card = byKey.get(key)!;
      card.records.push(record);

      const { collectorNumber, setSizeHint, raw: sourceCollectorNumber } =
        parseCollectorNumber(record.id);
      const setCode = toText(record.set);
      const rarityName = toText(record.rarity);

      card.prints.push({
        sourceKey: sourceKeyFor(normalizeName(name), typeSlug, setCode, collectorNumber),
        sourceFile: file,
        setCode,
        collectorNumber,
        sourceCollectorNumber,
        setSizeHint,
        rarityName,
        // Presence of a raw value that survived neither test is still an anomaly.
        rarityAnomaly:
          rarityName === null && record.rarity !== null && String(record.rarity).trim() !== ''
            ? 'placeholder'
            : null,
        setAnomaly:
          setCode === null && record.set !== null && String(record.set).trim() !== ''
            ? 'placeholder'
            : null,
        exclusive: toText(record.exclusive),
        exclusiveAnomaly:
          toText(record.exclusive) === null &&
          record.exclusive !== null &&
          String(record.exclusive).trim() !== ''
            ? 'placeholder'
            : null,
        imageAssetId: toText(record.image),
        thumbAssetId: toText(record.thumb),
        splashAssetId: toText(record.splash),
        imageAltAssetId: toText(record.alt),
        imageAlt2AssetId: toText(record.alt2),
        avatarAssetId: toText(record.avatar),
        animatedAssetId: toText(record.animated),
        imageUrl: toText(record.ic),
        imageFullUrl: toText(record.if),
        imageAvatarUrl: toText(record.ia),
        raw: record,
      });
    }
  }

  // Errata: two records of one design whose rules text genuinely differs.
  const divergentDesigns: PairingResult['divergentDesigns'] = [];
  for (const card of byKey.values()) {
    if (card.records.length < 2) continue;
    const variants = new Set(card.records.map((r) => normalizeWs(r.ability)));
    if (variants.size > 1) {
      divergentDesigns.push({
        name: card.name,
        files: Array.from(new Set(card.prints.map((p) => `${p.sourceFile}:${p.setCode ?? '-'}`))),
      });
    }
  }

  return { cards: Array.from(byKey.values()), errored, divergentDesigns };
}

/** Convenience used by the persistence layer. */
export function cardProfileValues(typeSlug: string, record: SourceRecord) {
  const n = (k: string) => {
    const v = toText(record[k]);
    return v !== null && /^-?\d+$/.test(v) ? Number(v) : null;
  };
  switch (typeSlug) {
    case 'creature':
      // "loyal" is the literal "1" on a creature — a flag, not a tribe name.
      // See BattlegearProfile for the tribe-valued case.
      return {
        courage: n('courage'),
        power: n('power'),
        wisdom: n('wisdom'),
        speed: n('speed'),
        energy: n('energy'),
        mugicCounters: n('mugicability'),
        gender: toText(record.gender),
        isBrainwashed: Boolean(toText(record.brainwashed)),
        brainwashedEffect: toText(record.brainwashed),
        isLoyal: Boolean(toText(record.loyal)),
        isLegendary: toBool(record.legendary),
      };
    case 'attack':
      return { buildPoints: n('bp'), baseDamage: n('base') };
    case 'mugic':
      return { cost: toText(record.cost), costNotes: toText(record.notes) };
    case 'battlegear':
      return { isLoyal: toBool(record.loyal), isLegendary: toBool(record.legendary) };
    case 'location':
      return { initiative: toText(record.initiative) };
    default:
      return null;
  }
}

export { splitElements };