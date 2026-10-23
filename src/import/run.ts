/**
 * The import itself.
 *
 * One transaction per source file (design D3) so a malformed file cannot leave a
 * half-applied import. Within a file, records are already grouped into cards, so
 * each design resolves to one card and each source row to one print.
 */
import type { PrismaClient } from '../generated/prisma/client';
import { splitElements, toText } from './coerce';
import {
  cardProfileValues,
  pairRecords,
  readSourceFiles,
  type PairedCard,
  type PairedPrint,
} from './pairing';
import {
  loadVocabularies,
  resolveSeeded,
  resolveSet,
  type Vocabularies,
} from './resolver';

export interface ImportReport {
  processed: number;
  created: { cards: number; prints: number };
  updated: { cards: number; prints: number };
  skipped: number;
  errored: { sourceFile: string; reason: string }[];
  cards: number;
  prints: number;
  registeredSets: string[];
  anomalies: {
    placeholderValue: number;
    unregisteredReference: number;
    fingerprintDrift: { card: string; stored: string; source: string }[];
    divergentRulesText: { card: string; prints: string[] }[];
  };
  unmappedFields: string[];
  gaps: string[];
  recordsWithoutImageUrl: number;
  files: { file: string; records: number }[];
}

/** Source columns the catalogue deliberately does not store. */
const UNMAPPED_FIELDS = ['tags', 'loki', 'meta', 'shownotes', 'alt2'];

export async function runImport(
  prisma: PrismaClient,
  mockDir: string,
): Promise<ImportReport> {
  const files = readSourceFiles(mockDir);
  const { cards, errored, divergentDesigns } = pairRecords(files);

  const report: ImportReport = {
    processed: 0,
    created: { cards: 0, prints: 0 },
    updated: { cards: 0, prints: 0 },
    skipped: 0,
    errored: errored.map((e) => ({ sourceFile: e.sourceFile, reason: e.reason })),
    cards: 0,
    prints: 0,
    registeredSets: [],
    anomalies: {
      placeholderValue: 0,
      unregisteredReference: 0,
      fingerprintDrift: [],
      divergentRulesText: divergentDesigns.map((d) => ({
        card: d.name,
        prints: d.files,
      })),
    },
    unmappedFields: UNMAPPED_FIELDS,
    gaps: [
      'no booster or pack data exists in the source; booster composition cannot be built',
      'creature, battlegear and location records carry no energy cost; deck-legality validation is not yet possible',
      'no date field exists in the source; card_set.release_date stays null',
      '77 source records carry neither a set nor a collector number',
      '42 source records carry no usable image URL',
    ],
    recordsWithoutImageUrl: 0,
    files: [],
  };

  // Which source file each card's records came from, so each file gets its own
  // transaction.
  const cardFile = new Map<string, string>();
  for (const card of cards) {
    cardFile.set(card.key, card.prints[0]?.sourceFile ?? 'unknown');
  }
  for (const f of files) {
    report.files.push({ file: f.file, records: f.records.length });
    report.processed += f.records.length;
  }

  let vocab = await loadVocabularies(prisma);

  for (const { file } of files) {
    const inFile = cards.filter((c) => cardFile.get(c.key) === file);
    if (inFile.length === 0) continue;

    // Register any set code this file references but the catalogue lacks,
    // BEFORE opening the transaction. Doing it inside would take a second
    // connection while the transaction holds one.
    const setCodes = new Set(
      inFile.flatMap((c) => c.prints.map((p) => p.setCode)).filter((s): s is string => !!s),
    );
    for (const code of setCodes) {
      if (!vocab.setByCode.has(code)) {
        const created = await prisma.cardSet.create({ data: { code, name: null } });
        vocab.setByCode.set(code, created.id);
        report.registeredSets.push(code);
      }
    }

    // Prisma's default transaction timeout is 5s, which a 588-record file
    // exceeds. The failure surfaces as a bogus foreign-key violation because
    // the transaction is already rolled back when the next query runs.
    await prisma.$transaction(
      async (tx) => {
        for (const card of inFile) {
          await importCard(tx, card, vocab, report);
        }
      },
      { timeout: 300_000, maxWait: 30_000 },
    );
  }

  report.cards = await prisma.card.count();
  report.prints = await prisma.print.count();
  return report;
}

