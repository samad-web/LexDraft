/** Names, court language, consent rules, lead source and flow checks for WhatsApp nurture v2. */
import { describe, expect, it } from 'vitest';
import type { FlowGraph } from '@lexdraft/types';
import { cleanFirstName } from '../sales/names';
import { courtLanguage, UNKNOWN_COURT_LANGUAGE } from '../sales/court-language';
import { SkipError, consentBlock, hasMarketingConsent, templateCategory } from '../sales/consent';
import { parseCameFrom, sourceSnapshot, topicOf } from '../sales/lead-source';
import { CONDITION_FIELDS, TRIGGERS, evaluateConditions, firstName } from '../sales/rules';
import { conditionSchema, flowProblems, flowSettingsSchema, graphSchema, ruleSchema } from '../sales/schema';

describe('greeting name', () => {
  it.each([
    ['Ravi Kumar', 'Ravi'], ['ADV. RAVI KUMAR', 'Ravi'], ['Adv Priya', 'Priya'], ['advocate meena s', 'Meena'], ['(Adv) Karthik', 'Karthik'],
    ['Adviti Rao', 'Adviti'], ['R. Kumar', 'Kumar'], ['ravi123', 'Ravi'], ['+910000005555', 'there'], ['', 'there'], ['🙂', 'there'],
    ['Dr. Anand', 'Anand'], ["o'brien", "O'brien"], ['सुरेश कुमार', 'सुरेश'],
  ])('%s -> %s', (name, out) => {
    expect(cleanFirstName(name)).toBe(out);
    expect(firstName(name)).toBe(out);
  });
});

describe('court language', () => {
  it.each([
    ['Chennai', 'Tamil'], ['Madurai, Tamil Nadu', 'Tamil'], ['Kochi', 'Malayalam'], ['Bengaluru', 'Kannada'], ['Hyderabad', 'Telugu'],
    ['Vijayawada', 'Telugu'], ['Navi Mumbai', 'Marathi'], ['Pune', 'Marathi'], ['Ahmedabad', 'Gujarati'], ['Ludhiana', 'Punjabi'],
    ['Kolkata', 'Bengali'], ['Cuttack', 'Odia'], ['New Delhi', 'Hindi'], ['Lucknow', 'Hindi'], ['Patna', 'Hindi'],
    ['Port Blair', UNKNOWN_COURT_LANGUAGE], [null, UNKNOWN_COURT_LANGUAGE], ['', UNKNOWN_COURT_LANGUAGE],
  ])('%s -> %s', (city, lang) => {
    expect(courtLanguage(city)).toBe(lang);
  });
});

describe('consent rules', () => {
  const at = new Date();
  it('marketing needs consent and no "stop promotions"; utility does not', () => {
    expect(consentBlock({ message_opt_in: true, whatsapp_consent_at: null }, 'MARKETING')).toBe('no_whatsapp_consent');
    expect(consentBlock({ message_opt_in: true, whatsapp_consent_at: at, marketing_opt_out_at: at }, 'MARKETING')).toBe('marketing_opt_out');
    expect(consentBlock({ message_opt_in: true, whatsapp_consent_at: at }, 'MARKETING')).toBeNull();
    expect(consentBlock({ message_opt_in: true, whatsapp_consent_at: null, marketing_opt_out_at: at }, 'UTILITY')).toBeNull();
    expect(consentBlock({ message_opt_in: true }, null)).toBeNull();
    expect(hasMarketingConsent({ whatsapp_consent_at: at })).toBe(true);
    expect(hasMarketingConsent({ whatsapp_consent_at: at, marketing_opt_out_at: at })).toBe(false);
  });
  it('templates without a category follow migration 0146', () => {
    expect(templateCategory({ key: 'demo_reminder', category: null })).toBe('UTILITY');
    expect(templateCategory({ key: 'whatsapp_welcome' })).toBe('UTILITY');
    expect(templateCategory({ key: 'signup_day0', category: null })).toBe('MARKETING');
    expect(templateCategory({ key: 'signup_day0', category: 'UTILITY' })).toBe('UTILITY');
  });
  it('SkipError carries a reason', () => {
    const e = new SkipError('marketing_cap');
    expect([e.reason, e instanceof Error, e.message]).toEqual(['marketing_cap', true, 'Marketing limit for this customer reached']);
  });
});

