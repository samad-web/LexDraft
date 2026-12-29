/* eslint-disable no-console */
// =============================================================================
// legal-pack-backfill — the Terms + Privacy PDF for customers from before the
// automatic email (build-docs/features/legal-pack-email.md).
//
// Owner decision 2026-12-29: existing customers are NOT emailed automatically.
// This lists the active paid and free (complimentary) firms whose owner has no
// 'sent' row for the current terms version. DRY RUN by default: nothing is
// sent unless --send is given.
//
//   in the API container (compiled):
//     node dist/scripts/legal-pack-backfill.js            # list only
//     node dist/scripts/legal-pack-backfill.js --send     # send to the list
//   locally:
//     pnpm --filter @lexdraft/api exec tsx src/scripts/legal-pack-backfill.ts [--send]
//
// Sends go through the same rules as the automatic email (once per version,
// never to superadmins / test accounts / demo firms, nothing outdated) and are
// recorded in legal_pack_emails with reason first_payment or complimentary.
// =============================================================================
import 'dotenv/config';
import { closeDb, db } from '../db/client';
import { TERMS_VERSION } from '../lib/legal';
import { legalPackEmailService, loadLegalDocument } from '../services/legal-pack-email.service';

const send = process.argv.includes('--send');
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main(): Promise<void> {
  if (!db()) {
    console.error('No DATABASE_URL configured.');
    process.exitCode = 2;
    return;
  }
  const doc = await loadLegalDocument();
  console.log(`Terms version ${TERMS_VERSION}. PDF: ${doc.ok ? `ready (version ${doc.version}${doc.effective ? `, effective ${doc.effective}` : ''})` : `NOT READY - ${doc.error}`}`);
  const list = await legalPackEmailService.backfillCandidates();
  if (!list.length) {
    console.log('Nobody to send to: every active paid / free firm owner already has it.');
    return;
  }
  console.log(`${list.length} firm owner(s) without the current Terms + Privacy PDF:`);
  for (const c of list) console.log(`  ${c.reason.padEnd(13)}  ${c.email.padEnd(40)}  ${c.firm_name}`);
  if (!send) {
    console.log('\nDry run: nothing sent. Run again with --send to email them.');
    return;
  }
  if (!doc.ok) {
    console.error('\nNot sending: the PDF is not ready (see above).');
    process.exitCode = 1;
    return;
  }
  const counts: Record<string, number> = {};
  for (const c of list) {
    const out = await legalPackEmailService.backfillOne(c.user_id, c.reason);
    counts[out.status] = (counts[out.status] ?? 0) + 1;
    console.log(`  ${out.status.padEnd(12)}  ${c.email}${out.error ? `  (${out.error})` : ''}`);
    await sleep(1000); // gentle on the Google SMTP sending limits
  }
  console.log('\nDone:', counts);
}

main()
  .catch((e) => {
    console.error('legal-pack-backfill failed:', e);
    process.exitCode = 1;
  })
  .finally(() => closeDb());
