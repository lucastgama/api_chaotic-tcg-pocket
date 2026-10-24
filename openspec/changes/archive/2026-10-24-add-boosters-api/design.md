# Design

## Context

The catalogue holds 1,478 prints across 16 sets, but the set membership is the
only packaging information the source carries. The source's 46 fields contain no
booster, pack, product or per-set card-list file; the sole related column is
`set`, and every print names its set.

The `booster` and `booster_card` tables exist but hold zero rows, by decision
recorded in the archived `card-catalog` design (D8): the structures were
created because they were asked for, and "a reprint edge between sets must never
be readable as pack contents". The `card-catalog` specification carries the same
constraint as a requirement — *Booster composition is never inferred*.

The frontend's Boosters tab is a stub that renders only a heading, and its own
subtitle reads "Conjunto mais recente" / "Todos os conjuntos" — the app already
treats boosters as sets.

`GET /cards` exists and returns cards whose response shape is fixed by the
`cards-api` specification.

## Goals / Non-Goals

**Goals:**

- One booster per set, with the booster's set recorded on the booster itself.
- A booster's contents resolved at request time, never written down.
- Cards inside a booster validated exactly as the card listing validates them.
- One implementation of the card response shape, so the two endpoints cannot
  drift apart.

**Non-Goals:**

- Pack quantities and draw odds. No source provides them; the schema's
  nullable columns stay null and the API states no quantity.
- Several boosters for one set. No source distinguishes them, and inventing a
  split would be fabricating pack structure.
- A composition table that maps boosters to cards. That is precisely the
  artefact the `card-catalog` requirement forbids.
- Read endpoints for card collections, decks or booster packs as physical
  objects. This is a catalogue of products, not of physical packs.

## Decisions

### D1 — A booster is the product of a set, and the booster row points at it

One booster per set: `booster.code` is the set's code, `booster.setId` is the
set, and the booster's contents are the set's cards.

**Rationale.** The set is the only unit the source groups cards by, and
`booster.setId` exists precisely to link a product to a set. The frontend
already calls these "conjuntos". Sixteen boosters fall out of sixteen sets, and
each set's card count is already a fact in the catalogue — 246 for AU, 234 for
DOP, 5 for DATA.

**Alternatives rejected.** *Serve the endpoint straight from `card_set`, with no
`booster` row.* Cheaper, but it leaves the `booster` table permanently dead and
makes "a set with two products" impossible without a code change.
*One booster per reprint group, or per rarity.* No source distinguishes those
groupings; both would fabricate pack structure.

**Consequence.** The booster list can never contain a product that has no set.
When real booster data arrives, `booster.setId` is already nullable, so a
product spanning sets can be registered without a migration.

### D2 — Contents are resolved by joining, and the composition table stays empty

A booster's cards are resolved at request time: booster → set → print → card.
No row is ever written to `booster_card`.

**Rationale.** The `card-catalog` requirement forbids the catalogue from holding
a composition that no source identifies. Resolving at request time keeps the
catalogue free of stored pack contents, so the requirement is satisfied rather
than argued about. It also satisfies the archived D8 prohibition precisely:
D8 forbids reading a *reprint edge between sets* as pack contents, and a join
on `print.setId` never reads one.

Materialising the composition would mean writing the very thing the requirement
forbids, and keeping it in step with every import.

**Consequences.** Quantities and draw odds cannot be shown, because the table
that would carry them is empty; the API states none rather than implying a
default. Adding a card to a set is reflected in the booster immediately, with
no second write.

### D3 — `booster.name` becomes nullable

`booster.name` is currently `NOT NULL`, but no source provides a display name:
the seed deliberately leaves `card_set.name` null with the comment "No
human-readable expansion names exist in the source". Registering a booster
without a migration would force a fabricated name into a display field.

Making the column nullable mirrors `card_set.name` and keeps the principle
already recorded in the archived D9 — a field with no source is created empty
and documented, not filled with an assumption.

**Alternatives rejected.** *Set `name` to the set code.* It stores a value in a
display field that is not a display value, and would then have to be overwritten
when real names arrive. *Invent human-readable names for the 16 sets.* That is
fabricating game information the source does not carry.

**Consequence.** The API resolves a booster's display name as `name`, falling
back to the code, so a client never receives an empty label.

### D4 — One shared card presenter

The card response shaping moves out of `CardsService` into a shared module
(`src/common/card-presenter.ts`), used by both the card and the booster
services.

