import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client';
import { runImport } from './run';

/**
 * Imports `mock/` into the catalogue. Safe to re-run: cards are keyed on
 * normalised name + type, prints on the total `source_key`.
 *
 *   npm run db:import
 */
async function main(): Promise<void> {
  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL as string }),
  });

  try {
    const report = await runImport(prisma, process.env.MOCK_DIR ?? 'mock');

    console.log('\nImport report');
    console.log('-'.repeat(60));
    console.log(`  processed        ${report.processed}`);
    console.log(`  cards            ${report.cards}`);
    console.log(`  prints           ${report.prints}`);
    console.log(`  cards created    ${report.created.cards}`);
    console.log(`  cards updated    ${report.updated.cards}`);
    console.log(`  prints created   ${report.created.prints}`);
    console.log(`  prints updated   ${report.updated.prints}`);
    console.log(`  skipped          ${report.skipped}`);
    console.log(`  errored          ${report.errored.length}`);
    console.log(`  no image URL     ${report.recordsWithoutImageUrl}`);
    console.log(`  sets registered  ${report.registeredSets.length}`);

    console.log('\nAnomalies');
    console.log('-'.repeat(60));
    console.log(`  placeholder values      ${report.anomalies.placeholderValue}`);
    console.log(`  unregistered references ${report.anomalies.unregisteredReference}`);
    console.log(`  fingerprint drift       ${report.anomalies.fingerprintDrift.length}`);
    console.log(`  divergent rules text    ${report.anomalies.divergentRulesText.length}`);
    if (report.anomalies.divergentRulesText.length) {
      console.log(
        '      Only one text can be stored per card: rules text belongs to the card, not to the edition.',
      );
      for (const d of report.anomalies.divergentRulesText) {
        console.log(`      ${d.card}: ${d.prints.join(' vs ')}`);
      }
    }
    for (const d of report.anomalies.fingerprintDrift) {
      console.log(`      DRIFT ${d.card}: stored="${d.stored}" source="${d.source}"`);
    }

    console.log('\nUnmapped source fields');
    console.log('-'.repeat(60));
    console.log(`  ${report.unmappedFields.join(', ')}`);

    console.log('\nKnown gaps');
    console.log('-'.repeat(60));
    for (const g of report.gaps) console.log(`  - ${g}`);

    if (report.errored.length) {
      console.log('\nErrored records');
      console.log('-'.repeat(60));
      for (const e of report.errored) console.log(`  ${e.sourceFile}: ${e.reason}`);
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error('Import failed:', e);
  process.exit(1);
});