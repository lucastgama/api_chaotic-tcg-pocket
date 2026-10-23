/**
 * Reference-data seed.
 *
 * Populates ONLY the lookup tables, from the values actually observed in
 * `mock/*.json`. No card data is loaded — `Card` and `Print` stay empty; the
 * import is a separate change.
 *
 * Counts and values come from design D7 in
 * openspec/changes/card-catalog-foundation/design.md.
 *
 * Every write is an upsert keyed on the natural slug/code, so re-running the
 * seed neither duplicates rows nor errors (task 3.6).
 *
 * Deliberately NOT seeded:
 *   - A rarity row for the blank value seen on 80 records -> those stay NULL.
 *   - A tribe row for the "?" marker seen on 1 record     -> that stays NULL.
 *   - Any booster or booster composition                -> no source data exists.
 *   - Any CardSet.releaseDate                           -> no date field exists.
 */
import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client';

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL as string }),
});

// --- Card types (5) ---------------------------------------------------------
const CARD_TYPES = [
  { slug: 'creature', name: 'Creatures' },
  { slug: 'attack', name: 'Attacks' },
  { slug: 'mugic', name: 'Mugic' },
  { slug: 'battlegear', name: 'Battlegear' },
  { slug: 'location', name: 'Locations' },
];

// --- Rarities (6) -----------------------------------------------------------
// colorHex is a PLACEHOLDER palette (design D7) — the only invented value in
// the schema. Changing it later needs no migration.
const RARITIES = [
  { slug: 'common', name: 'Common', displayName: 'Common', colorHex: '#B8B8B8' },
  { slug: 'uncommon', name: 'Uncommon', displayName: 'Uncommon', colorHex: '#5FB85F' },
  { slug: 'rare', name: 'Rare', displayName: 'Rare', colorHex: '#4A90D9' },
  { slug: 'super-rare', name: 'Super Rare', displayName: 'Super Rare', colorHex: '#C9A227' },
  { slug: 'ultra-rare', name: 'Ultra Rare', displayName: 'Ultra Rare', colorHex: '#9B59B6' },
  { slug: 'promo', name: 'Promo', displayName: 'Promo', colorHex: '#E67E22' },
];

// --- Tribes (6) -------------------------------------------------------------
// "?" is excluded on purpose: it is an unrecognised marker, not a tribe.
const TRIBES = [
  { slug: 'overworld', name: 'OverWorld' },
  { slug: 'underworld', name: 'UnderWorld' },
  { slug: 'mipedian', name: 'Mipedian' },
  { slug: 'danian', name: 'Danian' },
  { slug: 'marrillian', name: "M'arrillian" },
  { slug: 'generic', name: 'Generic' },
];

// --- Elements (4) -----------------------------------------------------------
const ELEMENTS = [
  { slug: 'fire', name: 'Fire' },
  { slug: 'air', name: 'Air' },
  { slug: 'earth', name: 'Earth' },
  { slug: 'water', name: 'Water' },
];

// --- Card sets (16) ---------------------------------------------------------
// No human-readable expansion names exist in the source, so `name` stays null.
// releaseDate stays null: no date field exists in any mock file (design D9).
const CARD_SETS = [
  'DOP', 'AU', 'MI', 'TOTT', 'FUN', 'ROTO', 'ZOTH', 'SS',
  'PE1', 'PROMO', 'PROTO', 'LR', 'OP1', 'FAS', 'BR', 'DATA',
].map((code) => ({ code }));

async function main() {
  for (const row of CARD_TYPES) {
    await prisma.cardType.upsert({ where: { slug: row.slug }, update: row, create: row });
  }
  for (const row of RARITIES) {
    await prisma.rarity.upsert({ where: { slug: row.slug }, update: row, create: row });
  }
  for (const row of TRIBES) {
    await prisma.tribe.upsert({ where: { slug: row.slug }, update: row, create: row });
  }
  for (const row of ELEMENTS) {
    await prisma.element.upsert({ where: { slug: row.slug }, update: row, create: row });
  }
  for (const row of CARD_SETS) {
    await prisma.cardSet.upsert({ where: { code: row.code }, update: row, create: row });
  }

  const [cardTypes, rarities, tribes, elements, cardSets, cards, prints] =
    await Promise.all([
      prisma.cardType.count(),
      prisma.rarity.count(),
      prisma.tribe.count(),
      prisma.element.count(),
      prisma.cardSet.count(),
      // These two must stay empty — no card import happens in this change.
      prisma.card.count(),
      prisma.print.count(),
    ]);

  console.log('Reference data seeded:');
  console.log(`  card_type   ${cardTypes} (expected 5)`);
  console.log(`  rarity      ${rarities} (expected 6)`);
  console.log(`  tribe       ${tribes} (expected 6)`);
  console.log(`  element     ${elements} (expected 4)`);
  console.log(`  card_set    ${cardSets} (expected 16)`);
  console.log(`  card        ${cards} (expected 0)`);
  console.log(`  print       ${prints} (expected 0)`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });