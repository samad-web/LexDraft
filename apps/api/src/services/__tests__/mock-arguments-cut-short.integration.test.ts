/**
 * Mock arguments: the turn stream now stops the AI when the advocate leaves
 * (watchClient). The part of the reply already generated is kept as the AI
 * turn, marked as cut short, so the session reads sensibly on return.
 */
import { vi } from 'vitest';

const ai = vi.hoisted(() => ({ closed: false }));

vi.mock('../../env', async (orig) => {
  const real = await orig<{ env: object }>();
  return { ...real, env: { ...real.env, llmProvider: 'anthropic', ANTHROPIC_API_KEY: 'test-dummy-key' } };
});
vi.mock('../ai-usage.service', async (orig) => {
  const real = await orig<{ aiUsageService: object }>();
  return { ...real, aiUsageService: { ...real.aiUsageService, recordAsync: () => undefined } };
});
vi.mock('../../lib/grok-client', async (orig) => ({
  ...(await orig<object>()),
  grokComplete: async () => { throw new Error('no AI calls in tests'); },
  grokStream: async function* () { throw new Error('no AI calls in tests'); },
}));
vi.mock('../../lib/anthropic-client', async (orig) => ({
  ...(await orig<object>()),
  // Never the network (the rolling-summary regen would call this).
  claudeComplete: async () => { throw new Error('no AI calls in tests'); },
  claudeStream: async function* () {
    try {
      yield 'My lord, ';
      yield 'the prosecution ';
      yield 'submits that ';
      yield 'the accused was present.';
    } finally { ai.closed = true; }
  },
}));

import { beforeEach, describe, expect, it } from 'vitest';
import { getIntegrationSql } from '../../__tests__/integration-db';
import { seedFirm, seedUser } from '../../__tests__/integration-fixtures';
import { mockArgumentsService } from '../mock-arguments.service';

let ctx: { firmId: string; userId: string };
let sessionId: string;

beforeEach(async () => {
  const sql = getIntegrationSql();
  const firm = await seedFirm('Mock Args Firm', 'Solo');
  const user = await seedUser(firm.id);
  ctx = { firmId: firm.id, userId: user.id };
  const [up] = await sql<Array<{ id: string }>>`
    insert into mock_argument_uploads (firm_id, uploader_user_id, storage_key, file_name, file_mime, file_size, body, extraction_status)
    values (${firm.id}::uuid, ${user.id}::uuid, 'test/key', 'matter.txt', 'text/plain', 10, 'facts', 'ok')
    returning id`;
  const [s] = await sql<Array<{ id: string }>>`
    insert into mock_argument_sessions (firm_id, user_id, upload_id, matter_summary_jsonb, role, status)
    values (${firm.id}::uuid, ${user.id}::uuid, ${up!.id}::uuid, ${sql.json({ title: 'State v. ABC', parties: {}, facts: [], issues: [], applicableStatutes: [], priorJudgments: [] })}, 'defense', 'active')
    returning id`;
  sessionId = s!.id;
  ai.closed = false;
});

async function turns(): Promise<Array<{ speaker: string; transcript: string }>> {
  return getIntegrationSql()<Array<{ speaker: string; transcript: string }>>`
    select speaker::text as speaker, transcript from mock_argument_turns where session_id = ${sessionId}::uuid order by turn_number`;
}

describe('mock-argument turn: the reader stops early (the advocate left)', () => {
  it('control: a reply read to the end is saved whole', async () => {
    const t = await mockArgumentsService.beginTurn(sessionId, 'The accused was elsewhere.', ctx);
    let text = '';
    for await (const c of t.stream) text += c;
    expect((await t.finalAiTurn).transcript).toBe(text);
    const rows = await turns();
    expect(rows.map((r) => r.speaker)).toEqual(['user', 'ai']);
    expect(rows[1]!.transcript).toBe('My lord, the prosecution submits that the accused was present.');
  });

  it('stopping after two chunks closes the AI stream and keeps the part generated, marked cut short', async () => {
    const t = await mockArgumentsService.beginTurn(sessionId, 'The accused was elsewhere.', ctx);
    let n = 0;
    for await (const _c of t.stream) { if (++n === 2) break; }
    expect(ai.closed).toBe(true);
    const rows = await turns();
    expect(rows.map((r) => r.speaker)).toEqual(['user', 'ai']);
    expect(rows[1]!.transcript).toBe('My lord, the prosecution\n\n[reply cut short: the connection closed]');
    expect((await t.finalAiTurn).transcript).toContain('[reply cut short');
  });

  it('stopping before any text came back saves no AI turn', async () => {
    const t = await mockArgumentsService.beginTurn(sessionId, 'The accused was elsewhere.', ctx);
    await t.stream.return();
    expect((await turns()).map((r) => r.speaker)).toEqual(['user']);
  });
});
