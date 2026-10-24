# Design

## Context

The catalogue side of the product is finished and proven: 1,372 card designs
and 1,478 editions are imported, the read endpoints for cards and boosters
exist, and the data needed to reason about a deck is already correct in the
database — card type, tribe, build points, Mugic counters and Battlegear
loyalty.

What is missing is the other half of the product: there is no user, no deck,
and no way for one person to see what another person built. The API is
read-only over a catalogue that nobody owns anything in.

Constraints that shape the approach:

- **The project has no authentication yet.** No `@nestjs/jwt`, no
  `@nestjs/config`, no password library, no `class-validator`, no throttler.
  Every one of those is a new dependency.
- **Validation is done by hand.** The existing endpoints parse their input in
  `dto/*.ts` with plain functions that throw `BadRequestException`. There is
  no global validation pipe.
- **Vocabularies are tables, never enums.** The standing rule from
  `card-catalog`: *"Game vocabularies are stored as extensible data"*. Tribe,
  rarity, element, card type and set are all lookup tables.
- **One Prisma connection.** `PrismaService` is a `@Global()` module and is
  the only database client in the process.
- **The card presentation is already shared.** `src/common/card-presenter.ts`
  is used by both the card and the booster endpoints, so a card cannot look
  different depending on which endpoint produced it.
- **The environment does not allow `prisma migrate dev`** — it is
  interactive. Migrations are produced with `prisma migrate diff` and applied
  with `prisma migrate deploy`.

See `proposal.md` for the motivation and the three specs for the behaviour
this design has to produce.

## Goals / Non-Goals

**Goals:**

- A user can register, authenticate and be identified on every later request.
- A deck is owned by exactly one user, and its composition is validated
  against the rules of its format before anything is written.
- The rules of a format are data, so a limit can be corrected without a code
  change.
- The cards inside a deck are presented exactly as the card endpoints present
  them.
- A public deck is browsable and ratable; a private deck is neither.
- The whole change is additive: no column of an existing table changes, and
  the imported catalogue is untouched.

**Non-Goals:**

- Email verification, password reset and password change are not implemented.
  A profile update ignores a password field rather than acting on it.
- Logout and token revocation are not implemented — the credential is
  stateless and simply expires.
- Deck ownership transfer, deck collaboration and deck forking are not
  implemented.
- The energy cost of a deck is not validated. The catalogue has no energy cost
  for creatures, Battlegear or locations, so a total-energy rule could not be
  enforced honestly. It is a later change, once the source provides it.
- Booster and card endpoints are not touched.

## Decisions

### D1 — A deck entry references the card design, not an edition

`deck_card` holds `cardId` and points at `Card`.

A deck is a play list, and legality is a property of the design: the card
type, the tribe, the build points, the Mugic counters and the Battlegear
loyalty all live on the design, and rarity and collector number never affect
play. A reprint is the same card for deckbuilding, so the copy limit is
counted per design. If an entry pointed at an edition, the same design
printed in two sets would be two entries and the copy limit would be
unreachable in the set that reprinted it.

*Alternative: `printId`, pointing at `Print`.* Rejected — it would bind a
deck to a set and make the client choose an edition for a choice the game
does not ask for. The catalogue already accepts either in `booster_card`, but
a booster is a product listing and a deck is a play list.

*Consequence:* the response shows the card with all of its editions, exactly
as the card endpoint does. The client picks which edition it wants to render.

### D2 — The format is a lookup table with kebab-case slugs

`deck_format` holds `six-vs-six`, `three-vs-three` and `one-vs-one`.

The standing rule from `card-catalog` is that a game vocabulary is extensible
data, and a format is one: the game can add a format, and the catalogue
should not need a migration to say so.

*Alternative: a Prisma enum.* Rejected — it contradicts the standing rule and
needs a migration for a new format.

*Consequence:* an unknown format is a client error that names it, matching
how the card endpoint treats an unknown card type.

### D3 — Visibility is a Prisma enum, and its values are lower case

`DeckVisibility` is `private` and `public`.

Visibility is not a game vocabulary — it is an application decision about who
may read a deck, it has two values, and it will never be extended by a game
release. A lookup table would be ceremony. An enum is the right tool.

