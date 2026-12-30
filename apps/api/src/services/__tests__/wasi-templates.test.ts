/**
 * Nurture v2: Meta checks before submitting a template, and the Wasi
 * POST /api/v1/templates body (whatsapp-nurture-v2.md). fetch is mocked: no
 * request leaves the test.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const cfg = vi.hoisted(() => ({ provider: 'wasi', key: 'test-key' }));
vi.mock('../../env', async (importOriginal) => {
  const real = (await importOriginal<typeof import('../../env')>()).env;
  return {
    env: new Proxy(real, {
      get(target, prop, recv) {
        if (prop === 'WHATSAPP_PROVIDER') return cfg.provider;
        if (prop === 'WASI_API_KEY') return cfg.key;
        if (prop === 'WASI_API_BASE_URL') return 'https://wasi.test/';
        return Reflect.get(target, prop, recv);
      },
    }),
  };
});

import type { SalesTemplateButton } from '@lexdraft/types';
import {
  KNOWN_VARIABLES, WasiNotConfiguredError, buildWasiBody, createTemplate, getTemplate, listTemplates, normaliseStatus,
  validateForMeta, type MetaTemplateDraft,
} from '../sales/wasi-templates.service';
import { V2_TEMPLATES } from '../sales/templates-v2';
import { TEMPLATE_VARIABLES } from '../../lib/sales/rules';

const base = (over: Partial<MetaTemplateDraft> = {}): MetaTemplateDraft => ({
  wasiName: 'difai_test', category: 'MARKETING', body: 'Hi {{name}}, welcome to DifAi.', footer: 'Reply STOP to opt out',
  buttons: [{ type: 'URL', text: 'Open DifAi', url: 'https://difai.in/app' }, { type: 'QUICK_REPLY', text: 'Stop promotions' }],
  samples: { name: 'Selvaraj' }, ...over,
});

type Call = { url: string; init: RequestInit };
let calls: Call[];
let reply: (call: Call) => { status: number; body: unknown };

beforeEach(() => {
  cfg.provider = 'wasi'; cfg.key = 'test-key';
  calls = [];
  reply = () => ({ status: 201, body: { data: { id: 'tpl_1', name: 'difai_test', status: 'PENDING', category: 'MARKETING' } } });
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit = {}) => {
    const call = { url: String(url), init };
    calls.push(call);
    const r = reply(call);
    return new Response(typeof r.body === 'string' ? r.body : JSON.stringify(r.body), { status: r.status, headers: { 'Content-Type': 'application/json' } });
  }));
});
afterEach(() => { vi.unstubAllGlobals(); });

describe('validateForMeta', () => {
  it('accepts a good template', () => {
    expect(validateForMeta(base())).toEqual([]);
  });

  it('every v2 template passes', () => {
    expect(V2_TEMPLATES.length).toBeGreaterThanOrEqual(28);
    const bad = V2_TEMPLATES.map((t) => ({ key: t.key, problems: validateForMeta(t) })).filter((x) => x.problems.length);
    expect(bad).toEqual([]);
  });

  it('knows the rules.ts variables plus court_language, plan_name and amount', () => {
    for (const v of TEMPLATE_VARIABLES) expect(KNOWN_VARIABLES.has(v.key)).toBe(true);
    for (const v of ['court_language', 'plan_name', 'amount']) expect(KNOWN_VARIABLES.has(v)).toBe(true);
  });

  it('wasi name: lower-case letters, digits and _ only, 1..512', () => {
    for (const n of ['Difai_test', 'difai-test', 'difai test', '', 'x'.repeat(513)]) {
      expect(validateForMeta(base({ wasiName: n })).join(' ')).toMatch(/Wasi name/);
    }
    expect(validateForMeta(base({ wasiName: 'a'.repeat(512) }))).toEqual([]);
  });

  it('body: not empty, at most 1024 characters', () => {
    expect(validateForMeta(base({ body: '   ' })).join(' ')).toMatch(/empty/);
    const long = `Hi {{name}}, ${'a'.repeat(1020)}.`;
    expect(validateForMeta(base({ body: long })).join(' ')).toMatch(/longer than 1024/);
    expect(validateForMeta(base({ body: `Hi {{name}}, ${'a'.repeat(1024 - 15)}.` }))).toEqual([]);
  });

  it('variables: known only, a sample for each, never first or last', () => {
    expect(validateForMeta(base({ body: 'Hi {{nickname}}, hello.', samples: { nickname: 'x' } })).join(' ')).toMatch(/Unknown variable \{\{nickname\}\}/);
    expect(validateForMeta(base({ body: 'Hi {{1}}, hello.', samples: { 1: 'x' } })).join(' ')).toMatch(/Unknown variable \{\{1\}\}/);
    expect(validateForMeta(base({ body: 'Hi {{name}} from {{firm}}.', samples: { name: 'A' } })).join(' ')).toMatch(/sample value for \{\{firm\}\}/);
    expect(validateForMeta(base({ body: 'Hi {{name}}.', samples: { name: '  ' } })).join(' ')).toMatch(/sample value for \{\{name\}\}/);
    expect(validateForMeta(base({ body: '  {{name}}, welcome.' })).join(' ')).toMatch(/first thing/);
    expect(validateForMeta(base({ body: 'Welcome, {{name}}\n\n' })).join(' ')).toMatch(/last thing/);
    expect(validateForMeta(base({ body: 'Pay {{amount}} for {{plan_name}} today.', samples: { amount: '2,004.82', plan_name: 'Chambers' } }))).toEqual([]);
  });

  it('footer at most 60', () => {
    expect(validateForMeta(base({ footer: 'x'.repeat(61) })).join(' ')).toMatch(/footer/);
    expect(validateForMeta(base({ footer: 'x'.repeat(60) }))).toEqual([]);
    expect(validateForMeta(base({ footer: null }))).toEqual([]);
  });

  it('buttons: text <= 25, at most 10, at most 2 links, https only, quick replies unique', () => {
    const qr = (text: string): SalesTemplateButton => ({ type: 'QUICK_REPLY', text });
    const link = (url: string, text = 'Open'): SalesTemplateButton => ({ type: 'URL', text, url });
    expect(validateForMeta(base({ buttons: [qr('x'.repeat(26))] })).join(' ')).toMatch(/longer than 25/);
    expect(validateForMeta(base({ buttons: [qr('x'.repeat(25))] }))).toEqual([]);
    expect(validateForMeta(base({ buttons: Array.from({ length: 11 }, (_v, i) => qr(`Option ${i}`)) })).join(' ')).toMatch(/At most 10 buttons/);
    expect(validateForMeta(base({ buttons: Array.from({ length: 10 }, (_v, i) => qr(`Option ${i}`)) }))).toEqual([]);
    expect(validateForMeta(base({ buttons: [link('https://difai.in/a'), link('https://difai.in/b'), link('https://difai.in/c')] })).join(' ')).toMatch(/At most 2 link/);
    expect(validateForMeta(base({ buttons: [link('http://difai.in/a')] })).join(' ')).toMatch(/https/);
    expect(validateForMeta(base({ buttons: [link('not a url')] })).join(' ')).toMatch(/https/);
    expect(validateForMeta(base({ buttons: [link('https://wa.me/910000000000')] })).join(' ')).toMatch(/WhatsApp links/);
    expect(validateForMeta(base({ buttons: [qr('Yes'), qr('yes ')] })).join(' ')).toMatch(/Two quick replies/);
    expect(validateForMeta(base({ buttons: [qr('')] })).join(' ')).toMatch(/no text/);
    expect(validateForMeta(base({ buttons: [{ type: 'PHONE_NUMBER', text: 'Call us', phone: 'abc' }] })).join(' ')).toMatch(/phone number/);
  });

  it('a media header needs its file key', () => {
    expect(validateForMeta(base({ headerType: 'VIDEO', headerMediaKey: null })).join(' ')).toMatch(/video header/);
    expect(validateForMeta(base({ headerType: 'VIDEO', headerMediaKey: 'v1' }))).toEqual([]);
  });

  it('category must be Marketing or Utility', () => {
    expect(validateForMeta(base({ category: 'AUTHENTICATION' as never })).join(' ')).toMatch(/Marketing or Utility/);
  });
});

describe('buildWasiBody', () => {
  it('maps to the Wasi shape: Marketing/Utility, en, examples for the body variables only, buttons, footer, no header', () => {
    const b = buildWasiBody(base({
      body: 'Hi {{name}}, your {{plan_name}} plan is ready.', samples: { name: 'Selvaraj', plan_name: 'Chambers', firm: 'unused' },
      buttons: [{ type: 'URL', text: 'Open', url: 'https://difai.in/app' }, { type: 'PHONE_NUMBER', text: 'Call us', phone: '+910000000000' }, { type: 'QUICK_REPLY', text: 'Stop promotions' }],
    }));
    expect(b).toEqual({
      name: 'difai_test', category: 'Marketing', language: 'en', body: 'Hi {{name}}, your {{plan_name}} plan is ready.',
      bodyParamExamples: { name: 'Selvaraj', plan_name: 'Chambers' }, footer: 'Reply STOP to opt out',
      buttons: [{ type: 'URL', text: 'Open', url: 'https://difai.in/app' }, { type: 'PHONE_NUMBER', text: 'Call us', phone_number: '+910000000000' }, { type: 'QUICK_REPLY', text: 'Stop promotions' }],
    });
    expect('header' in b).toBe(false);
    expect('headerMediaUrl' in b).toBe(false);
  });

  it('Utility, no footer and no buttons are left out', () => {
    const b = buildWasiBody(base({ category: 'UTILITY', footer: null, buttons: [] }));
    expect(b.category).toBe('Utility');
    expect('footer' in b).toBe(false);
    expect('buttons' in b).toBe(false);
  });

  it('a header only when the type is not NONE, with its file URL', () => {
    expect(buildWasiBody(base({ headerType: 'NONE', headerMediaKey: 'v1' }), 'https://x.test/v.mp4').header).toBeUndefined();
    const b = buildWasiBody(base({ headerType: 'VIDEO', headerMediaKey: 'v1' }), 'https://cdn.test/v1.mp4');
    expect(b.header).toEqual({ type: 'VIDEO' });
    expect(b.headerMediaUrl).toBe('https://cdn.test/v1.mp4');
    expect(() => buildWasiBody(base({ headerType: 'VIDEO', headerMediaKey: 'v1' }))).toThrow(/no file/);
  });

  it('the v2 catalogue maps without surprises (first template)', () => {
    const t = V2_TEMPLATES.find((x) => x.key === 'payment_pending')!;
    const b = buildWasiBody(t);
    expect(b.name).toBe('difai_payment_pending');
    expect(b.category).toBe('Utility');
    expect(Object.keys(b.bodyParamExamples).sort()).toEqual(['amount', 'name', 'plan_name']);
  });
});

describe('Wasi calls (fetch mocked)', () => {
  it('createTemplate POSTs the body with the key and returns id, status, category, warnings', async () => {
    reply = () => ({ status: 201, body: { data: { id: 'tpl_9', name: 'difai_test', status: 'pending', category: 'UTILITY' }, warnings: ['Meta changed the category to UTILITY'] } });
    const out = await createTemplate(base());
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe('https://wasi.test/api/v1/templates');
    expect(calls[0]!.init.method).toBe('POST');
    expect((calls[0]!.init.headers as Record<string, string>).Authorization).toBe('Bearer test-key');
    expect(JSON.parse(String(calls[0]!.init.body))).toEqual(buildWasiBody(base()));
    expect(out).toMatchObject({ id: 'tpl_9', status: 'pending', category: 'UTILITY', warnings: ['Meta changed the category to UTILITY'] });
  });

  it('reads { template }, the object at top level, and warnings as objects', async () => {
    reply = () => ({ status: 201, body: { template: { _id: 77, name: 'difai_test', status: 'APPROVED', category: 'Marketing', warnings: [{ message: 'w1' }] } } });
    expect(await createTemplate(base())).toMatchObject({ id: '77', status: 'approved', category: 'MARKETING', warnings: ['w1'] });
    reply = () => ({ status: 201, body: { id: 'top', name: 'difai_test', status: 'IN_REVIEW' } });
    expect(await createTemplate(base())).toMatchObject({ id: 'top', status: 'pending', category: null, warnings: [] });
  });

  it('a Wasi error is thrown with its code and message', async () => {
    reply = () => ({ status: 422, body: { error: { code: 'invalid_template', message: 'Variables cannot be at the start' } } });
    await expect(createTemplate(base())).rejects.toThrow(/Wasi 422 invalid_template: Variables cannot be at the start/);
  });

  it('the details Wasi gives (the real reason) are part of the error', async () => {
    reply = () => ({ status: 400, body: { error: { code: 'invalid_template_body', message: 'Invalid template body.', details: ['Body has too few words for its 3 parameters (21 words, needs at least 23)'] } } });
    await expect(createTemplate(base())).rejects.toThrow(/Wasi 400 invalid_template_body: Invalid template body\. Body has too few words for its 3 parameters \(21 words, needs at least 23\)/);
    reply = () => ({ status: 400, body: { error: { code: 'invalid_template_body', message: 'Invalid template body.', details: [{ message: 'Too few words' }, 7] } } });
    await expect(createTemplate(base())).rejects.toThrow(/Invalid template body\. Too few words$/);
  });

  it('a header without its file in sales_media is refused before anything is sent', async () => {
    await expect(createTemplate(base({ headerType: 'VIDEO', headerMediaKey: 'v1' }))).rejects.toThrow(/No file for the video header "v1"/);
    expect(calls).toHaveLength(0);
  });

  it('console provider (or no key): a clear "Wasi is not configured"', async () => {
    cfg.provider = 'console';
    await expect(createTemplate(base())).rejects.toBeInstanceOf(WasiNotConfiguredError);
    await expect(listTemplates()).rejects.toThrow(/Wasi is not configured/);
    cfg.provider = 'wasi'; cfg.key = '';
    await expect(getTemplate('x')).rejects.toThrow(/Wasi is not configured/);
    expect(calls).toHaveLength(0);
  });

  it('listTemplates: data | templates | bare array, with id, header, category, status and reason', async () => {
    const rows = [
      { id: 'a', name: 'difai_a', status: 'REJECTED', category: 'MARKETING', header: { type: 'VIDEO' }, rejected_reason: 'INVALID_FORMAT' },
      { id: 'b', name: 'difai_b', status: 'approved', category: 'utility' },
      { status: 'approved' },
    ];
    for (const body of [{ data: rows }, { templates: rows }, rows]) {
      reply = () => ({ status: 200, body });
      const list = await listTemplates();
      expect(list).toEqual([
        { id: 'a', name: 'difai_a', status: 'rejected', category: 'MARKETING', language: null, header: { type: 'VIDEO' }, reason: 'INVALID_FORMAT' },
        { id: 'b', name: 'difai_b', status: 'approved', category: 'UTILITY', language: null, header: null, reason: null },
      ]);
    }
    expect(calls.every((c) => c.url === 'https://wasi.test/api/v1/templates' && (c.init.method ?? 'GET') === 'GET')).toBe(true);
  });

  it('getTemplate by id; null on 404', async () => {
    reply = (c) => (c.url.endsWith('/tpl%2F1') ? { status: 200, body: { data: { id: 'tpl/1', name: 'difai_x', status: 'PAUSED' } } } : { status: 404, body: { error: 'not_found' } });
    expect(await getTemplate('tpl/1')).toMatchObject({ id: 'tpl/1', status: 'paused' });
    expect(await getTemplate('nope')).toBeNull();
  });

  it('normaliseStatus', () => {
    expect(['PENDING', 'approved', 'REJECTED', 'paused', 'DISABLED', 'in_appeal', '', null].map(normaliseStatus))
      .toEqual(['pending', 'approved', 'rejected', 'paused', 'disabled', 'pending', 'pending', 'pending']);
  });
});
