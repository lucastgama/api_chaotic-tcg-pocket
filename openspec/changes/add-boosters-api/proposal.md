# Proposal

## Why

The frontend's Boosters tab renders nothing, and the catalogue holds 16 sets and
1,401 prints belonging to them with no way to browse what a product contains.
Collectors need to see the cards of a set and have those cards validated exactly
as the card endpoint validates them, so a card can be checked against its type,
rarity, tribe and imagery without a second data source.

## What Changes

- Add a read-only boosters capability with two endpoints:
  - `GET /boosters` — paginated list of boosters, searchable by code or name and
    filterable by set code.
  - `GET /boosters/:id` — one booster together with the cards it contains.
- The cards inside a booster are returned with the same attributes, resolved
  reference values and hidden import-internal columns as a card from
  `GET /cards`, so a card's validation is identical whichever endpoint it came
  from.
- Register one booster per set. A booster's set is recorded on the booster row;
  the set's cards are resolved at request time by joining booster to set to
  print to card.
- The booster-composition table stays empty. Composition is never written, so no
  pack contents are stored that the catalogue cannot point at a real card for.
- Extract the card response shaping into one shared module, so the card and
  booster endpoints cannot drift apart.
- No existing requirement changes. `card-catalog`, `card-import` and `cards-api`
  keep their current behaviour.

## Capabilities

### New Capabilities
- `boosters-api`: the read-only HTTP surface for browsing booster products and
  the cards each one contains.

### Modified Capabilities
None. The `card-catalog` requirement "Booster composition is never inferred"
stays satisfied as written: composition is resolved at request time and never
stored, and the endpoint never reads a reprint relationship between sets.

## Impact

- **New code**: `src/boosters/` (module, controller, service, query DTO), plus a
  shared card-shaping module reused by `src/cards/`.
- **Database**: one additive migration making `booster.name` nullable, so a
  booster can be registered from a set whose display name the source does not
  provide. No table is dropped and no existing row is altered.
- **Seed**: one booster row per set, created in the same loop that creates the
  sets, so the two cannot drift apart. The seed stays idempotent.
- **Existing code**: `src/cards/cards.service.ts` moves its response shaping
  into the shared module. Its response shape is unchanged.
- **Spec interaction**: the `card-catalog` requirement "Booster composition is
  never inferred" requires that the catalog contain no invented composition
  where no source identifies one. This change satisfies it rather than
  contradicting it: the source does carry per-set card-list information (every
  print names its set), the composition is resolved at request time, the
  composition table stays empty, and reprint relationships between sets are
  never read as pack contents.
- **Not included**: pack quantities and draw odds, which no source provides and
  which stay absent rather than fabricated; multiple boosters per set, for
  which no source distinguishes them; authentication and write endpoints.
