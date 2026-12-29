// Admin UX review 2026-12-29: a lead made from a demo booking showed "Came
// from: Not recorded" because the lead queries read only users.came_from.
// They now read coalesce(users.came_from, demo_requests.came_from), the same
// rule as the analytics pages, through storedCameFrom.
import { describe, expect, it } from 'vitest';
import { leadCameFrom, leadCameFromJoins, toCard, type LeadRow, type Sql } from '../sales/leads.repo';

// A stand-in for the postgres tag: returns the SQL text.
const fakeSql = ((strings: TemplateStringsArray) => strings.join('?')) as unknown as Sql;

const row = (over: Partial<LeadRow>): LeadRow => ({
  id: 'l1', code: 'L-0001', name: 'Adv. Ramesh Kumar', phone: null, email: null, city: 'Chennai',
  stage: 'NEW', temperature: 'WARM', source: 'DEMO', account_type: null, value: null, deal_value: null,
  assigned_to_id: null, next_follow_up_at: null, last_contact_at: null, lost_reason: null, won_at: null,
  message_opt_in: false, user_id: null, firm_id: null, demo_request_id: 'd1', last_inbound_at: null, note: null,
  created_at: new Date('2026-12-24T10:00:00Z'), updated_at: new Date('2026-12-24T10:00:00Z'),
  ...over,
} as LeadRow);

describe('lead came_from', () => {
  it('the query falls back to the demo booking when the lead has no account', () => {
    expect(String(leadCameFrom(fakeSql))).toBe("coalesce(nullif(u.came_from, 'null'::jsonb), d.came_from) as came_from");
    const joins = String(leadCameFromJoins(fakeSql));
    expect(joins).toContain('left join users u on u.id = l.user_id');
    expect(joins).toContain('left join demo_requests d on d.id = l.demo_request_id');
  });

  it('a demo lead shows the demo booking\'s channel, not "Not recorded"', () => {
    const card = toCard(row({ came_from: { utm_source: 'meta', utm_medium: 'paid_social', utm_campaign: 'awareness_dec', landing: '/' } }));
    expect(card.channel).toBe('paid_social');
  });

  it('reads an old double-encoded value (JSON string inside the jsonb)', () => {
    const card = toCard(row({ came_from: JSON.stringify({ ref: 'www.google.com', landing: '/' }) }));
    expect(card.channel).toBe('organic_search');
  });

  it('nothing recorded and not a WhatsApp or referral lead: no channel', () => {
    expect(toCard(row({ came_from: null })).channel).toBeNull();
  });
});
