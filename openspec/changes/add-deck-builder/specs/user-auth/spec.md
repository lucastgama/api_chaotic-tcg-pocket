# Spec Delta

## Purpose

Defines the identity half of the product: how a person becomes a user, how a
user proves who they are on every later request, and what a caller is allowed
to read about themselves.

## ADDED Requirements

### Requirement: A user registers with a unique username and email
The system SHALL create a user from a username, an email address and a password. The username and the email SHALL each be unique across all users. The password SHALL be stored only as a hash, and no response SHALL carry the password or its hash.

#### Scenario: Registering with a new username and email
- **WHEN** a registration carries a username and an email that no user holds
- **THEN** the user is created and the response carries the new user's identifier and nothing that reveals the password

#### Scenario: Registering with an email another user already holds
- **WHEN** a registration carries an email that another user already holds
- **THEN** the request is rejected with a client error and no second user is created

#### Scenario: Registering with a username another user already holds
- **WHEN** a registration carries a username that another user already holds
- **THEN** the request is rejected with a client error and no second user is created

#### Scenario: Registering with an invalid field
- **WHEN** a registration carries an empty username, an email that is not an address, or a password below the minimum length
- **THEN** the request is rejected with a client error naming the offending field and no user is created

### Requirement: A registered user obtains a credential
The system SHALL authenticate a registered user from their email and password and return a signed credential that expires. The credential SHALL never be derived from, or reveal, the stored password.

#### Scenario: Logging in with the right credentials
- **WHEN** a login carries the email and password of a registered user
- **THEN** the response carries a signed credential and the user it belongs to

#### Scenario: Logging in with a wrong password
- **WHEN** a login carries a known email and a wrong password
- **THEN** the request is rejected with a client error and no credential is returned

#### Scenario: Logging in with an email nobody holds
- **WHEN** a login carries an email no user holds
- **THEN** the request is rejected with the same client error as a wrong password, so the response does not reveal whether the email is known

### Requirement: Authentication attempts are rate limited
The system SHALL limit how many authentication attempts one caller may make from one source within a window, so that credentials cannot be guessed by repetition.

#### Scenario: Exceeding the attempt limit
- **WHEN** a caller exceeds the permitted number of authentication attempts within the window
- **THEN** the request is rejected with a client error and no credential is issued, whether the credentials were right or wrong

### Requirement: A request carries the identity of its caller
The system SHALL accept a signed credential as proof of identity, and SHALL refuse a request that carries none, or one that is malformed, expired or not signed by this system.

#### Scenario: A request with a valid credential
- **WHEN** a request carries a credential the system issued and that has not expired
- **THEN** the request proceeds as the user that credential belongs to

#### Scenario: A request without a credential
- **WHEN** a request that requires a user carries no credential
- **THEN** the request is rejected with an unauthorised error and no protected data is returned

#### Scenario: A request with a forged or expired credential
- **WHEN** a request carries a credential the system did not issue, or one that has expired
- **THEN** the request is rejected with an unauthorised error and no protected data is returned

### Requirement: The profile of the authenticated user can be read and updated
The system SHALL return the profile of the authenticated user and allow the fields of that profile to be changed. No response SHALL carry the password hash, and the stored password SHALL NOT change through a profile update.

#### Scenario: Reading one's own profile
- **WHEN** an authenticated user requests their profile
- **THEN** the response carries their identifier, username and email, and no password hash

#### Scenario: Updating one's own profile
- **WHEN** an authenticated user submits a new username or a new email
- **THEN** the profile carries the new value and the change is reflected on the next read

#### Scenario: Updating a username another user already holds
- **WHEN** an authenticated user submits a username that another user already holds
- **THEN** the request is rejected with a client error and the profile is unchanged

#### Scenario: A profile update that carries a password
- **WHEN** an authenticated user submits a password field in a profile update
- **THEN** the password is ignored and the stored password does not change

### Requirement: The decks of the authenticated user can be listed
The system SHALL list the decks the authenticated user owns, including the private ones, and SHALL list no deck belonging to anyone else.

#### Scenario: Listing one's own decks
- **WHEN** an authenticated user requests their decks
- **THEN** the response carries every deck they own, whether private or public

#### Scenario: The listing is scoped to the caller
- **WHEN** an authenticated user requests their decks
- **THEN** the response carries no deck owned by another user
