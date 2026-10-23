# Design

## Context

The catalog schema is live. 16 tables exist in PostgreSQL, the reference
vocabularies are seeded (5 card types, 6 rarities, 6 tribes, 4 elements,
16 sets), and `card` and `print` are empty. `src/` is still the NestJS
`Hello World!` scaffold — there is no module, service or database client wired
into the application.

The model decisions are fixed by the archived `card-catalog` change and are not
re-litigated here. The full field mapping for every source column is recorded in
that change's `design.md`; this design only covers what the import and the API
add.

Measurements from `mock/*.json`, re-verified for this change:

```
1,478 source rows  ->  1,372 distinct card designs  ->  1,478 prints
  106 designs are reprints across two sets
   77 records have neither set nor collector number
   92 records have no collector number
1,389 records carry a usable image URL; 42 carry only an opaque asset id
1,804 distinct URLs, all on i.imgur.com
0 booster or pack columns among the 46 source columns
```

## Goals / Non-Goals

**Goals:**
- A repeatable import that turns the source into 1,372 cards and 1,478 prints,
  verified against those exact numbers.
- Re-runs that provably do not duplicate, including for the 77 records that
  carry no set and no collector number.
- A report that makes data loss and dirty data visible.
- `GET /cards` and `GET /cards/:id` over the result, with the five filters.
- Images as stored URLs, with no network access during import.

**Non-Goals:**
- Downloading, mirroring or uploading images. S3 comes later.
- Booster anything. No source data exists.
- Write endpoints, ownership, authentication, deck building.
- Fixing the source data. `mock/` is read-only and errata is preserved.

## Decisions

### D1 — `print.sourceKey`: a non-null idempotency key

The existing `@@unique([cardId, setId, collectorNumber])` cannot be used as an
upsert key for 77 records. Postgres treats `NULL` as distinct from `NULL` in
unique constraints, so for those records the constraint admits unlimited rows —
and an upsert keyed on it would never match, inserting a duplicate edition on
every run.

Verified: those 77 records are all distinct designs (zero collisions by name and
type), so each produces exactly one edition. The ambiguity is purely in the key.

**Decision.** Add a non-null, unique `source_key` to `print`, computed
deterministically per source row:

```
sourceKey = slug(normalizedName) + "|" + cardTypeSlug + "|" + (setCode ?? "") + "|" + (collectorNumber ?? "")
```

Because the set and number collapse to empty strings rather than NULL, the key
is total — every source row has exactly one key, and no two rows share one.
Idempotency then rests on a real unique constraint instead of application-side
NULL-aware lookups.

**Alternative rejected.** *Application-side NULL-aware lookup* — works for
today's data (verified no collisions) but is silently wrong the moment a card has
two editions that both lack a set and a number. It makes correctness accidental.

### D2 — Card identity is `name + type`; the fingerprint only detects drift

Confirmed empirically against the data: this pairing yields exactly 1,372
designs, splits zero of the 106 reprint groups, and finds zero distinct cards
sharing a name and type.

The fingerprint (`md5` over the numeric attributes for that card's type) is
computed and stored, but **not** used as identity. `Fighters' Fanfare` has
genuinely different rules text in SS and PE1, so a text-based key would split it;
and if a creature is ever reprinted with rebalanced stats, a stats-based key
would split that too. `name + type` survives both.

On re-import, a stored fingerprint that no longer matches its source is
**reported as drift**, not acted on. Silent re-splitting or silent acceptance are
both wrong.

### D3 — Import runs in a transaction per source file, with upserts

Each of the five files is processed in order. Within a file, records are
grouped by `name + type` so all of a design's source rows resolve to one card in
one pass, then each row becomes a print upserted on `sourceKey`.

Files run in separate transactions so one malformed file cannot leave a
half-applied import. The run is resumable: re-running after a failure re-processes
only what was not committed.

**Trade-off accepted.** Per-file transactions mean a crash mid-file rolls that
file back entirely. Finer granularity would need per-record transactions, which
is markedly slower across 1,478 upserts and buys nothing here.

### D4 — Unmapped vocabulary values are registered, unknown placeholders are not

The distinction matters for 80 records with no rarity and 1 with tribe `"?"`:

| Source value | Action |
|---|---|
| A real value with no reference row (e.g. a set code not yet seeded) | Register it, then link it |
| An empty or blank value | Leave NULL; register nothing |
| A recognised placeholder (`"undefined"`, `"?"`) | Leave NULL, register nothing, **report as an anomaly** |

Registering a row for `"?"` would put a fake tribe into a table the frontend
reads. Registering a row for `""` would invent a rarity. Both are fabrication.

### D5 — Images are URLs only; the import makes no network calls

`ic`, `ia` and `if` map to `print.image_url`, `print.image_avatar_url` and
`print.image_full_url`. `image`, `thumb`, `splash`, `alt`, `alt2`, `avatar` and
`animated` map to the `*_asset_id` columns, which are opaque identifiers and not
URLs.

The import performs zero HTTP requests. Downloading 1,804 files from an external
host would make the import slow, rate-limited and failure-prone, and would couple
catalogue loading to a third party's uptime for no benefit. The 42 records with
no URL are reported as a gap.

### D6 — `GET /cards` filters through `print`, and de-duplicates

Rarity and set are properties of an **edition**, not of a card. Filtering by
either is therefore a join across `print`, and a card with editions in two sets
must appear **once**.

This is the practical reason the Card/Print split exists, and it is the part
most likely to be implemented wrong. The query filters on `print` with a
`DISTINCT`/`GROUP BY card.id`, or an `EXISTS` subquery per filter. Both give the
same result; `EXISTS` is preferred because it composes cleanly when several
edition-level filters are combined.

Counting totals uses the same predicate, so `meta.total` always matches the rows
actually returned rather than counting editions.

**Trade-off accepted.** `EXISTS` subqueries are not as index-friendly as a
denormalised column. At 1,372 cards this is irrelevant; it would matter in the
tens of millions.

### D7 — Tribe filtering spans two relations

Tribe lives on `creature_profile` and `mugic_profile`, never on `card` (only
creatures and Mugic have it). A tribe filter therefore checks both relations. A
creature carrying two tribes is not possible today, so OR-semantics across the
two relations is unambiguous.

### D7b — `loyal` means different things on creatures and on battlegear

**Corrected during implementation.** An earlier draft of this design put a
`loyalTribeId` on `CreatureProfile`, on the assumption that a creature's `loyal`
field held a tribe name. The source contradicts that:

```
creatures   loyal = "1"                     on 92 records  -> a boolean flag
battlegear  loyal = "UnderWorld", "Danian", "M'arrillians or Minions"  -> a tribe
```

A creature's `loyal` is the literal `"1"`, identical in shape to `unique` and
`legendary`. Only battlegear carries a tribe there. The earlier reading came from
inspecting the union of `loyal` values across both files, where the battlegear
tribe names masked the creatures' `"1"`.

**Decision.** `CreatureProfile.isLoyal` stays a plain flag and no longer carries a
tribe reference. `BattlegearProfile` gains `loyalTribeId`, which is where the data
actually is. Migration
`20261023121441_move_loyal_tribe_to_battlegear` drops the unused creature column
and adds the battlegear one; the dropped column was verified to be NULL on every
row, so no data is lost.

**Consequence to keep in mind.** Battlegear's `loyal` includes
`"M'arrillians or Minions"`, which is not the seeded tribe `M'arrillian`. Under
design D4 it is left NULL and reported as an unregistered reference rather than
registered, because seeding a near-duplicate tribe would put a value in a table
the API serves that no other record uses.

### D8 — Anomalies are collected, not thrown

Dirty data is a property of the source, not an import failure. The import
collects anomalies into a structured report and continues, rather than aborting.
Only a record with no usable identity — no name — is fatal to that record.

Report shape:

```json
{
  "processed": 1478, "created": 0, "updated": 0, "skipped": 0, "errored": 0,
  "cards": 1372, "prints": 1478,
  "anomalies": { "placeholderValue": 36, "blankReference": 0, "fingerprintDrift": 0 },
  "unmappedFields": ["tags", "loki", "meta", "shownotes"],
  "gaps": ["no booster source data", "no energy cost for creature/battlegear/location"],
  "recordsWithoutImageUrl": 42
}
```

### D9 — The report is the acceptance test

The import's expected output is known in advance: 1,478 processed, 1,372 cards,
1,478 prints. Those numbers are asserted by the import's tests, so "the import
works" is a checkable claim rather than an eyeball of the database.

## Risks / Trade-offs

- **`sourceKey` depends on the source key staying stable** — if a card is renamed
  upstream, it becomes a new card and the old one persists. Mitigation: reported
  by drift detection, and `card.is_active` exists to soft-hide strays.
- **Pairing is by name, so a renamed reprint splits into two cards** — same
  consequence as above. Accepted: there is no stable upstream identifier to do
  better with, and inventing one would be worse.
- **80 records keep a NULL rarity and 23 have no set** — they will not appear in
  rarity- or set-filtered results. Correct, but it means a filter can return
  fewer cards than the total. Documented in the API so clients do not treat it
  as a bug.
- **`ic`/`ia`/`if` are third-party imgur URLs** — they can disappear or be
  removed. Accepted for this change; S3 migration is the fix and is explicitly
  deferred.
- **The 42 records without any image URL render image-less** — reported, not
  filled with a constructed link.
- **The API is read-only and unauthenticated** — correct for a public catalogue,
  but it must not grow write endpoints without adding authentication.
- **`pkg: import` of the Prisma client needs an adapter** — Prisma 7 requires
  `@prisma/adapter-pg`; the seed already demonstrates the wiring.

## Migration Plan

1. Add `source_key` to `print` as an additive migration. Existing rows are empty
   (the table is unpopulated), so no backfill is needed; the column is added
   nullable, backfilled by the import, then made non-null with a unique index.
2. Add a `PrismaService` and wire it into `AppModule`.
3. Implement and test the import; run it against the live database.
4. Verify the report matches the expected 1,478 / 1,372 / 1,478.
5. Run the import a second time and verify zero creations.
6. Implement the `Cards` module and its endpoints.
7. **Rollback:** the migration is additive. Dropping `print.source_key` restores
   the previous shape; the import is re-runnable from source, which is never
   modified.

## Open Questions

- **Soft-delete policy for renamed cards.** `card.is_active` exists but the
  import does not yet set it to `false` for anything. Whether the API should
  filter inactive cards by default is deferred until a rename actually occurs.
- **`GET /cards` sort order.** Defaults to collector number within the first
  print; a stable secondary sort is needed for pagination to be correct across
  pages. Deferred to implementation, where it can be measured.
- **Rate limiting on `GET /cards`.** Not required at 1,372 cards; deferred to
  whenever this is exposed publicly.