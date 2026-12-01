import 'dotenv/config';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

/**
 * Captures the API responses into `api-mock/`.
 *
 * The fixtures are taken from the running API rather than written by hand, so
 * that the frontend and the mobile application build against the shape the
 * API really returns.
 *
 * The API has to be running:
 *
 *   npm run start:prod
 *   npm run api:mock
 *
 * The script signs in two fixture users, clears the decks of the first one
 * and builds a deck with a composition, so that the deck builder's responses
 * have something real in them. The users are the ones below and are reused
 * from one run to the next, so the database does not fill up with them.
 */

const BASE = process.env.API_BASE ?? 'http://localhost:3000';
const OUT_DIR = process.env.API_MOCK_DIR ?? 'api-mock';

const OWNER = {
  username: 'fixture-owner',
  email: 'fixture-owner@example.com',
  password: 'umaSenhaLonga',
};
const RATER = {
  username: 'fixture-rater',
  email: 'fixture-rater@example.com',
  password: 'umaSenhaLonga',
};

interface Account {
  token: string;
  id: string;
}

async function call(
  method: string,
  path: string,
  { body, token }: { body?: unknown; token?: string } = {},
): Promise<{ status: number; body: any }> {
  const response = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(token === undefined ? {} : { Authorization: `Bearer ${token}` }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  const text = await response.text();
  let parsed: any = undefined;
  try {
    parsed = text ? JSON.parse(text) : undefined;
  } catch {
    parsed = text;
  }
  return { status: response.status, body: parsed };
}

/** Registers the user, or signs in when it already exists. */
async function account(who: typeof OWNER): Promise<Account> {
  const registered = await call('POST', '/auth/register', { body: who });
  if (registered.status === 201) {
    return {
      token: registered.body.accessToken,
      id: registered.body.user.id,
    };
  }

  const signedIn = await call('POST', '/auth/login', {
    body: { email: who.email, password: who.password },
  });
  if (signedIn.status !== 200) {
    throw new Error(
      `Could not sign in ${who.username}: ${signedIn.status} ${JSON.stringify(signedIn.body)}`,
    );
  }
  return { token: signedIn.body.accessToken, id: signedIn.body.user.id };
}

/** The cards of a type, from the API. */
async function cardsOfType(type: string, pageSize: number): Promise<any[]> {
  const response = await call('GET', `/cards?type=${type}&pageSize=${pageSize}`);
  if (response.status !== 200) {
    throw new Error(`Could not read the ${type} cards: ${response.status}`);
  }
  return response.body.data;
}

/** Writes a fixture to the folder. */
async function write(name: string, payload: unknown): Promise<void> {
  await mkdir(OUT_DIR, { recursive: true });
  const path = join(OUT_DIR, name);
  await writeFile(path, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
  console.log(`  ${name}`);
}

async function main(): Promise<void> {
  console.log(`Capturing the API of ${BASE}\n`);

  console.log('Signing in the fixture users');
  const owner = await account(OWNER);
  const rater = await account(RATER);

  console.log('Clearing the decks of the fixture owner');
  const existing = await call('GET', '/users/me/decks', { token: owner.token });
  if (existing.status === 200) {
    for (const deck of existing.body.data ?? []) {
      await call('DELETE', `/decks/${deck.id}`, { token: owner.token });
    }
  }

  console.log('Building the fixture deck');
  const created = await call('POST', '/decks', {
    token: owner.token,
    body: {
      name: 'Baralho de exemplo',
      description: 'Baralho de exemplo para as fixtures da API.',
      format: 'six-vs-six',
      visibility: 'private',
    },
  });
  if (created.status !== 201) {
    throw new Error(`Could not create the deck: ${created.status}`);
  }
  const deckId = created.body.id;

  // The composition has to satisfy the rules of the format: the Mugic cannot
  // be more than the creatures allow, and a Battlegear loyal to a tribe needs
  // a creature of that tribe.
  const creatures = await cardsOfType('creature', 6);
  const attacks = await cardsOfType('attack', 2);
  const battlegear = await cardsOfType('battlegear', 1);
  const locations = await cardsOfType('location', 2);
  const mugic = await cardsOfType('mugic', 1);

  const allowance = creatures.reduce(
    (sum, card) => sum + (card.creatureProfile?.mugicCounters ?? 0),
    0,
  );
  const entries = [
    ...creatures.map((card) => ({ cardId: card.id, quantity: 1 })),
    ...attacks.map((card) => ({ cardId: card.id, quantity: 1 })),
    ...locations.map((card) => ({ cardId: card.id, quantity: 1 })),
  ];
  if (allowance > 0 && mugic.length > 0) {
    entries.push({ cardId: mugic[0].id, quantity: 1 });
  }
  // A Battlegear that is loyal to a tribe needs a creature of that tribe, so
  // it only goes in when the creatures cover it.
  const gear = battlegear[0];
  const loyalTribe = gear?.battlegearProfile?.loyalTribe?.slug;
  const covered =
    loyalTribe === undefined ||
    creatures.some((card) => card.creatureProfile?.tribe?.slug === loyalTribe);
  if (gear && covered) {
    entries.push({ cardId: gear.id, quantity: 1 });
  }

  const composed = await call('PUT', `/decks/${deckId}/cards`, {
    token: owner.token,
    body: { cards: entries },
  });
  if (composed.status !== 200) {
    throw new Error(
      `Could not write the composition: ${composed.status} ${JSON.stringify(composed.body)}`,
    );
  }

  await call('PATCH', `/decks/${deckId}`, {
    token: owner.token,
    body: { visibility: 'public' },
  });

  await call('PUT', `/decks/${deckId}/ratings`, {
    token: rater.token,
    body: { score: 4 },
  });

  console.log(`\nWriting the fixtures to ${OUT_DIR}/`);

  const cards = await call('GET', '/cards?page=1&pageSize=100');
  await write('cards.response.json', cards.body);

  const boosters = await call('GET', '/boosters?page=1&pageSize=100');
  await write('boosters.response.json', boosters.body);

  const profile = await call('GET', '/users/me', { token: owner.token });
  await write('profile.response.json', profile.body);

  const deck = await call('GET', `/decks/${deckId}`, { token: owner.token });
  await write('decks.response.json', deck.body);

  const deckList = await call('GET', '/users/me/decks', { token: owner.token });
  await write('decks-list.response.json', deckList.body);

  const ratings = await call('GET', `/decks/${deckId}/ratings`);
  await write('ratings.response.json', ratings.body);

  const community = await call('GET', '/community/decks?page=1&pageSize=20');
  await write('community.response.json', community.body);

  const communityDeck = await call('GET', `/community/decks/${deckId}`);
  await write('community-deck.response.json', communityDeck.body);

  console.log('\nDone');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
