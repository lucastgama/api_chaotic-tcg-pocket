# Spec Delta

## Purpose

Defines the deck builder: the decks a user owns, the composition of cards
inside a deck, the rules a composition must satisfy before it is stored, and
the visibility that decides who may read a deck.

## ADDED Requirements

### Requirement: A deck is created for its authenticated owner
The system SHALL create a deck from a name, an optional description, a format and a visibility, for the user whose identity the request carries. The owner SHALL be taken from that identity and never from the request body, and the format and visibility SHALL be values the system recognises.

#### Scenario: Creating a deck
- **WHEN** an authenticated user submits a name, a format and a visibility
- **THEN** the deck is created, owned by that user, and the response carries the new deck

#### Scenario: Creating a deck whose body names another owner
- **WHEN** a request creating a deck carries an owner identifier
- **THEN** that identifier is ignored and the deck is owned by the user whose identity the request carries

#### Scenario: Creating a deck with an unknown format
- **WHEN** a request creating a deck carries a format the system does not recognise
- **THEN** the request is rejected with a client error and no deck is created

#### Scenario: Creating a deck with an unknown visibility
- **WHEN** a request creating a deck carries a visibility the system does not recognise
- **THEN** the request is rejected with a client error and no deck is created

#### Scenario: Creating a deck without a name
- **WHEN** a request creating a deck carries no name
- **THEN** the request is rejected with a client error naming the offending field and no deck is created

### Requirement: A user may own at most five decks
The system SHALL refuse to create a deck for a user who already owns five decks, and SHALL hold that limit when several requests arrive at once.

#### Scenario: Creating the fifth deck
- **WHEN** an authenticated user who owns four decks creates another deck
- **THEN** the deck is created and the user then owns five

#### Scenario: Creating a sixth deck
- **WHEN** an authenticated user who already owns five decks creates another deck
- **THEN** the request is rejected with a client error and the user still owns five decks

#### Scenario: Two creations arriving at once
- **WHEN** an authenticated user who owns four decks creates two decks simultaneously
- **THEN** at most one of them is created, so the user never ends up owning more than five decks

### Requirement: A deck is read according to its visibility
The system SHALL return a deck to its owner whether it is private or public, and to any other caller only when the deck is public. A deck the caller may not read SHALL be indistinguishable from a deck that does not exist.

#### Scenario: The owner reads their own private deck
- **WHEN** the owner of a private deck requests it
- **THEN** the response carries the deck and its composition

#### Scenario: Another user reads a public deck
- **WHEN** any caller requests a public deck
- **THEN** the response carries the deck and its composition

#### Scenario: Another user reads a private deck
- **WHEN** a caller other than the owner requests a private deck
- **THEN** the request is rejected as not found and the response carries no information that the deck exists

#### Scenario: Requesting a deck that does not exist
- **WHEN** a caller requests a deck identifier that matches no deck
- **THEN** the request is rejected as not found, in the same way as a private deck

### Requirement: The owner may change a deck
The system SHALL allow the owner of a deck to change its name, description, format and visibility. The system SHALL refuse such a change from anyone else, and a change of format SHALL be refused while the composition breaks the rules of the format being changed to.

#### Scenario: The owner renames a deck
- **WHEN** the owner of a deck submits a new name
- **THEN** the deck carries the new name

#### Scenario: The owner changes the visibility
- **WHEN** the owner of a deck submits a new visibility
- **THEN** the deck carries the new visibility and is thereafter readable or hidden accordingly

#### Scenario: The owner changes the format of a legal composition
- **WHEN** the owner of a deck submits a new format and the composition satisfies that format's rules
- **THEN** the deck carries the new format

#### Scenario: The owner changes the format of an illegal composition
- **WHEN** the owner of a deck submits a new format and the composition breaks that format's rules
- **THEN** the request is rejected with a client error and the deck keeps its previous format

#### Scenario: Another user changes a deck
- **WHEN** a caller other than the owner submits a change to a deck
- **THEN** the request is rejected and the deck is unchanged

### Requirement: The owner may delete a deck
The system SHALL allow the owner of a deck to delete it, and SHALL refuse the deletion from anyone else. Deleting a deck SHALL remove its composition and its ratings, and SHALL leave the catalogue of cards untouched.

#### Scenario: The owner deletes a deck
- **WHEN** the owner of a deck deletes it
- **THEN** the deck is gone and a later request for it is rejected as not found

#### Scenario: Another user deletes a deck
- **WHEN** a caller other than the owner deletes a deck
- **THEN** the request is rejected and the deck is still there

### Requirement: The composition of a deck is replaced as a whole
The system SHALL replace the whole composition of a deck when one is submitted, and SHALL accept only the owner of that deck. The composition SHALL hold an entry for each card, with the quantity of copies and the position of the entry.

#### Scenario: Replacing a composition
- **WHEN** the owner of a deck submits a composition
- **THEN** the deck holds exactly the submitted entries, and the cards that were there before are gone

