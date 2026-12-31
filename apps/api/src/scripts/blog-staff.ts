// =============================================================================
// blog-staff - the accounts of the blog manager app at /blogs (root only).
//
// There is no sign-up and no admin screen for these accounts
// (build-docs/features/blog-manager.md): this script is the only way in.
//
// Run as root on the server, inside the API container, from the folder with
// DifAi's docker-compose.yml:
//
//   docker compose exec -T api node dist/scripts/blog-staff.js invite <email> "<name>"
//   docker compose exec -T api node dist/scripts/blog-staff.js list
//   docker compose exec -T api node dist/scripts/blog-staff.js remove <email>
//
// (or `docker exec <api-container> node dist/scripts/blog-staff.js ...`)
//
// or from a checkout with a .env:  npx tsx apps/api/src/scripts/blog-staff.ts list
//
// `invite` prints a link to set a password: 7 days, once. Give it to that
// person only; nothing is emailed. Inviting the same address again makes a new
// link, and the older one stops. Exits 1 when nothing was done.
// =============================================================================
/* eslint-disable no-console -- a command-line script */
import 'dotenv/config';
import { ZodError } from 'zod';
import { closeDb } from '../db/client';
import { env } from '../env';
import { INVITE_DAYS, blogStaff } from '../services/blog/staff.service';

const day = (d: Date | null): string =>
  d ? d.toLocaleString('en-GB', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' }) : 'never';

async function main(): Promise<boolean> {
  const [command, email = '', ...rest] = process.argv.slice(2);
  const name = rest.join(' ');
  if (!env.hasDatabase) {
    console.error('DATABASE_URL is not set.');
    return false;
  }
  if (command === 'invite' && email && name) {
    const r = await blogStaff.invite(email, name);
    const site = env.isProd ? 'https://difai.in' : env.webPublicBaseUrl.replace(/\/+$/, '');
    console.log(`${r.isNew ? 'Account made' : 'New link made'} for ${r.name} <${r.email}>.`);
    console.log(`Set a password here (works once, until ${day(r.expiresAt)} IST, ${INVITE_DAYS} days):`);
    console.log(`${site}/blogs/set-password?token=${r.token}`);
    return true;
  }
  if (command === 'list') {
    const rows = await blogStaff.list();
    if (!rows.length) console.log('No blog managers yet.');
    for (const r of rows) console.log(`${r.email}  ${r.name}  ${r.state}  last sign-in: ${day(r.lastSignInAt)}`);
    return true;
  }
  if (command === 'remove' && email) {
    const done = await blogStaff.remove(email);
    if (done) console.log(`Removed ${email}. They are signed out everywhere.`);
    else console.error(`No active blog manager uses "${email}".`);
    return done;
  }
  console.error('Usage: blog-staff invite <email> "<name>" | list | remove <email>');
  return false;
}

main()
  .catch((err) => {
    console.error(err instanceof ZodError ? err.issues.map((i) => i.message).join(' ') : err);
    return false;
  })
  .then(async (ok) => {
    await closeDb();
    process.exit(ok ? 0 : 1);
  });
