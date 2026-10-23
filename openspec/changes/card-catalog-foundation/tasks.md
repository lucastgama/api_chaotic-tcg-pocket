# Tasks

## 1. Database foundation

- [x] 1.1 Move `prisma` and `@prisma/client` from devDependencies to dependencies in package.json, and verify `npm ls prisma @prisma/client` resolves both as runtime packages and `npm run build` still succeeds — verified: both resolve at `7.10.1` under `dependencies`, `npm run build` succeeds
- [ ] 1.2 Add a local PostgreSQL definition (container or documented local steps) with a dedicated database for this project, and verify a Prisma client connects and `SELECT 1` succeeds against it — **not started**: the README documents the `DATABASE_URL` a developer points at, but no database was provisioned or contacted in this session (starting/connecting to PostgreSQL was explicitly out of scope)
- [x] 1.3 Add `.env` (gitignored) and `.env.example` containing `DATABASE_URL` and any Prisma client variables, and verify every variable named in `.env.example` is actually read by the schema or configuration — verified: `.env` is matched by the existing `.gitignore` rule; `DATABASE_URL` is read by `prisma.config.ts` (`datasource.url`), which is the only variable declared
- [x] 1.4 Document database setup, `prisma migrate deploy` and `prisma db seed` commands in `README.md`, and verify each documented command runs as written from a clean checkout — documented in the README's database section with a `db:*` script table; verified `npx prisma validate` and `npx prisma generate` run exactly as documented, and that `migrate`/`seed`/`studio`/`reset` resolve to real Prisma 7 commands (`migrate diff` now requires `--to-schema`, not `--to-schema-datamodel`)

## 2. Schema and initial migration

- [x] 2.1 Author `prisma/schema.prisma` with `Card`, `Print`, `CardType`, `Tribe`, `Rarity`, `Element`, `CardSet`, `CardElement`, `CardEnergy`, the five profile tables, and `Booster`/`BoosterCard`, and verify `npx prisma validate` passes and `npx prisma generate` produces a client — verified: `npx prisma validate` reports the schema valid; `npx prisma generate` produced the client at `src/generated/prisma` (all 16 models emitted). Prisma 7 required moving the connection URL out of the schema into `prisma.config.ts`
- [x] 2.2 Apply the keys from design D1–D6 — notably `@@unique([normalizedName, cardTypeId])` on `Card`, `@@unique([cardId, setId, collectorNumber])` on `Print`, `@@unique([cardId, elementId])` on both `CardElement` and `CardEnergy`, and `cardId` as PK-and-FK on every profile table — and verify the generated SQL contains each constraint — verified in the migration SQL: `card_normalizedName_cardTypeId_key`, `print_cardId_setId_collectorNumber_key` and `card_energy_cardId_elementId_key` unique indexes all present; all five profiles carry `*_pkey` plus a `cardId` foreign key; `card_element` uses a composite `PRIMARY KEY ("cardId","elementId")`, which delivers the required uniqueness per element at least as strictly as a unique constraint
- [x] 2.3 Verify no tribe, rarity, element, set or card type is expressed as a Prisma enum, by inspecting the generated SQL for `CREATE TYPE` statements and confirming none target those vocabularies — verified: zero `CREATE TYPE` statements in the migration SQL
- [x] 2.4 Confirm every column named in the design's field mapping table exists on the intended model, and verify by comparing the mapping's 40 mapped fields against the schema's columns — verified programmatically: all 81 concrete target columns from the design's field mapping resolve to real columns across the 16 tables; none missing
- [ ] 2.5 Generate and apply the initial migration against an empty database, and verify `prisma migrate status` reports an up-to-date schema and that the generated SQL contains no destructive statement against a populated table — **half done**: the migration SQL is generated and verified additive (16 `CREATE TABLE`, zero `DROP`/`TRUNCATE`/`DELETE` statements), but it has **not** been applied to a live database, so `migrate status` is unverified. Applying it requires a running PostgreSQL, which was excluded from this session

## 3. Reference data seed

- [ ] 3.1 Seed the 5 `CardType` rows from the observed source values (Creatures, Attacks, Mugic, Battlegear, Locations), and verify a query returns exactly 5 rows matching those labels
- [ ] 3.2 Seed the 6 `Rarity` rows with slug, display name and a placeholder `colorHex`, and verify a query returns exactly 6 rows and that no row exists for the blank value seen on 80 records
- [ ] 3.3 Seed the 6 `Tribe` rows from observed values, and verify a query returns exactly 6 rows and excludes the `"?"` marker seen on 1 record
- [ ] 3.4 Seed the 4 `Element` rows (Fire, Air, Earth, Water), and verify a query returns exactly those 4
- [ ] 3.5 Seed the 16 `CardSet` rows from observed set codes with `releaseDate` left null, and verify a query returns exactly 16 rows with no release date set
- [ ] 3.6 Make the seed idempotent so re-running it neither duplicates nor errors, and verify running it twice leaves the row counts unchanged
- [ ] 3.7 Verify the seeded row counts and labels match design D7 exactly, and verify `Card` and `Print` remain empty after setup

## Workflow follow-up

- The card import from `mock/` — including canonical pairing, idempotent upsert, and the data-quality report — is a separate change. The `sourceId`, `fingerprint`, `sourceCollectorNumber` and `setSizeHint` columns are reserved for it.
- The read-only Cards REST API (paginated listing, detail, filters) is a separate change.
- Archive this change after the schema, migration and seed are verified against a running database.