import 'dotenv/config';
import { defineConfig } from 'prisma/config';

/**
 * Prisma 7 configuration.
 *
 * The connection URL no longer lives in schema.prisma; it is configured here.
 * See openspec/changes/card-catalog-foundation/design.md.
 */
export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    // tsx, not ts-node: the generated Prisma 7 client is TypeScript that
    // imports sibling modules with `.js` specifiers (module: nodenext), which
    // ts-node fails to resolve back to `.ts`.
    seed: 'tsx prisma/seed.ts',
  },
  datasource: {
    url: process.env.DATABASE_URL,
  },
});