The values are lower case, not `PRIVATE` and `PUBLIC`, because the API already
speaks in lower-case slugs for every vocabulary it accepts — `creature`,
`super-rare`, `overworld` — and one request body carrying both
`"six-vs-six"` and `"PRIVATE"` would be two naming conventions in one place.
Input is matched strictly, as it is everywhere else in this API.

### D4 — The rules of a format are data, in one row per format

`deck_format_rule` holds one row per format: `maxCreatures`, `maxBattlegear`,
`maxAttacks`, `maxBuildPoints`, `maxCopiesPerCard`, and a relation to the
card types the format permits.

The request is explicit that the rules must be adjustable without touching
the controllers and without spreading conditions through the code. A row per
format satisfies that: the numbers are read, not written. The permitted card
types are a join table, so "which types may a deck hold" is data too.

*Alternative: one row per rule, with a kind discriminator.* Rejected — the
validator would then switch on the kind, which spreads the conditions
further, not less. A column per limit keeps every rule visible in one row.

*Alternative: the rules hard-coded in the validator.* Rejected — it is
exactly what the request forbids, and it is what makes a corrected limit a
code change and a release.

### D5 — The seeded rule values come from the official rules of the game

The request states some limits and leaves others to be confirmed against the
official rules of each format. Task 5.5 did that confirmation against the
official rulebook, and the table below is the result: every value below is now
confirmed, and the two that were provisional have been settled.

| Limit | six-vs-six | three-vs-three | one-vs-one | Where it comes from |
|---|---|---|---|---|
| Creatures | 6 | 3 | 1 | the format's own name, and the official rule "1, 3, or 6 Creature cards" |
| Battlegear | 6 | 3 | 1 | the official rule "One Battlegear card per Creature" |
| Attacks | 20 | 20 | 20 | the official rule "Exactly 20 Attack cards" |
| Build points | 20 | 20 | 20 | the official rule "whose total Build Cost does not exceed 20" |
| Copies of one card | 2 | 2 | 2 | the official rule "Up to 2 cards with the same name" |
| Locations | 10 | 10 | 10 | the official rule "Exactly 10 Location cards" |
| Permitted types | creature, attack, Battlegear, Mugic, location | same | same | the five types of card the game has |
| Mugic | derived | derived | derived | the Mugic counters of the creatures in the deck |

The creature limit is taken from the format's name because that is the one
derivation the format itself carries, and the official rule confirms the same
three numbers. The Battlegear limit, which used to be provisional, is the
number of creatures, because the official rule gives one Battlegear per
Creature. The permitted types, which used to exclude locations, now hold all
five: a deck consists of exactly ten Location cards.

*Consequence:* correcting a limit is an edit to the seed and a re-seed. No
code changes, no API change, no new migration — except for the number of
locations, which had no column to live in and got one.

### D5a — The number of locations needed a column of its own

The rule table held a count for the creatures, the Battlegear and the attacks,
but not for the locations, because the seeded types excluded them. Once the
official rules confirmed that a deck holds exactly ten Location cards, the
count had to exist for the validator to enforce it, so `deck_format_rule`
gained a `maxLocations` column.

The column was added without a default, in three statements, so that no rule
value lives in the database: the seed is the only place a limit is written.

### D6 — A loyal Battlegear needs a creature of its tribe

A Battlegear whose `loyalTribe` is set may only sit in a deck that holds a
creature of that tribe. A Battlegear with no loyal tribe is unrestricted.

The comparison is on the tribe itself: the creature's tribe must be the same
tribe the Battlegear is loyal to. The `generic` tribe is its own tribe and
does not stand in for another.

Only 4 of the 176 Battlegear in the catalogue carry a loyal tribe, so this
rule barely bites today. It is still enforced, because the data will grow and
a rule that only works for the cards present today is a rule that breaks
silently later.

### D7 — The Mugic allowance is the sum of the creatures' counters

Each creature carries `mugicCounters` — how many Mugic it allows. The deck's
allowance is the sum of the counters of every creature copy in it, and the
number of Mugic in the deck may not exceed it. A creature whose counters are
absent contributes nothing.

This is the only reading of *"Mugic limited according to the number of
creatures"* that the catalogue actually supports: the per-creature counter is
the field the game uses.

### D8 — The credential is a stateless JWT

`@nestjs/jwt` signs an HS256 token carrying the user's identifier as the
subject, plus issued-at and expiry. The secret comes from the environment and
the API refuses to start without it — a missing secret is a configuration
error, never a default.

*Alternative: an opaque token stored in the database.* Rejected — it needs a
token table and a revocation path that nothing in the request asks for, and
it puts a database round trip in front of every authenticated request. The
stateless token is the simpler thing that satisfies "a token or an equivalent
mechanism".

*Alternative: a session cookie.* Rejected — it needs a CSRF story and a CORS
decision with the Expo client, neither of which the request raises, and the
client is a mobile app that carries an `Authorization` header naturally.

*Consequence:* a credential cannot be revoked before it expires. That is
acceptable here because there is no logout and no admin suspension in scope.
Adding either later is a table plus a check in the guard, and does not change
the API contract.

### D9 — Passwords are hashed with bcryptjs at cost 12

`bcryptjs` is pure JavaScript, so the project keeps building on a machine
with no compiler toolchain — which matters, because the alternative libraries
ship native bindings. The cost factor is a single constant in one place.

*Alternative: `bcrypt` or `argon2`.* Rejected — native bindings and a
toolchain dependency for no gain at this scale.

*Alternative: Node's built-in `crypto.scrypt`.* Rejected — sound, but the
parameter tuning becomes ours to get right and keep right, and `bcryptjs` is
the well-trodden choice.

### D10 — Username and email are stored twice, once normalised

`user` holds `username` and `email` as the user typed them, and
`usernameNormalized` and `emailNormalized` beside them, each unique.

A plain unique constraint in Postgres is case-sensitive, so "Ana" and "ana"
would both be allowed — and the request says the username is unique. The
catalogue already faces this and already solved it: `Card.normalizedName` is
half of the card's canonical identity. The same pattern is used here, so
uniqueness is decided on the normalised form while the display keeps what
the user typed.

*Alternative: a functional unique index on `lower(username)`.* Rejected —
Prisma cannot express it in the schema, so it would live only in the
migration and drift from the schema on the next generate. A column the
schema knows about cannot drift.

### D11 — The owner comes from the credential, never from the body

A guard resolves the credential into the calling user and attaches it to the
request. Every service reads the owner from there. A body field naming an
owner is not read at all, not validated and then discarded — it is simply
never looked at.

*Alternative: reading the owner from the body and checking it against the
credential.* Rejected — it makes the body a place where an owner can be
named, and every future change to that code has to remember to check it.

### D12 — A deck the caller may not see is reported as not found

A read of a private deck by a non-owner is answered as not found, the same
as a deck that does not exist. A forbidden answer would confirm that the
deck is there, which is the information the visibility is there to withhold.

For a mutation, the answer depends on what the caller already knows: a
non-owner mutating a *public* deck is refused as forbidden, because the deck's
existence is already public; a non-owner mutating a *private* deck is
answered as not found, for the reason above.

### D13 — The five-deck limit is a counter updated in the same transaction

`user.deckCount` counts the decks the user owns. Creating a deck first
performs a conditional update — `deckCount = deckCount + 1` where the count
is still below the limit — and creates the deck in the same transaction. If
the update touches no row, the limit is reached and the request is refused.
Deleting a deck decrements the counter in the same transaction.

The conditional update is what makes the limit hold under concurrency:
Postgres re-evaluates the condition after the row lock is released, so the
second of two simultaneous creations sees the first one's result and is
refused. The count is not a cache — it is the enforcement mechanism, and it
is written in the same transaction as the deck, so it cannot drift.

*Alternative: locking the user's existing deck rows.* Rejected — it locks
nothing when the user has no decks yet, so the protection depends on the
limit being larger than the number of concurrent requests. Correct by luck
rather than by construction.

*Alternative: counting the decks inside the transaction without a counter.*
Rejected — two concurrent transactions both count four and both insert.

*Consequence:* the counter is only as good as the fact that the API is the
only writer of decks. A direct edit to the table can make it disagree with
reality; a repair query fixes it, and no catalogue data is involved.

### D14 — The composition is validated in full before anything is written

The submitted composition is read, checked and reduced in memory first:
that every card exists, that every card type is permitted by the format, that
the counts and totals are within the limits, that the Mugic fits the
creatures, and that the Battlegear matches. Only then does a transaction
delete the previous entries and insert the new ones.

The validation therefore never holds a transaction open across many queries,
and a rejected composition leaves the deck exactly as it was — which is what
the request asks for when it says a composition that breaks a rule is never
stored in part.

*Alternative: write inside a transaction and roll back on failure.* Rejected —
rolling back works, but it holds the transaction across the whole validation
and reports the failure less precisely.

### D15 — The cards of a composition are fetched in one query

The composition is fetched with a single `id IN (...)` query that includes
the card type, the creature profile with its Mugic counters, the attack
profile with its build points, and the Battlegear profile with its loyal
tribe. Every limit is then computed in memory.

A composition holds a few dozen entries at most; fetching them one at a
time would be a round trip per card, multiplied by every request that writes
a composition.

### D16 — Build points of an attack with none count as zero

Ten of the 286 attacks in the catalogue carry no build points in the source.
Their contribution to the total is counted as zero, which is permissive: a
deck's real build-point total could exceed the limit by the missing amount.

The alternative — refusing a deck that holds such an attack — would make ten
real cards unusable, which is worse than a limit that is off by a little. The
import already reports the gap, and a later change can fill it in from a
better source.

### D17 — The rating average is derived, never stored

The average, the count and the distribution are computed from the rating rows
with aggregates. No counter is kept on the deck.

*Alternative: a cached average and count on the deck.* Rejected — a rating
that changes would have to update two rows in two tables, and a cache that
disagrees with the ratings is worse than a query that costs a little. The
rating rows are few, and the aggregates are cheap.

*Note on Prisma:* `groupBy` with a `having` clause panics the WASM query
compiler this project uses. The distribution is grouped without one, and the
community listing orders by a relation aggregate.

### D18 — The community listing returns a summary, and the composition is read separately

A listed deck carries its name, its owner, its format, its visibility, the
number of cards it holds, its average rating and its number of ratings. The
composition is not returned, because a deck may hold a few dozen cards and
the listing is a page of many decks.

The card count comes from the deck's entries, counted in the same query that
lists the decks.

### D19 — Validation stays manual, in the project's own style

The new modules parse their input in `dto/*.ts` with plain functions that
throw `BadRequestException`, exactly as the card and booster modules do. A
body is a little more work to parse by hand than a query string, but mixing
two validation styles in one project is worse than writing the extra lines.

*Alternative: `class-validator` and a global validation pipe.* Rejected for
now — it would add a dependency and a global behaviour change to a project
that deliberately validates by hand. Adopting it is a change in its own right
when it is worth doing for all endpoints at once.

### D20 — Rate limiting applies to the authentication routes only

`@nestjs/throttler` guards registration and login, counting attempts per
source address within a window. The limit covers both routes together, so an
attacker cannot get more attempts by splitting them.

The store is in memory. A single instance is what this API is; a shared
store is a later change that does not alter the contract.

### D21 — The modules and where the capability boundaries fall

| Module | Folder | Routes |
|---|---|---|
| `AuthModule` | `src/auth/` | `POST /auth/register`, `POST /auth/login` |
| `UsersModule` | `src/users/` | `GET /users/me`, `PATCH /users/me`, `GET /users/me/decks` |
| `DecksModule` | `src/decks/` | `POST /decks`, `GET /decks/:id`, `PATCH /decks/:id`, `DELETE /decks/:id`, `PUT /decks/:id/cards` |
| `DeckRatingsModule` | `src/deck-ratings/` | `PUT /decks/:id/ratings`, `GET /decks/:id/ratings`, `DELETE /decks/:id/ratings` |
| `CommunityModule` | `src/community/` | `GET /community/decks`, `GET /community/decks/:id` |

The guard that resolves the credential and the decorator that reads the
calling user live in `src/common/auth/`, because three modules use them and
none of them owns them.

`DeckRatingsModule` implements the `community` capability: the ratings are
feedback about a shared deck, and the community listing is what consumes
their aggregate. The route stays under `/decks/:id` because that is where
the resource it acts on lives.

`PrismaService` is reused as it stands. No second client and no second
connection pool is created.

### D22 — The card presenter is reused, untouched

A card inside a deck is presented by `presentCard`, the same function the
card and booster endpoints use, so no import-internal column can leak into a
deck response and no card can look different in a deck than in a listing.

### D23 — Errors are the standard Nest shape

Every failure is a standard Nest exception — a bad request, an unauthorised
request, a forbidden request, a not-found request — and therefore the same
body the existing endpoints already return. No new error envelope is
introduced, because a client that already parses the existing errors would
have to learn a second format.