**Rationale.** The `boosters-api` specification requires a card inside a
booster to carry the same attributes, resolved reference values and imagery as
a card from the card listing. Two copies of a shaping function would satisfy
that only until the first edit to one of them; one function makes the
guarantee structural.

**Alternative rejected.** *The booster service calls the card service.* It would
work, but it couples one resource's endpoint to another's service and makes the
booster response depend on card-listing behaviour such as its filters.

**Consequence.** The card endpoint's response shape is unchanged; this is a
refactor with no externally visible effect.

### D5 — Response shapes

```
GET /boosters
  data: [{ id, code, name, set: { code, name }, cardCount }]
  meta: { page, pageSize, total, totalPages }

GET /boosters/:id
  { id, code, name, set: { code, name }, cardCount, cards: [ <card shape> ] }
```

The card shape is the one `GET /cards` returns, with one deliberate narrowing:
the editions listed for a card inside a booster are limited to that booster's
own edition. Inside a product view, the other sets' editions are noise, and the
card's rarity is the rarity of the edition in this booster.

**Rationale.** The list carries a card count rather than the cards themselves,
because the largest set holds 246 cards and a listing of 16 boosters would
otherwise carry every card in the catalogue — 1,401 of them.

### D6 — Query parameters

`GET /boosters` accepts `page`, `pageSize`, `query` and `set`. `query` matches
a fragment of the booster's code or name, without regard to case; `set` filters
by the code of the set the booster belongs to.

`GET /boosters/:id` accepts the card filters — `name`, `type`, `tribe`,
`rarity` — applied to the cards inside the booster.

**Rationale.** A single `query` parameter matches both identifiers a booster
has, because the display name is null today and a `name` parameter would
therefore match nothing. The card filters reuse the card listing's parsing and
validation, so a filter behaves identically in both places and an unknown value
is rejected the same way.

**Note.** A rarity filter inside a booster considers the rarity of the edition
in that booster, not the card's rarities across sets.

### D7 — The boosters are registered by the seed, in the same loop as the sets

The seed creates one booster per set as it creates the sets, both idempotently.

**Rationale.** A set and its booster are one fact. Registering them together
means a set added to the seed gets its booster automatically, and the two can
never drift apart. The import is untouched: composition is a join over prints
that already exist, so no import step is needed and no import can leave the
boosters stale.

**Alternative rejected.** *A separate `db:boosters` script.* A second entry
point that has to be remembered, and can disagree with the sets.

### D8 — The 77 prints without a set belong to no booster

The catalogue has 1,478 prints, of which 1,401 name a set. The remaining 77
name neither a set nor a collector number. They belong to no booster, because
nothing identifies a product for them.

**Rationale.** Putting them in an arbitrary booster would be inventing
packaging. They remain reachable through the card endpoints.

## Risks / Trade-offs

- **[The booster list cannot show a product that has no set]** → `booster.setId`
  is nullable, so such a product can be registered later without a migration.
  The endpoint must list boosters with a null set rather than filtering them
  out.
- **[The booster list changes whenever the sets change]** → This is intended:
  the booster is the set's product. The alternative, a snapshot, would go stale
  on every import.
- **[A booster detail response can be large]** → The largest set holds 246
  cards. The card filters narrow it; pagination *within* a booster is deferred
  until a client needs it.
- **[A booster's display name is null today]** → The API falls back to the code,
  so no client receives an empty label. Real names arrive with a source change.
- **[The booster concept is thinner than the real game's]** → It models a product
  as its set's card list. If real booster data ever arrives with several
  products per set, quantities or odds, the model gains rows rather than
  changing, because `booster.setId` and the composition table already exist.

## Migration Plan

1. Migration `booster_name_nullable`: `ALTER TABLE "booster" ALTER COLUMN "name"
   DROP NOT NULL;`. It relaxes a constraint, alters no row and drops nothing.
2. `prisma/schema.prisma`: `Booster.name` becomes `String?`.
3. `prisma generate`, then `npm run db:seed`, which registers the 16 boosters.
4. Deploy the new endpoints.

**Rollback.** The endpoint can be withdrawn by removing the module from
`AppModule`; the 16 booster rows are inert. Re-applying `NOT NULL` to
`booster.name` requires first deleting those rows, since they carry a null
name.

## Open Questions

- Whether real booster products, several per set, ever arrive as a source. That
  would add rows to the existing tables rather than change the approach.
- Whether the 77 prints without a set ever get a set. Until they do, they are
  in no booster, which is stated rather than hidden.
