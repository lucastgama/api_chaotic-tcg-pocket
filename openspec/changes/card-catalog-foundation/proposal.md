# Proposal

## Why

The backend is an unmodified NestJS skeleton: a `Hello World!` controller, `prisma` installed as a devDependency, no `schema.prisma`, and no database at all. Meanwhile the project already owns 1,478 real Chaotic card records in `mock/`, whose shape has been analyzed and found to resist naive persistence — 1,378 of those rows are 1,372 card designs reprinted across sets, and the game's vocabularies (tribes, rarities, elements, sets) are open data rather than a closed set. Without a schema that reflects those realities, every later feature — card detail, filters, the deck builder — inherits the defects of the raw JSON.

This change establishes that schema and nothing else.

## What Changes

- Add a normalized PostgreSQL schema via Prisma with an initial migration. `Card` holds a card's conceptual identity; `Print` holds each set-specific edition, so a card reprinted across sets is one card with multiple prints.
- Model the game's vocabularies as lookup tables — `CardType`, `Tribe`, `Rarity`, `Element`, `CardSet` — with no fixed enumerations, so a new tribe, rarity, element or set can be registered without a schema migration. `Rarity` additionally carries the display name and colour the frontend renders.
- Store type-specific attributes in 1:1 profile tables (`CreatureProfile`, `AttackProfile`, `MugicProfile`, `BattlegearProfile`, `LocationProfile`), because the five card types share almost no fields.
- Model elements as a many-to-many relation (`CardElement`), and attack energy cost as a relation (`CardEnergy`) rather than four columns, so creatures can acquire cost later without a schema change.
- Create `Booster` and `BoosterCard` as schema only. No booster data exists anywhere in `mock/`, so both stay empty and no composition is derived.
- Seed the reference tables with the values actually observed in `mock/`: 5 card types, 6 tribes, 6 rarities, 4 elements and 16 set codes. Records whose source value is absent stay `NULL` rather than being assigned an invented value.

### Data findings that shape the schema

Measured from `mock/` (read-only; no files modified):

| Finding | Consequence for the schema |
|---|---|
| 1,478 rows resolve to 1,372 distinct card designs | Requires the `Card`/`Print` split; a flat table cannot hold a stable `card_id` and set-scoped data at once |
| `Allmageddon` is DOP 87/232 **and** PE1 87; `Fighters' Fanfare` has different rules text in SS vs PE1 | Print carries set, number, rarity, imagery; divergent text is preserved, not reconciled |
| `PE1` reissues `DOP` (30), `SS` (24), `ZOTH` (14) | Sets relate to sets; no reprint-derived booster contents |
| Tribe exists only on creatures (587/588) and Mugic (199/199) — not on attacks, battlegear or locations | Two tribe references (`CreatureProfile`, `MugicProfile`), not one on `Card` |
| `fire`/`air`/`earth`/`water` are elemental energy cost (`Ash Torrent` = 5 Ember + 5 Diamond), confirmed with the user; `base` is printed damage | `CardEnergy(cardId, elementId, amount)` — the original `*_damage` naming would encode the wrong semantics permanently |
| Rarity values: Common 355, Rare 330, Super Rare 312, Uncommon 255, Ultra Rare 118, Promo 28, **blank 80** | 6 seed rows; blank stays `NULL` |
| Tribe values: OverWorld 190, UnderWorld 170, Mipedian 158, Danian 145, M'arrillian 71, Generic 51, **`?` 1** | 6 seed rows; the marker stays `NULL` and is reported as an anomaly |
| Element values: Earth 161, Water 153, Fire 122, Air 117 | 4 seed rows |
| 16 set codes, plus **77 records with no set** | Nullable `Print.setId`; no set invented |
| No date field in any of the five files | `CardSet.releaseDate` created, never populated — recorded as a gap |
| No booster, pack or per-set card-list file exists | `Booster`/`BoosterCard` created and left empty |
| `tags` is a scraped related-card link (`Flash Kick → Dagger`); `loki` is a row index; `meta` is byte-identical on all 1,478 rows; `shownotes` is filled 5/199 | Not modelled; recorded as unmapped |

## Capabilities

### New Capabilities
- `card-catalog`: The persisted model of the Chaotic card catalog — the `Card`/`Print` split, extensible vocabulary tables, type-specific attribute storage, element and energy-cost relations, and the reference data seeded from observed source values.

### Modified Capabilities
- None. No capabilities exist yet in `openspec/specs/`.

## Impact

**Code**
- New: `prisma/schema.prisma`, `prisma/migrations/*`, `prisma/seed.ts`, `.env` (gitignored), `.env.example`, and a local PostgreSQL definition.
- New: `package.json` dependency changes — `prisma` and `@prisma/client` move to runtime dependencies.
- New: database setup and migration instructions in `README.md`.
- Untouched: `mock/*.json` (read-only source of truth), `src/**` application code, `openspec/specs/**`.

**Data**
- One PostgreSQL database. The first migration is additive from empty; no destructive operation runs against any existing database.
- After seeding: 5 card types, 6 tribes, 6 rarities, 4 elements, 16 sets. The `Card` and `Print` tables are empty.

**Out of scope (explicitly not in this change)**
- **Card import.** Nothing reads `mock/*.json` in this change; `Card` and `Print` remain empty. Import, its idempotency guarantees and its data-quality reporting are a separate change.
- **The REST API.** No endpoint, controller, service or DTO is created here.
- Deck Builder, collection/ownership, accounts, authentication, community, ratings, news.
- Booster endpoints or simulation — schema only, no data, no API.
- Image resolution, CDN re-hosting or S3 migration.
- Modifying `mock/`, or reconciling errata between editions.