describe('lead source', () => {
  it('reads came_from even when it is stored double-encoded', () => {
    const cf = { landing: '/guides/section-138-notice', utm_source: 'google', utm_medium: 'cpc' };
    expect(parseCameFrom(JSON.stringify(cf))).toMatchObject({ landing: '/guides/section-138-notice' });
    expect(parseCameFrom(JSON.stringify(JSON.stringify(cf)))).toMatchObject({ utm_source: 'google' });
    expect(parseCameFrom(cf)).toMatchObject({ utm_medium: 'cpc' });
    expect(parseCameFrom('{oops')).toBeNull();
    expect(parseCameFrom(null)).toBeNull();
  });
  it('topic s138 from the first page; channel from the classifier', () => {
    expect(topicOf({ landing: '/cheque-bounce-notice' })).toBe('s138');
    expect(topicOf({ landing: '/pricing' })).toBeNull();
    expect(sourceSnapshot(JSON.stringify({ ref: 'www.google.com', landing: '/section-138' }))).toEqual({ channel: 'organic_search', topic: 's138' });
    expect(sourceSnapshot(null)).toEqual({ channel: null, topic: null });
  });
});

describe('v2 rules and schema', () => {
  it('knows the new triggers and condition fields', () => {
    for (const t of ['SIGNED_UP', 'CHECKOUT_STARTED', 'DEMO_MISSED'] as const) expect(TRIGGERS[t].kind).toBe('event');
    for (const f of ['channel', 'topic', 'whatsappConsent', 'hasDemo', 'drafts', 'draftsSincePaid', 'casesWithCnr']) expect(CONDITION_FIELDS[f]).toBeDefined();
    expect(conditionSchema.safeParse({ field: 'channel', op: 'eq', value: 'paid_social' }).success).toBe(true);
    expect(conditionSchema.safeParse({ field: 'drafts', op: 'gte', value: 1 }).success).toBe(true);
    expect(conditionSchema.safeParse({ field: 'hasDemo', op: 'eq', value: 'maybe' }).success).toBe(false);
    expect(evaluateConditions([{ field: 'topic', op: 'neq', value: 's138' }], { topic: null })).toBe(true);
  });

  it('keeps the v2 step and flow settings when a flow is saved', () => {
    const g = graphSchema.parse({ nodes: [{ id: 'm', type: 'message', position: { x: 0, y: 0 }, data: { templateKey: 'x', window: 'evening', onSendFail: 'skip' } }], edges: [] });
    expect(g.nodes[0]!.data).toMatchObject({ window: 'evening', onSendFail: 'skip' });
    expect(graphSchema.safeParse({ nodes: [{ id: 'm', type: 'message', position: { x: 0, y: 0 }, data: { text: 'x', window: 'night' } }], edges: [] }).success).toBe(false);
    expect(flowSettingsSchema.parse({ exclusiveGroup: 'nurture', priority: 6, pauseOnReplyHours: 72, stopOnTriggers: ['APPOINTMENT_BOOKED'] }))
      .toEqual({ stopStages: ['WON', 'LOST', 'DISQUALIFIED'], exclusiveGroup: 'nurture', priority: 6, pauseOnReplyHours: 72, stopOnTriggers: ['APPOINTMENT_BOOKED'] });
    expect(ruleSchema.safeParse({ name: 'Consent', trigger: 'MESSAGE_RECEIVED', actions: [{ type: 'SET_WHATSAPP_CONSENT', granted: true, source: 'whatsapp_reply' }] }).success).toBe(true);
  });

  it('flags a message step whose template Meta has not approved', () => {
    const graph = { nodes: [
      { id: 'start', type: 'start', position: { x: 0, y: 0 }, data: { trigger: 'MANUAL', conditions: [] } },
      { id: 'a', type: 'message', position: { x: 0, y: 1 }, data: { templateKey: 'ok_tpl', buttons: [] } },
      { id: 'b', type: 'message', position: { x: 0, y: 2 }, data: { templateKey: 'pending_tpl', buttons: [] } },
      { id: 'c', type: 'message', position: { x: 0, y: 3 }, data: { templateKey: 'old_tpl', buttons: [] } },
    ], edges: [
      { id: '1', source: 'start', target: 'a', sourceHandle: 'next' }, { id: '2', source: 'a', target: 'b', sourceHandle: 'next' },
      { id: '3', source: 'b', target: 'c', sourceHandle: 'next' },
    ] } as FlowGraph;
    const keys = new Set(['ok_tpl', 'pending_tpl', 'old_tpl']);
    expect(flowProblems(graph, keys)).toEqual([]);
    expect(flowProblems(graph, keys, new Map([['ok_tpl', 'approved'], ['pending_tpl', 'pending'], ['old_tpl', null]])))
      .toEqual(['A Message step uses the template "pending_tpl", which Meta has not approved (pending).']);
  });
});
