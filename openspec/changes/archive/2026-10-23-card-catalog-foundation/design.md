# Design

## Context

The backend is a NestJS 11 skeleton: `prisma@7` is present only as a devDependency, there is no `schema.prisma`, no `.env`, and no database. There is no migration history to preserve and no existing schema to stay compatible with.

The shape of `mock/*.json` — five files, 1,478 records, every value a string — has been analyzed; the findings table is in `proposal.md`. Three of them drive the model:

1. **Reprints are the norm.** 1,478 rows resolve to 1,372 designs. `PE1` reissues `DOP` (30), `SS` (24), `ZOTH` (14). A flat table cannot hold a stable card identity and set-scoped data simultaneously.
2. **The vocabularies are open.** Tribes, rarities, elements and sets are live game data. Enums would require a migration to add a tribe — unacceptable for a reference table.
3. **The five card types share almost no fields.** Creature Disciplines, Mugic cost, attack damage and location initiative are mutually exclusive per card.

Verified pairing rule, for the import change that will follow: `name + type` as canonical identity with a numeric-attribute fingerprint as drift detection collapses all 106 duplicate groups into pairs and splits **zero** of them, and no two genuinely different cards share `name + type`.

## Goals / Non-Goals

**Goals:**
- A normalized PostgreSQL model that a later import can populate without needing a schema change.
- Card identity, edition, vocabulary and type-specific attributes as separable concerns.
- Reference data present as queryable rows after setup, seeded from values actually observed in the source.
- Every design decision traceable to a measured fact about the data.

**Non-Goals:**
- Loading any card data. `Card` and `Print` stay empty in this change.
- Any REST endpoint, controller, service or DTO.
- Importing `mock/`, re-running safely, or reporting data-quality anomalies — that is the next change.
- Correcting errata, resolving images, or inventing booster composition.

## Decisions

### D1 — `Card` and `Print` are separate entities

`Card` holds conceptual identity and attributes. `Print` holds everything specific to one set's edition.

```
                     +-------------+
                     |  CardType   |  Creatures/Attacks/Mugic/Battlegear/Locations
                     +------+------+
                            | 1
                            |
  +---------+  1        +---v---------+ 1        +---------+
  |  Tribe  +----------+    Card     +----------+  Print   |
  +---------+  n        +---+-------+ n        +----+----+
                            |  |                    | n
       +----------+---------+  +---------+    +-----v------+
       |          |                   |       |  CardSet   |
  +----v---+ +----v----+ +---v--------+       +------------+
  |Creature| | Attack  | | Mugic      |
  |Profile | | Profile | |Profile     | +-----------+ +---------+
  +---------+ +----+---+ +------------+ |Battlegear | |Location |
                     |  n               |Profile    | |Profile  |
                +----v------+           +-----------+ +---------+
                | CardEnergy|
                +----+------+
                     | n
                +----v------+          +---------+
                |  Element  +----------+ CardSet |
                +-----------+          +---------+
```

**Rationale.** 106 designs are reprinted. Only this split lets a later change answer "which sets is this card in" and lets a collection count copies by design rather than by edition. It also means `Fighters' Fanfare` — whose rules text genuinely differs between SS and PE1 — has somewhere to keep both versions.

**Alternatives rejected.** *Flat table per print* — forces a non-stable card identity, produces duplicate search results, and cannot express set membership; rejected during exploration. *Card + Set without Print* — collapses editions and loses which set a collector number belongs to. *Card + Print + Set with an explicit reprint-of edge* — the reprint edge is derivable from `Print` and is only needed by booster work, which is out of scope; deferred rather than modelled.

### D2 — Rarity, set and imagery belong to `Print`, not `Card`

**Rationale.** Rarity is a property of an edition: `Lucky Shot` is Ultra Rare in both DOP and PE1, but `Ash Torrent` is Uncommon in DOP *and* MI, while other cards change rarity between editions. `Allmageddon` is Super Rare in both. Rarity on `Card` would force choosing one and lose the other. Same argument for collector number and artwork, which differ per printing.

**Consequence.** A query for "all Common cards" is a join across `Print`, not a column filter on `Card`. Accepted.

### D3 — Tribe is referenced twice, never on `Card`

`CreatureProfile.tribeId` and `MugicProfile.tribeId`. A single `tribeId` on `Card` would be null for 691 of 1,478 records, since attacks, battlegear and locations have no tribe field at all.

Creatures additionally carry a loyalty flag whose source value is the literal
`"1"` (same shape as `unique` and `legendary`), modelled as a plain `isLoyal`
boolean. The tribe-valued case is **battlegear**, not creatures: its `loyal` holds
a tribe name (`UnderWorld`, `Danian`, …) and is modelled as `BattlegearProfile`
`.loyalTribeId`. Corrected during the import change; see its design D7b.

### D4 — Type attributes live in 1:1 profile tables

`CreatureProfile`, `AttackProfile`, `MugicProfile`, `BattlegearProfile`, `LocationProfile`, each keyed by `cardId` as both PK and FK.

**Rationale.** The real cardinality is at most one profile of a card's own type, so this is the normalized form rather than an arbitrary split. It keeps `Card` readable and stops `power` (a Discipline) from being confusable with `base` (printed damage).

**Alternative rejected.** *~20 nullable columns on `Card`* — each row carries ~19 guaranteed nulls, and type-specific column groups are never queried together.

### D5 — Energy cost is a relation, not four columns

`CardEnergy(cardId, elementId, amount)` with `@@unique([cardId, elementId])`.

**Rationale.** Confirmed with the user that `fire`/`air`/`earth`/`water` are elemental energy cost, not damage — `Ash Torrent` = `fire:5, earth:5` = 5 Ember + 5 Diamond, matching Mugic's own `notes` notation. Only attacks populate them today (195/323), but a relation table is what lets creatures acquire cost later without a schema change, which the deck builder will need. The original `*_damage` naming was deliberately dropped because it would encode the wrong semantics permanently.

**Trade-off accepted.** Four indexed integer columns would query marginally faster for current data. Rejected for the extension path.

### D6 — Lookup tables, no enums

`CardType`, `Tribe`, `Rarity`, `Element`, `CardSet` are rows with a unique `slug`/`code`. `Rarity` additionally carries `displayName` and `colorHex` — the user's `rarity_display` and `rarity_color` fields, which are presentation data belonging to the reference record.

Adding a tribe must never require a migration. That is the whole reason these are tables.

### D7 — Reference data is seeded from observed values

| Table | Seeded rows | Source |
|---|---|---|
| `CardType` | 5 | Creatures, Attacks, Mugic, Battlegear, Locations |
| `Rarity` | 6 | Common 355, Rare 330, Super Rare 312, Uncommon 255, Ultra Rare 118, Promo 28 |
| `Tribe` | 6 | OverWorld 190, UnderWorld 170, Mipedian 158, Danian 145, M'arrillian 71, Generic 51 |
| `Element` | 4 | Earth 161, Water 153, Fire 122, Air 117 |
| `CardSet` | 16 | DOP 234, AU 246, MI 223, TOTT 102, FUN 102, ROTO 101, ZOTH 100, SS 100, PE1 70, PROMO 30, PROTO 20, LR 20, OP1 20, FAS 17, BR 11, DATA 5 |

**Records with an absent value are not represented by a fabricated row.** 80 records carry no rarity and one carries the tribe marker `"?"`; those fields stay `NULL`. `Rarity.colorHex` is seeded as a placeholder palette so the frontend has something to render — it is the only invented value in the schema, and changing it later needs no migration.

**Rationale.** Seeding makes the reference tables queryable immediately without loading any card data, which is what this change is scoped to. Deriving the row lists by hand rather than by reading `mock/` at seed time keeps the seed deterministic and reviewable.

### D8 — Booster tables exist but stay empty

`Booster` and `BoosterCard` with nullable `quantity` and `odds`.

**Rationale.** No booster, pack or per-set card-list file exists in `mock/`. The structures are created because they were asked for, but nothing populates them, and a reprint edge between sets must never be readable as pack contents. Nullable quantity/odds means an empty booster is representable without fabricated numbers.

### D9 — Fields with no source are created empty and documented

**Rationale.** `CardSet.releaseDate` has no source — no date field exists in any of the five files. The column is created so the reference table is complete, and is documented as a known gap. Same principle for `Card.sourceId`, `Print.sourceCollectorNumber`, `Card.fingerprint` and `Print.setSizeHint`: all reserved for the import, all documented as reserved.

## Field mapping

Reserved for the import change; recorded here so the columns exist for the right reason.

| Source | Target | Note |
|---|---|---|
| `type` | `Card.cardTypeId` → `CardType` | plural label normalised to slug |
| `name` | `Card.name` | required |
| — | `Card.code` | generated slug, unique |
| — | `Card.sourceId` | original source identifier (reserved) |
| — | `Card.fingerprint` | numeric-attribute hash, drift detection (reserved) |
| `ability` | `Card.ability` | verbatim, incl. `{{MC}}` tokens |
| `flavortext` | `Card.flavorText` | |
| `artist` | `Card.artist` | |
| `unique` `"1"` | `Card.isUnique` | boolean |
| `animated` `"1"` | `Card.isAnimated` | boolean |
| `exclusive` | `Card.exclusive` | raw string; `"undefined"` in 35 records |
| — | `Card.isActive` | defaults true; no source |
| `id` `"87/232"` | `Print.collectorNumber` + `.sourceCollectorNumber` + `.setSizeHint` | numerator parsed, raw retained |
| `set` | `Print.setId` → `CardSet` | nullable; 77 records blank |
| `rarity` | `Print.rarityId` → `Rarity` | nullable; 80 records blank |
| `image`/`thumb`/`splash`/`alt`/`alt2`/`avatar` | `Print.*AssetId` | opaque source values |
| `ic`/`if`/`ia` | `Print.imageUrl`/`imageFullUrl`/`imageAvatarUrl` | the only real URLs present |
| `tribe` (creature) | `CreatureProfile.tribeId` | |
| `courage`,`power`,`wisdom`,`speed`,`energy` | `CreatureProfile.*` | ints, range 15–130 |
| `mugicability` | `CreatureProfile.mugicCounters` | 0–3 |
| `brainwashed` | `CreatureProfile.isBrainwashed` + `.brainwashedEffect` | |
| `loyal` (creature) | `CreatureProfile.isLoyal` | source value is the literal `"1"` — a flag, not a tribe (corrected during the import change) |
| `loyal` (battlegear) | `BattlegearProfile.loyalTribeId` | source value is a tribe name |
| `legendary` (creature) | `CreatureProfile.isLegendary` | |
| `gender` | `CreatureProfile.gender` | multi-valued, kept raw |
| `bp` | `AttackProfile.buildPoints` | semantics unverified — see Open Questions |
| `base` | `AttackProfile.baseDamage` | |
| `fire`,`air`,`earth`,`water` | `CardEnergy` rows | energy cost, not damage |
| `tribe` (mugic) | `MugicProfile.tribeId` | `"?"` left null |
| `cost` | `MugicProfile.cost` | string; `X`/`x` preserved |
| `notes` | `MugicProfile.costNotes` | raw notation preserved |
| `legendary` (battlegear) | `BattlegearProfile.isLegendary` | |
| `initiative` | `LocationProfile.initiative` | |
| `elements` | `CardElement` rows | comma-joined source split into rows |

**Unmapped — recorded, not modelled:** `tags` (scraped related-card link, `Flash Kick → Dagger`), `loki` (row index), `meta` (byte-identical object on all 1,478 rows), `shownotes` (abandoned normalization, 5/199 filled — superseded by `costNotes`).

**Known gaps carried forward:**
- No `set_release_date` source anywhere.
- Energy cost exists only for attacks (195/323) and Mugic (196/199); creatures, battlegear and locations have none, so deck-legality validation is not yet possible.
- 77 records have no set and cannot appear in any set-filtered result.
- Both image systems are incomplete; a card may have no usable URL.

## Risks / Trade-offs

- **`Card` and `Print` are empty after this change** → the database has no card rows until the import change lands. Expected for this scope, but it means nothing in the running application changes as a result.
- **Rarity filtering becomes a join rather than a column filter** → costs an index on `Print.rarityId`; acceptable at 1,478 rows.
- **Errata has nowhere to be reconciled** → `Fighters' Fanfare` will show different rules text per edition. Correct for a collector's catalog; a later consumer decides which to display.
- **`CardEnergy` is sparse and currently empty** → the multi-valued join costs more than four columns would. Accepted per D5.
- **`prisma` is a devDependency today** → must move to runtime dependencies, or the generated client will not resolve at runtime.
- **`Rarity.colorHex` is a placeholder palette** → the frontend will render approximate colours until design signs off. No migration needed to change it.
- **Seeded row counts are hand-derived from a one-time analysis** → if `mock/` changes, the seed does not. The import change must reconcile reference data rather than assume it.

## Migration Plan

1. Move `prisma` and `@prisma/client` to runtime dependencies.
2. Add `.env` (gitignored) and `.env.example` with `DATABASE_URL` and any Prisma client variables.
3. Provision a local PostgreSQL database for this project.
4. Author `prisma/schema.prisma` and generate the initial migration.
5. `prisma migrate deploy` against a **new, empty** database. This first migration is additive from empty — no destructive statement runs against any existing database.
6. Run the seed to populate reference tables.
7. **Rollback:** the schema is additive, so rollback is dropping the database and re-creating it. `mock/*.json` is never modified, so nothing is lost.

## Open Questions

- **`bp` / `buildPoints` semantics.** Values are 0–5 and uncorrelated with `base`. Stored as imported and depended on by nothing, so it can be resolved against the physical cards later without affecting this design.
- **Creature / Battlegear / Location energy cost.** Absent from the source. Where it will come from is a deck-builder question; `CardEnergy` is the intended home if it is ever supplied.
- **`CardSet.releaseDate`.** Whether it should come from a maintained manual source or be dropped. Nothing consumes it yet.
- **`Rarity.colorHex` palette.** Seeded as a placeholder; final values are a design decision requiring no migration.