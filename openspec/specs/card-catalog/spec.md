# card-catalog Specification

## Purpose

Owns the persisted model of the Chaotic card catalog: how a card's identity is separated from its set-specific editions, how the game's vocabularies are stored as extensible data, and how the reference values observed in the source records are represented.

## Requirements

### Requirement: Card identity is separate from its editions
The system SHALL store a card's conceptual identity (name, type, attributes, abilities) separately from each set-specific edition (set, collector number, rarity, per-print imagery). A card that appears in two sets SHALL be representable as exactly one card with two editions.

#### Scenario: A card reprinted in two sets is representable
- **WHEN** a card design is available in two different sets
- **THEN** it is stored as one card associated with two separate editions, each carrying its own set, collector number and rarity

#### Scenario: Set-specific data is not attributed to the card
- **WHEN** a card is read from the catalog
- **THEN** set code, collector number, rarity and imagery are presented per edition and never as properties of the card itself

### Requirement: Cards and editions retain room for source traceability
The system SHALL reserve an identifier on both cards and editions that records where the data originated, so that any persisted row can later be traced back to the source record it came from and re-synchronized against it.

#### Scenario: Source identity is retained
- **WHEN** a card or edition row is created from a source record
- **THEN** it carries the source record's original identifier alongside its own identity

### Requirement: Game vocabularies are stored as extensible data
The system SHALL store card types, tribes, rarities, elements, and sets as records in lookup tables rather than fixed enumerations, so that a new value of any kind can be registered without altering the database schema.

#### Scenario: A new tribe is registered without a schema change
- **WHEN** a tribe absent from the catalog is registered
- **THEN** cards can thereafter be assigned to it, with no database schema migration

#### Scenario: A new rarity is registered with its presentation
- **WHEN** a rarity is registered with a name, display label and colour
- **THEN** it is immediately usable for editions and queryable by display value

#### Scenario: No game vocabulary is hardcoded
- **WHEN** the schema is inspected
- **THEN** no tribe, rarity, element, set or card type is expressed as a fixed enumeration

### Requirement: A card may carry multiple elements
The system SHALL associate elements with cards through a many-to-many relationship, so a card with several elements is represented without duplicating the card row.

#### Scenario: A multi-element card is represented once
- **WHEN** a card declares four elements
- **THEN** the card row is associated with four element records through the relationship

#### Scenario: A card may belong to no element
- **WHEN** a card declares no elements
- **THEN** it is representable with no element associations, without a placeholder element being created

### Requirement: Type-specific attributes are retained per card type
The system SHALL retain the attributes unique to each card type — creature Disciplines, Mugic counters and cost, attack damage and energy cost, battlegear traits, and location initiative — such that a card exposes only the attributes belonging to its own type.

#### Scenario: A creature's Disciplines are addressable
- **WHEN** a creature card is stored
- **THEN** its Courage, Power, Wisdom, Speed and Energy are queryable as numeric values

#### Scenario: Attributes of one type do not appear on another
- **WHEN** an attack card is stored
- **THEN** creature attributes are not present on it as populated values, and attack damage and energy cost are addressable instead

#### Scenario: A card has at most one profile of its own type
- **WHEN** a card is stored
- **THEN** it carries at most one profile corresponding to its declared card type

### Requirement: Energy cost is stored per element
The system SHALL store a card's elemental energy cost as one entry per element with an amount, rather than as fixed per-element columns.

#### Scenario: A multi-element cost is represented
- **WHEN** an attack costs 5 Ember and 5 Diamond
- **THEN** two cost entries are recorded against the card, one per element, each carrying its amount

#### Scenario: A card may carry no cost
- **WHEN** a card has no energy cost in the source
- **THEN** it simply has no cost entries, which is distinct from a cost of zero

### Requirement: Reference vocabularies are populated from observed source values
The system SHALL populate the reference tables with the card types, tribes, rarities, elements and sets actually observed in the source records, so that those values exist as queryable data after setup.

#### Scenario: Observed rarities exist as data
- **WHEN** setup completes
- **THEN** the rarity table contains the rarities observed in the source records

#### Scenario: Absent source values are not invented
- **WHEN** a source record has no rarity, or carries an unrecognised placeholder marker
- **THEN** no reference value is fabricated for it and the field is left unset

### Requirement: Booster composition is never inferred
The system SHALL provide booster and booster-composition records only from data that identifies them. Where no such data exists, the catalog SHALL contain no booster composition rather than a derived or assumed one.

#### Scenario: No booster data exists in the source
- **WHEN** the source records contain no booster, pack, or per-set card-list information
- **THEN** the catalog exposes the booster structures but contains no invented composition

#### Scenario: Reissued sets do not imply pack contents
- **WHEN** one set reissues cards from another set
- **THEN** that relationship does not populate booster composition

#### Scenario: Quantities and odds may be absent
- **WHEN** a booster composition record exists without known quantity or draw odds
- **THEN** it is representable with those values unset rather than requiring fabricated numbers
