import 'dotenv/config';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

/**
 * Checks that the fixtures in `api-mock/` parse and that their shape is the
 * shape the API returns.
 *
 * The shape is compared key by key, recursively, so a fixture that is stale
 * — a field that was added to the API and not to the fixture, or the other
 * way round — is caught here.
 *
 * The API has to be running:
 *
 *   npm run start:prod
 *   npx tsx src/api-mock/verify.ts
 */

const BASE = process.env.API_BASE ?? 'http://localhost:3000';
const OUT_DIR = process.env.API_MOCK_DIR ?? 'api-mock';

let failures = 0;
const check = (label: string, ok: boolean, detail = '') => {
  console.log(`  ${ok ? 'OK   ' : 'FALHA'} ${label}${detail ? ' — ' + detail : ''}`);
  if (!ok) failures++;
};

async function call(
  method: string,
  path: string,
  { body, token }: { body?: unknown; token?: string } = {},
): Promise<any> {
  const response = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(token === undefined ? {} : { Authorization: `Bearer ${token}` }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  try {
    return text ? JSON.parse(text) : undefined;
  } catch {
    return text;
  }
}

/** The keys of a value, the way the shape is compared. */
function shapeOf(value: unknown, depth = 0): unknown {
  if (Array.isArray(value)) {
    return value.length === 0 ? [] : [shapeOf(value[0], depth + 1)];
  }
  if (value && typeof value === 'object' && depth < 6) {
    const result: Record<string, unknown> = {};
    for (const key of Object.keys(value as object).sort()) {
      result[key] = shapeOf((value as any)[key], depth + 1);
    }
    return result;
  }
  return typeof value;
}

async function main(): Promise<void> {
  console.log(`Checking the fixtures against ${BASE}\n`);

  // The fixtures of the deck builder need a signed in user, so the fixture
  // owner is signed in the same way the capture does.
  const login = await call('POST', '/auth/login', {
    body: { email: 'fixture-owner@example.com', password: 'umaSenhaLonga' },
  });
  const token = login?.accessToken;
  if (!token) {
    console.error('Could not sign in the fixture owner. Run npm run api:mock first.');
    process.exit(1);
  }

  const decks = JSON.parse(
    await readFile(join(OUT_DIR, 'decks-list.response.json'), 'utf8'),
  );
  const deckId = decks.data?.[0]?.id;

  const checks: { file: string; live: () => Promise<any> }[] = [
    { file: 'cards.response.json', live: () => call('GET', '/cards?page=1&pageSize=100') },
    {
      file: 'boosters.response.json',
      live: () => call('GET', '/boosters?page=1&pageSize=100'),
    },
    { file: 'profile.response.json', live: () => call('GET', '/users/me', { token }) },
    {
      file: 'decks.response.json',
      live: () => call('GET', `/decks/${deckId}`, { token }),
    },
    {
      file: 'decks-list.response.json',
      live: () => call('GET', '/users/me/decks', { token }),
    },
    {
      file: 'ratings.response.json',
      live: () => call('GET', `/decks/${deckId}/ratings`),
    },
    {
      file: 'community.response.json',
      live: () => call('GET', '/community/decks?page=1&pageSize=20'),
    },
    {
      file: 'community-deck.response.json',
      live: () => call('GET', `/community/decks/${deckId}`),
    },
  ];

  console.log('The fixtures parse');
  const fixtures = new Map<string, unknown>();
  for (const { file } of checks) {
    try {
      fixtures.set(file, JSON.parse(await readFile(join(OUT_DIR, file), 'utf8')));
      check(`${file} parseia`, true);
    } catch (error) {
      check(`${file} parseia`, false, (error as Error).message);
    }
  }

  console.log('\nThe shape of the fixtures is the shape of the API');
  for (const { file, live } of checks) {
    const fixture = fixtures.get(file);
    if (fixture === undefined) continue;

    const actual = await live();
    const same = JSON.stringify(shapeOf(fixture)) === JSON.stringify(shapeOf(actual));
    check(`${file} tem a mesma forma que a API`, same);
    if (!same) {
      console.log(`    fixture: ${JSON.stringify(shapeOf(fixture)).slice(0, 400)}`);
      console.log(`    API:     ${JSON.stringify(shapeOf(actual)).slice(0, 400)}`);
    }
  }

  console.log(
    `\nRESULTADO: ${
      failures === 0 ? 'as fixtures estao certas' : `${failures} falhas`
    }`,
  );
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
