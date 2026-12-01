# Spec Delta

## Purpose

Defines what the product shares between players: the listing of public decks,
the reading of one public deck, and the ratings that give a public deck its
score.

## ADDED Requirements

### Requirement: Public decks are listed with pagination, search and filters
The system SHALL list public decks with pagination, applying a default page size when none is requested and rejecting any request above a stated maximum. It SHALL allow searching by a fragment of a deck's name, filtering by the format of a deck, and ordering the result by creation date, by average rating or by number of ratings.

#### Scenario: Listing with no pagination parameters
- **WHEN** public decks are requested with no page or page-size parameters
- **THEN** the response returns the first page at the default page size, together with the total number of matching decks

#### Scenario: Requesting an oversized page
- **WHEN** a page size above the maximum is requested
- **THEN** the request is rejected with a client error naming the maximum, and no oversized query runs

#### Scenario: Requesting a page past the end
- **WHEN** a page beyond the last page is requested
- **THEN** the response is a successful empty page rather than an error

#### Scenario: Searching by a fragment of a name
- **WHEN** public decks are searched by part of a name
- **THEN** only decks whose names contain that fragment are returned, regardless of case

#### Scenario: Filtering by format
- **WHEN** public decks are filtered by a format
- **THEN** only decks of that format are returned

#### Scenario: Filtering by a format that does not exist
- **WHEN** public decks are filtered by a format the system does not recognise
- **THEN** the request is rejected with a client error rather than silently returning unfiltered results

#### Scenario: Ordering by creation date
- **WHEN** public decks are ordered by creation date
- **THEN** they are returned from the most recently created to the least recently created

#### Scenario: Ordering by average rating
- **WHEN** public decks are ordered by average rating
- **THEN** they are returned from the highest rated to the lowest rated

#### Scenario: Ordering by number of ratings
- **WHEN** public decks are ordered by number of ratings
- **THEN** they are returned from the most rated to the least rated

### Requirement: A listed deck carries a summary and not its composition
The system SHALL return each listed deck with its name, its owner, its format, its visibility, the number of cards it holds, its average rating and the number of ratings it has, and SHALL NOT return the composition itself.

#### Scenario: Reading a listed deck
- **WHEN** public decks are listed
- **THEN** each entry carries the deck's summary and no card of its composition

### Requirement: A public deck is readable with its composition and its author
The system SHALL return a public deck together with its composition and the identity of its owner.

#### Scenario: Reading a public deck
- **WHEN** a caller requests a public deck
- **THEN** the response carries the deck, its composition and the username of its owner

### Requirement: The community endpoints never expose a private deck
The system SHALL expose only public decks through the community endpoints. A private deck SHALL be reported as not found, in the same way as a deck that does not exist, and its owner, its composition and its rating count SHALL NOT appear in any listing.

#### Scenario: A private deck in a listing
- **WHEN** public decks are listed
- **THEN** no private deck appears in the result, whatever the search or the filter

#### Scenario: Requesting a private deck through the community endpoint
- **WHEN** a caller requests a private deck through the community endpoint
- **THEN** the request is rejected as not found and no information about the deck is returned

### Requirement: A user rates a public deck
The system SHALL let an authenticated user who does not own a deck give that deck a score from one to five, and SHALL store one rating per user and deck. The system SHALL refuse a rating of the caller's own deck, and SHALL refuse a rating of another user's private deck.

#### Scenario: Rating a public deck
- **WHEN** an authenticated user rates a public deck they do not own
- **THEN** the rating is stored and the deck's average and rating count reflect it

#### Scenario: Rating a deck the caller owns
- **WHEN** an authenticated user rates their own deck
- **THEN** the request is rejected and no rating is stored

#### Scenario: Rating another user's private deck
- **WHEN** an authenticated user rates another user's private deck
- **THEN** the request is rejected and no rating is stored

#### Scenario: A score outside the allowed range
- **WHEN** a rating carries a score below one or above five, or a score that is not a whole number
- **THEN** the request is rejected with a client error and no rating is stored

#### Scenario: Rating without a credential
- **WHEN** a rating is submitted without a credential
- **THEN** the request is rejected with an unauthorised error and no rating is stored

### Requirement: A rating can be changed or withdrawn by its author
The system SHALL let the user who gave a rating change its score or remove it, and SHALL refuse both from anyone else. Giving a rating for a deck that already carries one from the same user SHALL change that rating rather than add a second one.

#### Scenario: Rating a deck twice
- **WHEN** an authenticated user rates a deck they have already rated
- **THEN** the deck carries one rating from that user, carrying the new score

#### Scenario: Changing one's own rating
- **WHEN** the author of a rating submits a new score for the same deck
- **THEN** the rating carries the new score and the deck's average and rating count reflect it

#### Scenario: Withdrawing one's own rating
- **WHEN** the author of a rating removes it
- **THEN** the rating is gone and the deck's average and rating count reflect it

#### Scenario: Withdrawing somebody else's rating
- **WHEN** a caller other than the author removes a rating
- **THEN** the request is rejected and the rating is still there

### Requirement: The score of a deck is derived from its ratings
The system SHALL report a deck's average rating, the number of ratings it has and the distribution of its scores from one to five, and SHALL report the rating of the calling user when the caller has given one. The average SHALL be derived from the ratings that exist, and a deck with no ratings SHALL report no average.

#### Scenario: Reading the score of a rated deck
- **WHEN** a caller reads the ratings of a deck that carries ratings
- **THEN** the response carries the average, the number of ratings, the distribution from one to five, and the caller's own rating when the caller has given one

#### Scenario: Reading the score of an unrated deck
- **WHEN** a caller reads the ratings of a deck that carries none
- **THEN** the response carries no average, a rating count of zero and an empty distribution

#### Scenario: Reading the score without a credential
- **WHEN** a caller without a credential reads the ratings of a deck
- **THEN** the response carries the average, the count and the distribution, and no personal rating
