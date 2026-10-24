# Proposal

## Why

The catalogue is complete and browsable — cards, editions, sets and boosters are
all importable and queryable — but the API can only be read. A player who wants
to build a deck has nowhere to put it: no identity, no way to save a
composition, no way to share it, and no way to get feedback. The thing the
game is played around, the deck, is the one thing the product does not have.

This is also where the catalogue can finally be used for something it cannot
do today: checking that a deck is legal. The attributes a legality check
needs — card type, tribe, build points, Mugic counters, Battlegear loyalty —
are already imported and correct. Only the deck side of the product is
missing.

## What Changes

- Users can register, authenticate and hold a profile. A password is stored
  only as a hash, and the credential handed back is a signed, expiring bearer
  token.
- A user can create, edit and delete deck builders. A deck carries a name, an
  optional description, a game format and a visibility, and holds a
  composition of catalogue cards.
- A composition is validated as a whole against the rules of its format
  before it is stored: the permitted card types, the creature and Battlegear
  counts, the attack limit, the build-point limit, the copy limit and the
  Mugic allowance. A composition that breaks a rule is never stored in part.
- A composition references the card design, not an edition. A reprint is the
  same card for deckbuilding, and legality never depends on rarity or on a
  collector number.
- The limits of each format live in a table rather than in the code, so a
  limit can be corrected, or a format added, without touching the endpoints
  and without a migration.
- A deck is either private or public. A private deck is readable only by its
  owner; a public deck is browsable and can be rated.
- Public decks are browsable in a community listing, with pagination, a name
  search, a format filter, and sorting by creation date, average rating or
  rating count.
- A user other than the owner can rate a public deck from one to five stars,
  and change or withdraw their own rating. The average, the count and the
  distribution of the scores are derived from the ratings that exist.
- A rating of one's own deck is refused, and so is a rating of another
  user's private deck.
- The owner of a deck, the deck limit per user, and the ownership of a rating
  are decided on the server. None of them is taken from the request body.

There is no breaking change: the catalogue, the import and the existing read
endpoints keep their behaviour exactly as it is.

## Capabilities

### New Capabilities

- `user-auth`: registration, credential issuance, the authenticated profile,
  and the identity that every ownership rule afterwards rests on.
- `decks`: deck creation and retrieval, the composition of a deck, the
  validation of that composition against the rules of a format, and the
  visibility that decides who may read a deck.
- `community`: the public deck listing, and the ratings that give a public
  deck its score.

### Modified Capabilities

None. The catalogue, the import and the existing card and booster endpoints
keep their requirements as they are.

## Impact

**New modules**: `AuthModule`, `UsersModule`, `DecksModule`,
`DeckRatingsModule`, `CommunityModule`.

**New database tables**: `user`, `deck_format`, `deck`, `deck_card`,
`deck_rating`.

**New dependencies**: a JWT library for signing and verifying the bearer
token, a password hashing library, and a throttler for rate limiting the
authentication routes.

**Existing code**: `AppModule` gains the new modules. The existing global
`PrismaService` is reused as-is — no second database connection is created.
The shared card presenter is reused, so a card inside a deck is presented
exactly as the card and booster endpoints present it, and no import-internal
column leaks into a deck response.

**Database**: additive migrations only. The imported catalogue of 1,478
editions and 1,372 cards is preserved, and no destructive command is used
against it.