async function importCard(
  tx: Omit<PrismaClient, '$connect' | '$disconnect' | '$on' | '$transaction' | '$use' | '$extends'>,
  card: PairedCard,
  vocab: Vocabularies,
  report: ImportReport,
): Promise<void> {
  const typeId = vocab.cardTypeBySlug.get(card.typeSlug);
  if (!typeId) {
    report.skipped += card.prints.length;
    report.errored.push({ sourceFile: card.prints[0].sourceFile, reason: `unmapped card type ${card.typeSlug}` });
    return;
  }

  // --- Card, keyed on the canonical identity (design D2) ---
  const first = card.records[0];
  const ability = toText(first.ability);
  const existing = await tx.card.findUnique({
    where: { normalizedName_cardTypeId: { normalizedName: card.key.split('|')[0], cardTypeId: typeId } },
  });

  let cardId: string;
  if (existing) {
    // Drift is REPORTED, never acted on (design D2).
    if (existing.fingerprint && existing.fingerprint !== card.fingerprint) {
      report.anomalies.fingerprintDrift.push({
        card: card.name,
        stored: existing.fingerprint,
        source: card.fingerprint,
      });
    }
    const updated = await tx.card.update({
      where: { id: existing.id },
      data: {
        ability,
        flavorText: toText(first.flavortext),
        artist: toText(first.artist),
        isUnique: toText(first.unique) === '1',
        isAnimated: toText(first.animated) === '1',
        exclusive: toText(first.exclusive),
        fingerprint: card.fingerprint,
      },
    });
    cardId = updated.id;
    report.updated.cards += 1;
  } else {
    const created = await tx.card.create({
      data: {
        code: `${card.typeSlug}-${card.key.split('|')[0].replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`,
        name: card.name,
        normalizedName: card.key.split('|')[0],
        cardTypeId: typeId,
        ability,
        flavorText: toText(first.flavortext),
        artist: toText(first.artist),
        isUnique: toText(first.unique) === '1',
        isAnimated: toText(first.animated) === '1',
        exclusive: toText(first.exclusive),
        fingerprint: card.fingerprint,
      },
    });
    cardId = created.id;
    report.created.cards += 1;
  }

  // --- Type profile ---
  await writeProfile(tx, card, cardId, vocab, report);

  // --- Elements ---
  for (const elementName of splitElements(first.elements)) {
    const { id, unregistered } = resolveSeeded(vocab.elementByName, elementName);
    if (unregistered) {
      report.anomalies.unregisteredReference += 1;
      continue;
    }
    if (!id) continue;
    await tx.cardElement.upsert({
      where: { cardId_elementId: { cardId, elementId: id } },
      update: {},
      create: { cardId, elementId: id },
    });
  }

  // --- Energy cost: attacks only, one row per element ---
  if (card.typeSlug === 'attack') {
    const seen = new Set<string>();
    for (const rec of card.records) {
      for (const key of ['fire', 'air', 'earth', 'water'] as const) {
        const raw = toText(rec[key]);
        if (raw === null || !/^\d+$/.test(raw)) continue;
        const amount = Number(raw);
        const name = { fire: 'Fire', air: 'Air', earth: 'Earth', water: 'Water' }[key];
        const { id, unregistered } = resolveSeeded(vocab.elementByName, name);
        if (unregistered || !id || seen.has(id)) continue;
        seen.add(id);
        await tx.cardEnergy.upsert({
          where: { cardId_elementId: { cardId, elementId: id } },
          update: { amount },
          create: { cardId, elementId: id, amount },
        });
      }
    }
  }

  // --- Prints, keyed on the total sourceKey (design D1) ---
  for (const print of card.prints) {
    await importPrint(tx, cardId, print, vocab, report);
  }
}

async function writeProfile(
  tx: any,
  card: PairedCard,
  cardId: string,
  vocab: Vocabularies,
  report: ImportReport,
): Promise<void> {
  const values = cardProfileValues(card.typeSlug, card.records[0]);
  if (!values) return;

  const data: Record<string, unknown> = { ...values };

  if (card.typeSlug === 'creature' || card.typeSlug === 'mugic') {
    const rawTribe = card.records[0].tribe;
    const { id, unregistered } = resolveSeeded(vocab.tribeByName, rawTribe);
    if (unregistered) report.anomalies.unregisteredReference += 1;
    data.tribeId = id;
  }
  // "loyal" means different things per type: on a CREATURE it is the literal
  // "1" (already captured as isLoyal), but on BATTLEGEAR it holds a TRIBE name.
  if (card.typeSlug === 'battlegear') {
    const { id, unregistered } = resolveSeeded(vocab.tribeByName, card.records[0].loyal);
    if (unregistered) report.anomalies.unregisteredReference += 1;
    data.loyalTribeId = id;
  }

  const map: Record<string, string> = {
    creature: 'creatureProfile',
    attack: 'attackProfile',
    mugic: 'mugicProfile',
    battlegear: 'battlegearProfile',
    location: 'locationProfile',
  };
  await tx[map[card.typeSlug]].upsert({
    where: { cardId },
    update: data,
    create: { cardId, ...data },
  });
}

async function importPrint(
  tx: any,
  cardId: string,
  print: PairedPrint,
  vocab: Vocabularies,
  report: ImportReport,
): Promise<void> {
  if (!print.imageUrl && !print.imageFullUrl && !print.imageAvatarUrl) {
    report.recordsWithoutImageUrl += 1;
  }
  if (print.exclusiveAnomaly) report.anomalies.placeholderValue += 1;
  if (print.rarityAnomaly) report.anomalies.placeholderValue += 1;

  const rarity = resolveSeeded(vocab.rarityByName, print.rarityName);
  if (rarity.unregistered) report.anomalies.unregisteredReference += 1;

  const setId = print.setCode ? (vocab.setByCode.get(print.setCode) ?? null) : null;

  const data = {
    cardId,
    setId,
    rarityId: rarity.id,
    collectorNumber: print.collectorNumber,
    sourceCollectorNumber: print.sourceCollectorNumber,
    setSizeHint: print.setSizeHint,
    imageAssetId: print.imageAssetId,
    thumbAssetId: print.thumbAssetId,
    splashAssetId: print.splashAssetId,
    imageAltAssetId: print.imageAltAssetId,
    imageAlt2AssetId: print.imageAlt2AssetId,
    avatarAssetId: print.avatarAssetId,
    animatedAssetId: print.animatedAssetId,
    imageUrl: print.imageUrl,
    imageFullUrl: print.imageFullUrl,
    imageAvatarUrl: print.imageAvatarUrl,
  };

  const existing = await tx.print.findUnique({ where: { sourceKey: print.sourceKey } });
  if (existing) {
    await tx.print.update({ where: { sourceKey: print.sourceKey }, data });
    report.updated.prints += 1;
  } else {
    await tx.print.create({ data: { ...data, sourceKey: print.sourceKey } });
    report.created.prints += 1;
  }
}