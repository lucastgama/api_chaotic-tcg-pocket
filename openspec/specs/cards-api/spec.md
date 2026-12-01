# cards-api Specification

## Purpose

Defines the read-only HTTP surface over the imported catalogue: searching and browsing cards with pagination and filters, and retrieving a single card together with every edition of it.

## Requirements

### Requirement: Cards are listed with pagination
The system SHALL paginate card listings, applying a default page size when none is requested and rejecting any request above a stated maximum, so the full catalogue is never returned in one unbounded response.

#### Scenario: Listing with no pagination parameters
- **WHEN** cards are requested with no page or page-size parameters
- **THEN** the response returns the first page at the default page size, together with the total number of matching cards

#### Scenario: Requesting an oversized page
- **WHEN** a page size above the maximum is requested
- **THEN** the request is rejected with a client error naming the maximum, and no oversized query runs

#### Scenario: Requesting a page past the end
- **WHEN** a page beyond the last page is requested
- **THEN** the response is a successful empty page rather than an error

### Requirement: Cards can be filtered by name, type, tribe, rarity and set
The system SHALL support filtering by card name, card type, tribe, rarity and set. Supplied filters SHALL combine conjunctively, so a result satisfies every filter given. A name filter SHALL match partially and without regard to case.

#### Scenario: Filtering by partial name
- **WHEN** cards are filtered by part of a name
- **THEN** cards whose names contain that fragment are returned

#### Scenario: Filtering by rarity
- **WHEN** cards are filtered by a rarity
- **THEN** only cards having at least one edition of that rarity are returned

#### Scenario: Filtering by set
- **WHEN** cards are filtered by a set
- **THEN** only cards having at least one edition in that set are returned, and a card with editions in several sets is returned once

#### Scenario: Filtering by tribe
- **WHEN** cards are filtered by a tribe
- **THEN** only cards whose tribe is that tribe are returned

#### Scenario: Combining filters narrows the result
- **WHEN** cards are filtered by both a type and a rarity
- **THEN** only cards satisfying both are returned

#### Scenario: Filters matching nothing
- **WHEN** a filter combination matches no cards
- **THEN** the response is a successful empty result, not an error

#### Scenario: An unknown filter value
- **WHEN** a filter names a type, tribe, rarity or set that does not exist
- **THEN** the request is rejected with a client error rather than silently returning unfiltered results

### Requirement: A single card is retrievable with all of its editions
The system SHALL return one card by identifier together with every edition of that card and the set each edition belongs to.

#### Scenario: Fetching an existing card
- **WHEN** a known card identifier is requested
- **THEN** the response contains that card's attributes, elements, abilities, and all of its editions with set, collector number, rarity and images

#### Scenario: Fetching a reprinted card
- **WHEN** a card that exists in two sets is requested
- **THEN** both editions appear in the response

#### Scenario: Requesting an unknown identifier
- **WHEN** an identifier matching no card is requested
- **THEN** the response is a not-found error and no catalogue data is returned

### Requirement: Responses carry what a client renders and no more
The system SHALL include identifying and descriptive fields, imagery, the attributes relevant to the card's type, and reference values resolved to their display form rather than raw codes. It SHALL NOT expose import-internal columns.

#### Scenario: Type-relevant attributes are returned
- **WHEN** a creature is returned
- **THEN** its Disciplines, tribe, elements and abilities are present, and the response is distinguishable from an attack's

#### Scenario: Reference values are resolved
- **WHEN** a card is returned
- **THEN** its type, tribe, rarity and set appear as their registered display values

#### Scenario: Import-internal columns stay hidden
- **WHEN** a card is returned
- **THEN** no fingerprint, canonical-name or source-key value appears in the response

### Requirement: Request parameters are validated
The system SHALL validate pagination and filter parameters, rejecting malformed values with a client error identifying the offending parameter.

#### Scenario: Non-numeric page
- **WHEN** a non-numeric page value is supplied
- **THEN** the request is rejected with a client error naming the parameter

#### Scenario: Non-positive page size
- **WHEN** a page size of zero or less is supplied
- **THEN** the request is rejected with a client error naming the parameter
