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
import { NON_OFFICIAL_SET_CODES } from '../src/common/card-legality';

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

// --- Card sets (16) and boosters (16) ---------------------------------------
// The source carries only the set code, so the display names are kept here.
// releaseDate stays null: no date field exists in any mock file (design D9).
//
// Each set also gets one booster: the set's product, named after the set. A
// booster's contents are resolved at request time by joining its set, so no
// composition row is written — `booster_card` stays empty (design D1, D2).
const CARD_SETS = [
  { code: 'DOP', name: 'Dawn of Perim' },
  { code: 'ZOTH', name: 'Zenith of the Hive' },
  { code: 'SS', name: 'Silent Sands' },
  { code: 'MI', name: 'Beyond the Doors' },
  { code: 'ROTO', name: 'Rise of the Oligarch' },
  { code: 'TOTT', name: 'Turn of the Tide' },
  { code: 'FUN', name: 'Forged Unity' },
  { code: 'AU', name: 'Alliance Unraveled' },
  { code: 'FAS', name: 'Fire and Stone' },
  { code: 'OP1', name: 'Organized Play 1' },
  { code: 'PE1', name: 'Premium Edition 1' },
  { code: 'BR', name: 'Beyond Rare' },
  { code: 'LR', name: 'League Rewards' },
  { code: 'PROMO', name: 'Promotional' },
  { code: 'DATA', name: 'Datamined' },
  { code: 'PROTO', name: 'Prototype' },
];

// --- Deck formats (3) and their rules ---------------------------------------
// The rules of a format are DATA (design D4): a corrected limit is an edit to
// this seed and a re-run, not a code change and a release.
//
// The values were checked against the official rules of the game (task 5.5):
// a deck holds one Creature, one Battlegear and one Mugic per creature, the
// number of creatures being what the format's name says, exactly twenty
// Attacks whose total build cost does not exceed twenty, exactly ten
// Locations, and at most two cards of the same name.
//
// The Mugic allowance is not here: it is derived from the creatures in the
// deck (design D7).
const DECK_FORMATS = [
  { slug: 'six-vs-six', name: '6v6', maxCreatures: 6, maxBattlegear: 6 },
  { slug: 'three-vs-three', name: '3v3', maxCreatures: 3, maxBattlegear: 3 },
  { slug: 'one-vs-one', name: '1v1', maxCreatures: 1, maxBattlegear: 1 },
].map((format) => ({
  ...format,
  maxAttacks: 20,
  maxBuildPoints: 20,
  maxCopiesPerCard: 2,
  maxLocations: 10,
}));

// The card types a deck may hold. A format that did not allow Mugic, for
// instance, would leave it out of this list.
const DECK_PERMITTED_CARD_TYPES = [
  'creature',
  'attack',
  'battlegear',
  'mugic',
  'location',
];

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
    const set = await prisma.cardSet.upsert({
      where: { code: row.code },
      update: row,
      create: row,
    });
    // A prototype set was never sold, so it has no booster. The set itself
    // stays: its cards are still shown in the catalogue (see card-legality).
    if (NON_OFFICIAL_SET_CODES.includes(row.code)) {
      await prisma.booster.deleteMany({ where: { code: row.code } });
      continue;
    }
    await prisma.booster.upsert({
      where: { code: row.code },
      update: { setId: set.id, name: set.name },
      create: { code: row.code, name: set.name, setId: set.id },
    });
  }

  // Deck formats, their rules and the card types they permit.
  const permittedTypes = await prisma.cardType.findMany({
    where: { slug: { in: DECK_PERMITTED_CARD_TYPES } },
    select: { id: true, slug: true },
  });
  if (permittedTypes.length !== DECK_PERMITTED_CARD_TYPES.length) {
    throw new Error(
      `a permitted card type is missing: expected ${DECK_PERMITTED_CARD_TYPES.length}, found ${permittedTypes.length}`,
    );
  }
  const permittedIds = permittedTypes.map((t) => t.id);

  for (const format of DECK_FORMATS) {
    const row = await prisma.deckFormat.upsert({
      where: { slug: format.slug },
      update: { name: format.name },
      create: { slug: format.slug, name: format.name },
    });

    const rule = {
      maxCreatures: format.maxCreatures,
      maxBattlegear: format.maxBattlegear,
      maxAttacks: format.maxAttacks,
      maxBuildPoints: format.maxBuildPoints,
      maxCopiesPerCard: format.maxCopiesPerCard,
      maxLocations: format.maxLocations,
    };
    await prisma.deckFormatRule.upsert({
      where: { formatId: row.id },
      update: rule,
      create: { formatId: row.id, ...rule },
    });

    // The permitted types are authoritative from this seed: a type no longer
    // listed is removed, so the row set cannot drift from the list above.
    await prisma.deckFormatCardType.deleteMany({
      where: { formatId: row.id, cardTypeId: { notIn: permittedIds } },
    });
    for (const cardTypeId of permittedIds) {
      await prisma.deckFormatCardType.upsert({
        where: { formatId_cardTypeId: { formatId: row.id, cardTypeId } },
        update: {},
        create: { formatId: row.id, cardTypeId },
      });
    }
  }

  const [
    cardTypes,
    rarities,
    tribes,
    elements,
    cardSets,
    boosters,
    boosterCards,
    deckFormats,
    deckFormatRules,
    deckFormatCardTypes,
    cards,
    prints,
  ] = await Promise.all([
    prisma.cardType.count(),
    prisma.rarity.count(),
    prisma.tribe.count(),
    prisma.element.count(),
    prisma.cardSet.count(),
    prisma.booster.count(),
    // The composition table stays empty: a booster's contents are resolved at
    // request time, never stored (design D2).
    prisma.boosterCard.count(),
    prisma.deckFormat.count(),
    prisma.deckFormatRule.count(),
    prisma.deckFormatCardType.count(),
    // The seed never loads card data — `npm run db:import` does that.
    prisma.card.count(),
    prisma.print.count(),
  ]);

  console.log('Reference data seeded:');
  console.log(`  card_type   ${cardTypes} (expected 5)`);
  console.log(`  rarity      ${rarities} (expected 6)`);
  console.log(`  tribe       ${tribes} (expected 6)`);
  console.log(`  element     ${elements} (expected 4)`);
  console.log(`  card_set    ${cardSets} (expected 16)`);
  console.log(
    `  booster     ${boosters} (expected ${CARD_SETS.length - NON_OFFICIAL_SET_CODES.length})`,
  );
  console.log(`  booster_card ${boosterCards} (expected 0)`);
  console.log(`  deck_format ${deckFormats} (expected 3)`);
  console.log(`  deck_format_rule ${deckFormatRules} (expected 3)`);
  console.log(`  deck_format_card_type ${deckFormatCardTypes} (expected 15)`);
  console.log(`  card        ${cards}`);
  console.log(`  print       ${prints}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });