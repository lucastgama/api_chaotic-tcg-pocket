# Proposal

## Why

The catalog schema and migration are in place, the 16 tables exist, and the
reference vocabularies are seeded — but `card` and `print` are still empty. The
database holds the shape of a catalogue with nothing in it. 1.478 real card
records sit in `mock/` waiting to be loaded, and the frontend has no endpoint to
call: `src/` is still the NestJS `Hello World!` scaffold.

This change fills the tables and exposes the read path over them. The goal is a
populated, queryable database — a working demo of the catalogue — not a finished
API surface.

## What Changes

- Import every record from `mock/*.json` into `card` and `print`, resolving the
  already-seeded `card_type`, `tribe`, `rarity`, `element` and `card_set`
  references, and writing the correct per-type profile and energy-cost rows.
- Pair reprints into a single card with multiple prints. The 1.478 source rows
  resolve to 1.372 distinct designs; 106 designs appear in two sets.
- Carry images as URLs only. The source holds 1.804 distinct `i.imgur.com`
  URLs across `ic`, `ia` and `if`; they are stored on `print`. Nothing is
  downloaded or re-hosted in this change — storage moves to S3 later.
- Make the import repeatable: re-running it must not duplicate cards or prints,
  and must report what it did.
- Report data-quality problems instead of silently discarding records.
- Add `GET /cards`: a paginated, filterable search over the catalogue, with
  filters for name, card type, tribe, rarity and set.
- Add a non-null, unique `sourceKey` on `print`, with a migration.

### Findings that shape this change

Measured from `mock/*.json` (read-only; no source file is modified):

| Finding | Consequence |
|---|---|
| 1.478 rows resolve to 1.372 designs | Import must pair reprints, not insert per row |
| `Allmageddon` is DOP 87/232 **and** PE1 87; `Fighters' Fanfare` has different rules text in SS vs PE1 | Prints are created independently; divergent text is preserved, not reconciled |
| **77 records have neither a set nor a collector number** | `@@unique([cardId, setId, collectorNumber])` cannot protect them — Postgres treats `NULL` as distinct from `NULL`, so re-import would insert 77 duplicate prints every run. `sourceKey` removes the ambiguity |
| 1.389/1.478 records carry a usable image URL; 42 carry only opaque asset ids | URLs are stored where present; the 42 record a gap rather than a fabricated URL |
| 1.804 distinct URLs, all on `i.imgur.com` | Storing URLs only; no download, so the import performs no external HTTP calls |
| Rarity is blank on 80 records; one record has tribe `"?"` | Leave `NULL`; register no vocabulary row for them |
| `exclusive` contains the literal string `"undefined"` 35 times | Stored verbatim, flagged as an anomaly |
| `tags` is a scraped related-card link (`Flash Kick → Dagger`); `loki` is a row index; `meta` is byte-identical on all 1.478 rows | Not imported; listed in the report as unmapped |
| **No booster or pack column exists in any of the 46 source columns** | The search filter is **set**, not booster. A booster filter would always return nothing |
| Creatures, battlegear and locations carry no energy cost | `card_energy` stays empty for them; recorded as a gap, not filled |

## Capabilities

### New Capabilities
- `card-import`: Loading `mock/` into the catalog — reprint pairing, resolution
  of reference values, per-type attribute persistence, repeatable re-runs, and
  reporting of processed, created, updated, skipped and errored records.
- `cards-api`: The read path over the catalogue — `GET /cards` with pagination
  and filters by name, type, tribe, rarity and set, plus single-card retrieval.

### Modified Capabilities
- None. `card-catalog` declares the persisted model, and this change does not
  alter its requirements. It populates what that model already describes. The
  added `print.sourceKey` column is additive and changes no declared behaviour.

## Impact

**Code**
- New: import pipeline under `prisma/` or `src/import/`, plus its tests.
- New: `src/cards/` module (controller, service, DTOs) registered in
  `src/app.module.ts`, plus its tests.
- New: one additive Prisma migration adding `print.source_key`.
- Untouched: `mock/*.json` (read-only source of truth), `openspec/specs/**`.

**API**
- `GET /cards?page=&pageSize=&name=&type=&tribe=&rarity=&set=` — paginated list.
- `GET /cards/:id` — one card with all of its prints.

**Data**
- `card` goes from 0 to 1.372 rows; `print` from 0 to 1.478 rows.
- Profile tables, `card_element` and `card_energy` populated for the records
  that carry data.
- The import performs no external HTTP requests.

**Out of scope (explicitly not in this change)**
- Downloading, re-hosting or migrating images to S3 — URLs only here.
- Booster simulation or any booster filter — no source data exists.
- Deck Builder, collection ownership, user accounts, authentication, community,
  ratings, news feed.
- Write or admin endpoints; the API is read-only over the catalogue.
- Reconciling errata between editions, or editing `mock/` itself.