#### Scenario: Submitting an empty composition
- **WHEN** the owner of a deck submits a composition with no entries
- **THEN** the deck is left with no cards

#### Scenario: Another user replaces a composition
- **WHEN** a caller other than the owner submits a composition
- **THEN** the request is rejected and the composition is unchanged

#### Scenario: Two entries for the same card
- **WHEN** a submitted composition holds the same card in more than one entry
- **THEN** the request is rejected with a client error and the composition is unchanged

### Requirement: A composition may only hold cards the catalogue holds
The system SHALL accept an entry only when it names a card that exists in the catalogue, and SHALL reject the whole composition when any entry names a card that does not exist. An entry names the card itself, not one of its editions, so that a reprint is the same card for deckbuilding.

#### Scenario: A composition of cards the catalogue holds
- **WHEN** the owner submits a composition naming cards that exist
- **THEN** the composition is accepted

#### Scenario: A composition naming a card that does not exist
- **WHEN** the owner submits a composition in which one entry names a card the catalogue does not hold
- **THEN** the request is rejected with a client error and no part of the composition is stored

### Requirement: A composition may only hold the card types the format permits
The system SHALL reject a composition that holds a card type the format does not permit, and SHALL reject it as a whole.

#### Scenario: A composition of permitted card types
- **WHEN** the owner submits a composition holding only card types the format permits
- **THEN** the composition is accepted

#### Scenario: A composition holding a card type the format does not permit
- **WHEN** the owner submits a composition holding a card type the format does not permit
- **THEN** the request is rejected with a client error and no part of the composition is stored

### Requirement: The counts and totals of a composition stay within the limits of its format
The system SHALL reject a composition that exceeds a limit of its format, and SHALL reject it as a whole. The limits of a format are the number of creatures, the number of Battlegear, the number of attacks, the number of locations, the total of build points and the number of copies of one card.

#### Scenario: A composition within the limits of its format
- **WHEN** the owner submits a composition that stays within every limit of the format
- **THEN** the composition is accepted

#### Scenario: A composition with too many creatures
- **WHEN** the owner submits a composition holding more creatures than the format permits
- **THEN** the request is rejected with a client error naming the limit and no part of the composition is stored

#### Scenario: A composition with too many attacks
- **WHEN** the owner submits a composition holding more attacks than the format permits
- **THEN** the request is rejected with a client error naming the limit and no part of the composition is stored

#### Scenario: A composition with too many Battlegear
- **WHEN** the owner submits a composition holding more Battlegear than the format permits
- **THEN** the request is rejected with a client error naming the limit and no part of the composition is stored

#### Scenario: A composition over the build-point limit
- **WHEN** the owner submits a composition whose attacks total more build points than the format permits
- **THEN** the request is rejected with a client error naming the limit and no part of the composition is stored

#### Scenario: A composition with too many locations
- **WHEN** the owner submits a composition holding more locations than the format permits
- **THEN** the request is rejected with a client error naming the limit and no part of the composition is stored

#### Scenario: A composition with too many copies of one card
- **WHEN** the owner submits a composition holding more copies of one card than the format permits
- **THEN** the request is rejected with a client error naming the limit and no part of the composition is stored

### Requirement: A composition may not hold more Mugic than its creatures allow
The system SHALL reject a composition holding more Mugic than the creatures in that composition allow, and SHALL reject it as a whole.

#### Scenario: A composition whose Mugic fits the creatures
- **WHEN** the owner submits a composition holding no more Mugic than the Mugic counters of its creatures allow
- **THEN** the composition is accepted

#### Scenario: A composition with too much Mugic
- **WHEN** the owner submits a composition holding more Mugic than the Mugic counters of its creatures allow
- **THEN** the request is rejected with a client error and no part of the composition is stored

### Requirement: A loyal Battlegear requires a creature of its tribe
The system SHALL reject a composition that holds Battlegear loyal to a tribe it holds no creature of, and SHALL reject it as a whole.

#### Scenario: A composition whose Battlegear matches a creature
- **WHEN** the owner submits a composition whose Battlegear is loyal to a tribe the composition holds a creature of
- **THEN** the composition is accepted

#### Scenario: A composition whose Battlegear matches no creature
- **WHEN** the owner submits a composition whose Battlegear is loyal to a tribe the composition holds no creature of
- **THEN** the request is rejected with a client error and no part of the composition is stored

### Requirement: The cards of a deck are presented like any other card
The system SHALL present the cards of a deck with the same attributes, resolved reference values and imagery as a card returned by the card endpoint, and SHALL keep every import-internal column out of the response.

#### Scenario: Reading the cards of a deck
- **WHEN** a caller reads a deck they may see
- **THEN** each card carries its type, tribe, elements, ability and imagery as registered display values

#### Scenario: No import-internal column in a deck
- **WHEN** a caller reads a deck
- **THEN** no fingerprint, canonical-name or source-key value appears in the response
