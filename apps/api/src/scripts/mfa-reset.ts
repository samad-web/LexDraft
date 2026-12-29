// =============================================================================
// mfa-reset - clear one account's two-step login from the server (root only).
//
// For when nobody can open /admin to do it: e.g. the only DifAi superadmin
// lost their phone and their backup codes. It does exactly what the console's
// "Reset two-step login" does (mfaService.resetForUser): clears the
// authenticator secret and backup codes, cancels open sign-in challenges,
// restarts the 14 days to set it up again, and writes an audit_log entry
// (action user.mfa.reset, actor "server-script", payload.via "server_script").
//
// Run as root on the server, inside the API container (it reads DATABASE_URL
// from the container env), from the folder with DifAi's docker-compose.yml:
//
//   docker compose exec -T api node dist/scripts/mfa-reset.js <login-email-or-username>
//
// (or `docker exec <api-container> node dist/scripts/mfa-reset.js <login>`)
//
// or from a checkout with a .env:  npx tsx apps/api/src/scripts/mfa-reset.ts <login>
//
// Prints what it changed. Exits 1 when no account matches.
// =============================================================================
/* eslint-disable no-console -- a command-line script */
import 'dotenv/config';
import { db } from '../db/client';
import { mfaService } from '../services/mfa.service';

async function main(): Promise<void> {
  const login = (process.argv[2] ?? '').trim();
  if (!login) {
    console.error('Usage: mfa-reset <login-email-or-username>');
    process.exit(1);
  }
  const sql = db();
  if (!sql) {
    console.error('DATABASE_URL is not set.');
    process.exit(1);
  }
  const rows = await sql<Array<{ id: string; email: string; is_superadmin: boolean }>>`
    select id, email, is_superadmin from users where lower(email) = lower(${login}) limit 2`;
  if (rows.length !== 1) {
    console.error(rows.length === 0 ? `No account uses "${login}".` : `More than one account matches "${login}".`);
    await sql.end();
    process.exit(1);
  }
  const user = rows[0]!;
  const out = await mfaService.resetForUser(user.id, { id: null, email: 'server-script' }, 'server_script');
  console.log(
    `Two-step login reset for ${out.email}${user.is_superadmin ? ' (superadmin)' : ''}. `
    + `${out.wasEnrolled ? 'It was set up; it is now off.' : 'It was not set up.'} `
    + 'They have 14 days to set it up again. Audit entry written.',
  );
  await sql.end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
