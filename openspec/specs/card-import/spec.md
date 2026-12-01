# card-import Specification

## Purpose

Owns loading the raw card records into the catalog: how reprints become one card with several editions, how references to vocabularies are resolved, what happens on a repeat run, and how data problems are surfaced instead of hidden.

## Requirements

### Requirement: A reprint is loaded as one card with several editions
The system SHALL group source records that share a card name and type into a single card, creating one edition per source record. Identity SHALL be determined by the normalised name and the card type, so that reprints across different sets collapse onto one card.

#### Scenario: A card in two sets becomes one card with two editions
- **WHEN** two source records share a name and type and differ only by set
- **THEN** one card is created with two editions, each carrying its own set, collector number and rarity

#### Scenario: Rules text shared by two editions is stored once
- **WHEN** two source records share a name and type and carry the same ability text
- **THEN** one card is created holding that text, and two editions are retained, each with its own set, collector number and rarity

#### Scenario: Differing rules text between editions is reported, not silently lost
- **WHEN** two source records share a name and type but carry different ability text
- **THEN** the card holds one of the two texts, both editions are retained, and the divergence is reported by card name and by the sets involved
- **AND** the report states that only one text can be stored, because rules text belongs to the card and not to the edition

#### Scenario: Every source record produces an edition
- **WHEN** an import processes the source records
- **THEN** the number of editions equals the number of source records, whether or not they pair up

### Requirement: Reference values are resolved rather than assumed
The system SHALL resolve each record's card type, tribe, rarity, set and elements to existing reference rows, registering a value that does not yet exist rather than discarding the record or storing an unresolvable reference.

#### Scenario: An unregistered tribe is registered and used
- **WHEN** an imported record names a tribe that has no reference row
- **THEN** the tribe is registered and the record is linked to it

#### Scenario: An absent rarity stays absent
- **WHEN** an imported record has no rarity value
- **THEN** its edition carries no rarity association, and no placeholder rarity is created

#### Scenario: An unrecognised placeholder is not treated as a value
- **WHEN** an imported record's tribe is an unrecognised marker rather than a tribe name
- **THEN** no reference row is created for it and the field is left unset

### Requirement: Type-specific attributes are persisted to their profile
The system SHALL write each card's attributes to the profile matching its type, converting source values to their stored representation, and SHALL attach elements and elemental energy cost as separate relations.

#### Scenario: A creature's Disciplines are stored as numbers
- **WHEN** a creature record carrying Courage, Power, Wisdom, Speed and Energy is imported
- **THEN** all five are stored as numeric values on that card's creature profile

#### Scenario: A multi-element card is stored once with several elements
- **WHEN** a creature declares several elements in one source field
- **THEN** one card is stored and associated with one element per declared value

#### Scenario: Elemental energy cost is stored per element
- **WHEN** an attack records a non-zero value for more than one element
- **THEN** one energy-cost entry is stored per element, each carrying its amount

#### Scenario: A card with no cost has no cost entries
- **WHEN** a record declares no energy cost
- **THEN** it stores no energy-cost entries, which is distinct from storing an amount of zero

### Requirement: Importing is repeatable without creating duplicates
The system SHALL re-run against the same source without inserting a second copy of any card or edition, updating what has changed and creating only what is new. This SHALL hold for records that lack a set or a collector number.

#### Scenario: Re-running against unchanged source
- **WHEN** an import runs against source records that have not changed
- **THEN** no card or edition is created, and the run reports zero creations

#### Scenario: Records lacking a set and a collector number do not duplicate
- **WHEN** source records carry neither a set nor a collector number, and the import is re-run
- **THEN** the existing editions are matched and updated rather than duplicated

#### Scenario: A changed source record updates its card
- **WHEN** a source record's values have changed since the previous import
- **THEN** the corresponding card reflects the new values instead of a second card being created

### Requirement: Import reports its outcome
The system SHALL report how many source records were processed, created, updated, skipped and errored, so the effect of a run is verifiable without inspecting the database.

#### Scenario: A successful run summarises itself
- **WHEN** an import completes
- **THEN** the report states the counts of processed, created, updated, skipped and errored records

#### Scenario: A no-change run says so
- **WHEN** an import runs against unchanged source
- **THEN** the report shows records processed with none created or updated

### Requirement: Data problems are surfaced, never silently dropped
The system SHALL report records it cannot import and data anomalies it detects, and SHALL NOT discard a record without recording why.

#### Scenario: A record without a usable identity is reported
- **WHEN** a source record has no usable name
- **THEN** the run reports it as errored with the reason, and does not import it

#### Scenario: Known placeholder values are flagged
- **WHEN** a record contains a placeholder such as the literal string "undefined", or a marker that is not a real value
- **THEN** the anomaly is recorded in the report rather than being treated as a legitimate value

#### Scenario: Source fields that are not mapped are listed
- **WHEN** a source field is found that the catalogue does not store
- **THEN** it is listed in the report as unmapped rather than being dropped without notice

### Requirement: Images are carried as URLs without being downloaded
The system SHALL store the image URLs present in the source and SHALL NOT perform any external download or re-hosting while importing.

#### Scenario: A record with image URLs is imported with them
- **WHEN** a source record carries image URLs
- **THEN** they are stored on that record's edition

#### Scenario: A record without a usable image URL
- **WHEN** a record carries only an opaque asset identifier and no URL
- **THEN** the edition is imported with no image URL, and the gap is reported rather than filled with a constructed link

#### Scenario: No network calls are made
- **WHEN** an import runs
- **THEN** no image is fetched from an external host as part of the import

### Requirement: Missing card data is recorded as a gap
The system SHALL record catalog information the source does not provide, rather than substituting an assumed value.

#### Scenario: Missing booster composition is recorded
- **WHEN** no booster or pack data exists in the source
- **THEN** the absence is reported, and no booster contents are created

#### Scenario: Absent energy cost is recorded
- **WHEN** creature, battlegear and location records carry no energy cost
- **THEN** their absence is reported as a gap that blocks deck-legality validation