### D24 — A deck is not re-validated when the rules of its format change

A deck stores its format, not a version of that format's rules. When a rule
is corrected, the decks already saved are left as they are: they are not
re-validated, and they are not invalidated either. The corrected rule applies
to every composition written from then on.

Re-validating the existing decks would need a rule version on the deck, and
a way to say what happens to a deck that no longer satisfies its format —
neither of which the request describes, and both of which would be a new
requirement rather than a refinement of this one.

## Risks / Trade-offs

- **[A credential cannot be revoked before it expires]** → There is no logout
  and no admin suspension in scope, so the exposure window is the expiry
  alone. Adding revocation is a table plus a check in the guard, and does not
  change the API contract.
- **[The rule values of a format are provisional]** → They live in a table
  and a seed, so the correction is a seed edit and a re-seed; the API
  contract does not change. A task confirms them against the official rules
  and the design records which values are provisional.
- **[Locations are excluded from compositions provisionally]** → Same
  correction path as the rules above; a format that permits locations needs
  one join row.
- **[The build-point total is under-counted for the ten attacks with no build
  points in the source]** → Counted as zero, which is permissive rather than
  wrong in the strict direction. The import reports the gap.
- **[The deck counter can disagree with the decks table if the table is
  edited directly]** → Only the API writes decks, and both writes are in one
  transaction. A repair query resets it; no catalogue data is involved.
- **[The rate limiter is in memory]** → It resets on restart and is counted
  per instance. Fine for the single instance this API is; a shared store is a
  later change with no contract change.
- **[The catalogue's 47 creatures and 10 attacks with absent counters are
  treated as zero]** → The allowance is permissive rather than absent, and
  the gaps are reported by the import.
- **[A deck's rules are checked against a format that can change after the
  deck was saved]** → A deck saved under one format may become illegal under
  a corrected rule. The rules are corrected rarely and the deck's format is
  part of the deck, so the affected decks are identifiable by format.

## Migration Plan

1. **The schema change is additive.** Seven new tables — `user`,
   `deck_format`, `deck_format_rule`, `deck_format_card_type`, `deck`,
   `deck_card`, `deck_rating` — and no column of an existing table changes.
   The imported catalogue of 1,478 editions and 1,372 cards is untouched.
2. **The migration is generated, not interactive.** `prisma migrate dev` is
   not usable in this environment, so the previous schema is reconstructed and
   the difference is produced with
   `prisma migrate diff --from-schema <prev> --to-schema prisma/schema.prisma
   --script`, then applied with `prisma migrate deploy`.
3. **The reference data is seeded by the existing seed**, which upserts the
   formats and their rules alongside the vocabularies it already registers.
   The seed stays idempotent, and the tables it touches are new, so it
   changes nothing that exists.
4. **Rollback.** The new tables can be dropped without touching the
   catalogue. Rolling the application back means deploying the previous code,
   which does not know these tables and ignores them.
5. **The database is not reset.** The imported catalogue is the product; it
   is never recreated with a destructive command.

## Open Questions

- **The card-level restrictions of the official rules.** The rulebook states
  three more restrictions that are not limits of a format and are therefore not
  in the scope of this change: a Unique card may appear only once (the
  general limit is two), only one Legendary card may be in a whole deck, and a
  Loyal *creature* may only be in a deck holding a creature of its tribe —
  the last one mirrors the rule this change already enforces for Battlegear.
  They are data the catalogue already holds (`card.isUnique`,
  `creature_profile.isLegendary`, `creature_profile.isLoyal`) and each is a
  small addition to the validator. They are left out on purpose, so that the
  requirements of this change stay the ones that were written.
- **The Mugic allowance against the official deck rule.** The rulebook gives a
  deck one Mugic card per Creature. This change derives the allowance from
  the creatures' Mugic counters instead, because the requirement says so and
  because the counter is the field the game uses for how much Mugic a
  creature can have played on it. The two readings differ: the counters are
  the tighter of the two, and they are not always one per creature. The
  requirement is the one that decides, and it is not changed here.
- **Whether locations form a deck of their own in the product.** The rulebook
  gives a deck exactly ten Location cards, and the API now holds them in the
  same composition as the creatures and the attacks. A product that mirrors
  the physical game would keep the location cards in a separate deck of ten,
  with its own route and its own limit.
