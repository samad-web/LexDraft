// =============================================================================
// flow-test: run one WhatsApp flow start to finish on your own phone, now
// (services/sales/flow-test.ts; the admin "Test on my phone" button does the same).
//
//   node dist/scripts/flow-test.js --flow v2_signup
//   node dist/scripts/flow-test.js --flow v2_signup --account chambers --channel paid_social
//   node dist/scripts/flow-test.js --flow v2_paid --drafts 1 --since-paid 0 --reply-wait 120
//
//   --flow        a flow's seed key (v2_signup, v2_checkout, v2_demo_missed, v2_demo_done, v2_paid) or its id
//   --phone       the number to test on; default: the test number saved in sales settings
//   --account     advocate | chambers | firm | student     --channel  e.g. paid_social
//   --topic       e.g. s138     --demo yes|no     --drafts N     --since-paid N
//   --reply-wait  seconds a wait-for-reply step waits for your tap (default 90)
//   --gap         seconds between messages (default 5)
//
// Runs inside the api container with its env. Real WhatsApp messages: waits
// skipped, no quiet hours or caps. The number's yes to tips is recorded.
// The phone is never printed in full.
// =============================================================================
import { closeDb, db } from '../db/client';
import { readSettings } from '../services/sales/messaging';
import { runFlowTest, type FlowTestFacts, type FlowTestInput } from '../services/sales/flow-test';

export interface FlowTestArgs { flow: string | null; phone: string | null; facts: FlowTestFacts; replyWait?: number; gap?: number; help: boolean }

export function parseFlowTestArgs(argv: string[]): FlowTestArgs {
  const out: FlowTestArgs = { flow: null, phone: null, facts: {}, help: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    const val = () => { const v = argv[++i]; if (v === undefined) throw new Error(`${a} needs a value`); return v; };
    const num = () => { const n = Number(val()); if (!Number.isFinite(n) || n < 0) throw new Error(`${a} needs a number`); return n; };
    if (a === '--help' || a === '-h') out.help = true;
    else if (a === '--flow') out.flow = val();
    else if (a === '--phone') out.phone = val();
    else if (a === '--account') {
      const v = val();
      if (!['advocate', 'chambers', 'firm', 'student'].includes(v)) throw new Error('--account is advocate, chambers, firm or student');
      out.facts.accountType = v as FlowTestFacts['accountType'];
    } else if (a === '--channel') out.facts.channel = val();
    else if (a === '--topic') out.facts.topic = val();
    else if (a === '--demo') out.facts.hasDemo = val() === 'yes';
    else if (a === '--drafts') out.facts.drafts = num();
    else if (a === '--since-paid') out.facts.draftsSincePaid = num();
    else if (a === '--reply-wait') out.replyWait = num();
    else if (a === '--gap') out.gap = num();
    else throw new Error(`Unknown option ${a}`);
  }
  return out;
}

const masked = (p: string) => `…${p.slice(-3)}`;

async function main() {
  let code = 0;
  try {
    const args = parseFlowTestArgs(process.argv.slice(2));
    if (args.help || !args.flow) { console.log('Usage: node dist/scripts/flow-test.js --flow <seed key or id> [--account …] (see the file header)'); process.exit(args.help ? 0 : 1); }
    const sql = db();
    if (!sql) throw new Error('No database (DATABASE_URL)');
    const uuid = /^[0-9a-f-]{36}$/i.test(args.flow);
    const [flow] = uuid
      ? await sql<{ id: string; name: string }[]>`select id, name from wa_flows where id = ${args.flow}::uuid`
      : await sql<{ id: string; name: string }[]>`select id, name from wa_flows where seed_key = ${args.flow}`;
    if (!flow) throw new Error(`No flow ${args.flow}`);
    const phone = args.phone ?? (await readSettings()).testPhone;
    if (!phone) throw new Error('No --phone and no test number saved (Templates → Send test saves one)');
    const input: FlowTestInput = { phone, facts: args.facts, replyWaitSeconds: args.replyWait, gapSeconds: args.gap };
    console.log(`Testing "${flow.name}" on ${masked(phone)} ${JSON.stringify(args.facts)}`);
    const r = await runFlowTest(flow.id, input, { id: null, email: 'flow-test script' }, (line) => console.log(`  ${line}`));
    console.log(`Lead ${r.leadCode}${r.leadCreated ? ' (new test lead)' : ''} · run ${r.runId}`);
    for (const s of r.steps) console.log(`  ${s.type.padEnd(10)} ${s.outcome}${s.detail && !s.detail.startsWith('{') ? ` · ${s.detail.slice(0, 160)}` : ''}`);
    console.log(`Result: ${r.status}${r.reason ? ` (${r.reason})` : ''} · ${r.sent} WhatsApp message${r.sent === 1 ? '' : 's'} sent`);
    if (r.delivery) console.log(`WhatsApp says: ${r.delivery.delivered + r.delivery.read} delivered (${r.delivery.read} read), ${r.delivery.failed} not delivered, ${r.delivery.unknown} unknown; ${r.delivery.checked - r.delivery.delivered - r.delivery.read - r.delivery.failed - r.delivery.unknown} still on the way`);
    if (r.status === 'FAILED') code = 1;
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    code = 1;
  } finally {
    await closeDb().catch(() => undefined);
  }
  process.exit(code);
}

if (typeof require !== 'undefined' && typeof module !== 'undefined' && require.main === module) void main();
