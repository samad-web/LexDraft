// =============================================================================
// nurture-v2-submit: send the nurture v2 WhatsApp templates to Meta (through
// Wasi) for review, or read their review status back
// (build-docs/features/whatsapp-nurture-v2.md).
//
//   node dist/scripts/nurture-v2-submit.js --dry-run         print the exact JSON bodies, send nothing
//   node dist/scripts/nurture-v2-submit.js                   submit every v2 template not yet submitted
//   node dist/scripts/nurture-v2-submit.js --keys a,b        only these keys (also ones already submitted)
//   node dist/scripts/nurture-v2-submit.js --keys a --force  submit again even if pending / approved
//   node dist/scripts/nurture-v2-submit.js --status          refresh and print every v2 template's status
//
// The sales team's meeting templates (templates-sales-team.ts: visit_confirmed,
// meeting_reminder, visit_on_my_way, rep_changed, their _ta Tamil copies and
// demo_keep_open_ta) are known here too, but only by name: --dry-run and
// --status show them, a submit takes them only with --keys, e.g.
//   node dist/scripts/nurture-v2-submit.js --dry-run --keys visit_confirmed,visit_confirmed_ta
//
// Runs inside the api container with its env (DATABASE_URL, WHATSAPP_PROVIDER,
// WASI_API_KEY). Uses the same function as POST /admin/sales/templates/:id/
// submit-approval, 400 ms apart. A template Wasi already has under that name
// (all 28 v2 templates were submitted through Wasi) is linked, never POSTed
// again; its warnings column says so. One line per template:
//   key | wasi name | status | category | warnings | error
// =============================================================================
import { closeDb, db } from '../db/client';
import { draftFor, refreshApprovalStatus, submitTemplateForApproval, type TemplateRow } from '../services/sales/admin.service';
import { SEED_V2 } from '../services/sales/defaults-v2';
import { SEED_SALES_TEAM } from '../services/sales/templates-sales-team';
import { requestBodyFor, validateForMeta, wasiConfigured } from '../services/sales/wasi-templates.service';

export interface CliArgs { dryRun: boolean; status: boolean; force: boolean; keys: string[] | null; help: boolean }

export function parseArgs(argv: string[]): CliArgs {
  const out: CliArgs = { dryRun: false, status: false, force: false, keys: null, help: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a === '--dry-run') out.dryRun = true;
    else if (a === '--status') out.status = true;
    else if (a === '--force') out.force = true;
    else if (a === '--help' || a === '-h') out.help = true;
    else if (a === '--keys' || a.startsWith('--keys=')) {
      const v = a.includes('=') ? a.slice(a.indexOf('=') + 1) : argv[++i] ?? '';
      out.keys = v.split(',').map((k) => k.trim()).filter(Boolean);
    } else throw new Error(`Unknown option ${a}`);
  }
  return out;
}

const USAGE = 'usage: node dist/scripts/nurture-v2-submit.js [--dry-run] [--keys a,b] [--force] | --status [--keys a,b]';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const cell = (v: unknown) => String(v ?? '-').replace(/\s*\n\s*/g, ' ').replace(/\|/g, '/') || '-';
export const line = (cols: unknown[]) => cols.map(cell).join(' | ');
const errText = (err: unknown) => (err instanceof Error ? err.message : String(err));

/**
 * v2 and sales team rows, optionally only `keys`. Without keys and not
 * --status / --dry-run: only the v2 ones never submitted (sales team
 * templates are submitted only when named with --keys).
 */
async function pick(args: CliArgs): Promise<TemplateRow[]> {
  const sql = db();
  if (!sql) throw new Error('No database configured (DATABASE_URL)');
  const rows = await sql<TemplateRow[]>`
    select * from crm_message_templates where seed_key = any(${[SEED_V2, SEED_SALES_TEAM]}::text[]) order by key`;
  if (args.keys) {
    const missing = args.keys.filter((k) => !rows.some((r) => r.key === k));
    if (missing.length) throw new Error(`Not v2 or sales team templates in this database: ${missing.join(', ')}`);
    return rows.filter((r) => args.keys!.includes(r.key));
  }
  if (args.status || args.dryRun) return rows;
  return rows.filter((r) => r.seed_key === SEED_V2 && r.wasi_status == null);
}

export async function run(args: CliArgs, print: (s: string) => void = (s) => console.log(s)): Promise<number> {
  if (args.help) { print(USAGE); return 0; }
  const rows = await pick(args);
  if (!rows.length) {
    print(args.keys ? 'Nothing to do.' : 'No v2 templates to process (none in the database yet, or all already submitted). The sales job seeds them (ensureDefaultsV2).');
    return 0;
  }
  if (!args.dryRun && !wasiConfigured()) { print('Wasi is not configured (WHATSAPP_PROVIDER=wasi and WASI_API_KEY). Use --dry-run to see the bodies.'); return 2; }

  let failed = 0;
  print(line(['key', 'wasi name', 'status', 'category', 'warnings', 'error']));
  for (const [i, row] of rows.entries()) {
    if (i > 0 && !args.dryRun) await sleep(400);
    const draft = draftFor(row);
    try {
      if (args.dryRun) {
        const problems = validateForMeta(draft);
        print(line([row.key, draft.wasiName, row.wasi_status ?? 'not_submitted', draft.category, '-', problems.join(' ') || '-']));
        if (problems.length) failed++;
        else print(JSON.stringify(await requestBodyFor(draft), null, 2));
      } else if (args.status) {
        const t = await refreshApprovalStatus(row.id);
        print(line([t.key, t.wasiTemplate ?? draft.wasiName, t.approvalStatus, t.wasiCategory, t.wasiReason, '-']));
      } else {
        const t = await submitTemplateForApproval(row.id, { force: args.force });
        print(line([t.key, t.wasiTemplate, t.wasiStatus, t.wasiCategory, t.warnings.join(' '), '-']));
      }
    } catch (err) {
      failed++;
      print(line([row.key, draft.wasiName, row.wasi_status ?? 'not_submitted', row.wasi_category ?? draft.category, '-', errText(err)]));
    }
  }
  print(`${rows.length} template${rows.length === 1 ? '' : 's'}, ${failed} with an error${args.dryRun ? ' (dry run: nothing sent)' : ''}.`);
  return failed ? 1 : 0;
}

async function main() {
  let code = 1;
  try {
    code = await run(parseArgs(process.argv.slice(2)));
  } catch (err) {
    console.error(errText(err));
    console.error(USAGE);
  } finally {
    await closeDb().catch(() => undefined);
  }
  process.exit(code);
}

// Run only as a script (tests import run / parseArgs).
if (typeof require !== 'undefined' && typeof module !== 'undefined' && require.main === module) void main();
