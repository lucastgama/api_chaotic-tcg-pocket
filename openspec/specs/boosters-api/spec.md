# boosters-api Specification

## Purpose

Defines the read-only HTTP surface for browsing booster products: listing and
searching the products the catalogue knows, and retrieving one product together
with the cards it contains, validated exactly as the card listing validates them.

## Requirements

### Requirement: Boosters are listed with pagination and search
The system SHALL list boosters with pagination, applying a default page size when none is requested and rejecting any request above a stated maximum. It SHALL allow searching by code or name, matching partially and without regard to case, and filtering by the code of the set the booster belongs to.

#### Scenario: Listing boosters with no pagination parameters
- **WHEN** boosters are requested with no page or page-size parameters
- **THEN** the response returns the first page at the default page size, together with the total number of matching boosters

#### Scenario: Requesting an oversized page
- **WHEN** a page size above the maximum is requested
- **THEN** the request is rejected with a client error naming the maximum, and no oversized query runs

#### Scenario: Requesting a page past the end
- **WHEN** a page beyond the last page is requested
- **THEN** the response is a successful empty page rather than an error

#### Scenario: Searching by code or name
- **WHEN** boosters are searched by part of a code or a name
- **THEN** only boosters whose code or name contains that fragment are returned, regardless of case

#### Scenario: Filtering by set
- **WHEN** boosters are filtered by a set code
- **THEN** only the booster belonging to that set are returned

#### Scenario: Each listed booster reports its card count
- **WHEN** boosters are listed
- **THEN** each listed booster reports how many cards it contains

#### Scenario: An unknown filter value
- **WHEN** a filter names a set that does not exist
- **THEN** the request is rejected with a client error rather than silently returning unfiltered results

### Requirement: A booster is retrievable with the cards it contains
The system SHALL return one booster by identifier together with the cards it contains, each card presented with the edition that belongs to that booster.

#### Scenario: Fetching an existing booster
- **WHEN** a known booster identifier is requested
- **THEN** the response contains that booster and the cards it contains, each with its collector number, rarity and imagery

#### Scenario: A card also published in another set appears once
- **WHEN** a booster contains a card that is also published in another set
- **THEN** that card appears once in the booster, carrying the edition belonging to this booster

#### Scenario: Only the booster's own edition is shown
- **WHEN** a card is returned as part of a booster
- **THEN** the editions listed for that card are limited to the edition belonging to that booster

#### Scenario: Requesting an unknown identifier
- **WHEN** an identifier matching no booster is requested
- **THEN** the response is a not-found error and no catalogue data is returned

### Requirement: The cards of a booster can be filtered
The system SHALL allow the cards of a booster to be filtered by the same attributes as a card listing — name, card type, tribe and rarity — so that a booster can be narrowed to a subset of the cards it contains.

#### Scenario: Filtering the cards of a booster by type
- **WHEN** a booster's cards are filtered by a card type
- **THEN** only cards of that type within the booster are returned

#### Scenario: Filtering the cards of a booster by rarity
- **WHEN** a booster's cards are filtered by a rarity
- **THEN** only cards whose edition within that booster has that rarity are returned

#### Scenario: A filter matching no card of the booster
- **WHEN** a filter matches no card of the booster
- **THEN** the response is a successful empty card list, not an error

#### Scenario: An unknown filter value
- **WHEN** a filter names a type, tribe or rarity that does not exist
- **THEN** the request is rejected with a client error rather than silently returning every card of the booster

### Requirement: Booster cards carry the same detail as card listings
The system SHALL present the cards of a booster with the same attributes, resolved reference values and imagery as a card returned by the card listing, so that a card's validation does not depend on which endpoint produced it.

#### Scenario: A creature in a booster
- **WHEN** a creature is returned as part of a booster
- **THEN** its Disciplines, tribe, elements and ability are present, and the card is distinguishable from an attack in the same response

#### Scenario: Reference values are resolved
- **WHEN** a card is returned as part of a booster
- **THEN** its type, tribe, rarity and set appear as their registered display values

#### Scenario: Import-internal columns stay hidden
- **WHEN** a card is returned as part of a booster
- **THEN** no fingerprint, canonical-name or source-key value appears in the response

### Requirement: Booster contents are resolved rather than stored
The system SHALL resolve a booster's contents from the catalogue when a request arrives, and SHALL NOT record a booster composition, so that no pack content is stored which the catalogue cannot attribute to a real card. Quantities and draw odds SHALL be absent rather than fabricated.

#### Scenario: No composition is recorded
- **WHEN** boosters exist in the catalogue
- **THEN** no composition row is stored for them, and the contents are resolved at request time

#### Scenario: Reissued sets do not contribute cards
- **WHEN** one set reissues cards that another set also contains
- **THEN** those reissued cards are not added to the booster of the reissuing set by virtue of the reprint

#### Scenario: Quantities and draw odds are absent
- **WHEN** a booster's contents are returned
- **THEN** no quantity and no draw odds are stated for its cards, because no source provides them
