/**
 * Creating WhatsApp templates on Wasi and reading Meta's review back
 * (build-docs/features/whatsapp-nurture-v2.md).
 *
 *   validateForMeta  - pure: what Meta and Wasi would refuse, before we send.
 *   buildWasiBody    - pure: our template row -> the POST /api/v1/templates body.
 *   createTemplate   - POST /api/v1/templates -> { id, status, category, warnings }.
 *   getTemplate / listTemplates - the review state as Wasi reports it.
 *
 * The small fetch is duplicated from whatsapp.service.ts on purpose (that file
 * is the message sender; this one only manages templates). Nothing here sends
 * a message to anyone.
 */
import type { SalesTemplateButton, SalesTemplateCategory, WasiApprovalStatus } from '@lexdraft/types';
import { db } from '../../db/client';
import { env } from '../../env';
import { TEMPLATE_VARIABLES } from '../../lib/sales/rules';

// ---- what a template is, for Meta --------------------------------------------

export type HeaderType = 'NONE' | 'VIDEO' | 'DOCUMENT' | 'IMAGE';

export interface MetaTemplateDraft {
  /** The Wasi / Meta template name (lower-case, digits, _). */
  wasiName: string;
  category: SalesTemplateCategory;
  body: string;
  footer: string | null;
  buttons: SalesTemplateButton[];
  samples: Record<string, string>;
  headerType?: HeaderType;
  headerMediaKey?: string | null;
  /** Meta language code ('en', 'ta'...); default 'en' (crm_message_templates.language, 0172). */
  language?: string | null;
}

/**
 * {{variables}} a template may use: rules.ts TEMPLATE_VARIABLES plus the three
 * nurture v2 ones (court_language, plan_name, amount). The engine branch adds
 * those to TEMPLATE_VARIABLES; until it is merged they are listed here too, so
 * the v2 templates validate on either branch.
 */
export const V2_EXTRA_VARIABLES = ['court_language', 'plan_name', 'amount'] as const;
export const KNOWN_VARIABLES: ReadonlySet<string> = new Set([...TEMPLATE_VARIABLES.map((v) => v.key), ...V2_EXTRA_VARIABLES]);

export const META_LIMITS = {
  name: /^[a-z0-9_]{1,512}$/,
  body: 1024,
  footer: 60,
  buttonText: 25,
  buttons: 10,
  urlButtons: 2,
  language: /^[a-z]{2}(_[A-Z]{2})?$/,
} as const;

const VAR_RE = /\{\{\s*([^{}]*?)\s*\}\}/g;

/** The {{variables}} of a body, in order of first use. */
export function bodyVariables(body: string): string[] {
  return [...new Set([...body.matchAll(VAR_RE)].map((m) => m[1]!))];
}

/** Problems with the buttons alone (also checked when a template is saved). */
export function buttonProblems(buttons: SalesTemplateButton[]): string[] {
  const problems: string[] = [];
  if (buttons.length > META_LIMITS.buttons) problems.push(`At most ${META_LIMITS.buttons} buttons (this has ${buttons.length}).`);
  const urls = buttons.filter((b) => b.type === 'URL');
  if (urls.length > META_LIMITS.urlButtons) problems.push(`At most ${META_LIMITS.urlButtons} link buttons (this has ${urls.length}).`);
  const seen = new Set<string>();
  for (const b of buttons) {
    const text = (b.text ?? '').trim();
    if (!text) problems.push('A button has no text.');
    else if (text.length > META_LIMITS.buttonText) problems.push(`Button "${text}" is longer than ${META_LIMITS.buttonText} characters.`);
    if (b.type === 'URL') {
      let ok = false;
      try { ok = new URL(b.url).protocol === 'https:'; } catch { ok = false; }
      if (!ok) problems.push(`Button "${text}" needs an https:// link.`);
      else if (/^https:\/\/(wa\.me|api\.whatsapp\.com)\//i.test(b.url)) problems.push(`Button "${text}": WhatsApp links are not allowed in buttons.`);
    } else if (b.type === 'PHONE_NUMBER') {
      if (!/^\+?\d{8,15}$/.test((b.phone ?? '').replace(/[\s-]/g, ''))) problems.push(`Button "${text}" needs a phone number.`);
    } else if (b.type === 'QUICK_REPLY') {
      const k = text.toLowerCase();
      if (seen.has(k)) problems.push(`Two quick replies say "${text}".`);
      seen.add(k);
    } else {
      problems.push('A button has an unknown type.');
    }
  }
  return problems;
}

/**
 * Everything Meta (through Wasi) would refuse, as plain sentences. Empty =
 * ready to submit. Pure: no database, no network.
 */
export function validateForMeta(t: MetaTemplateDraft): string[] {
  const problems: string[] = [];
  if (!META_LIMITS.name.test(t.wasiName ?? '')) problems.push('The Wasi name uses lower-case letters, numbers and _ only.');
  if (t.language != null && !META_LIMITS.language.test(t.language)) problems.push(`Unknown language code "${t.language}" (use one like en or ta).`);
  if (t.category !== 'MARKETING' && t.category !== 'UTILITY') problems.push('Choose Marketing or Utility.');
  const body = t.body ?? '';
  if (!body.trim()) problems.push('The message is empty.');
  if (body.length > META_LIMITS.body) problems.push(`The message is longer than ${META_LIMITS.body} characters (${body.length}).`);

  const vars = bodyVariables(body);
  for (const v of vars) {
    if (!/^\w+$/.test(v) || !KNOWN_VARIABLES.has(v)) problems.push(`Unknown variable {{${v}}}.`);
    else if (!String(t.samples?.[v] ?? '').trim()) problems.push(`Give a sample value for {{${v}}}.`);
  }
  const trimmed = body.trim();
  if (/^\{\{[^{}]*\}\}/.test(trimmed)) problems.push('A variable cannot be the first thing in the message.');
  if (/\{\{[^{}]*\}\}$/.test(trimmed)) problems.push('A variable cannot be the last thing in the message.');

  if (t.footer != null && t.footer.length > META_LIMITS.footer) problems.push(`The footer is longer than ${META_LIMITS.footer} characters.`);
  problems.push(...buttonProblems(t.buttons ?? []));

  const header = t.headerType ?? 'NONE';
  if (header !== 'NONE' && !t.headerMediaKey?.trim()) problems.push(`A ${header.toLowerCase()} header needs its file (header media key).`);
  return [...new Set(problems)];
}

// ---- the Wasi request body -------------------------------------------------------

type WasiButton =
  | { type: 'QUICK_REPLY'; text: string }
  | { type: 'URL'; text: string; url: string }
  | { type: 'PHONE_NUMBER'; text: string; phone_number: string };

export interface WasiCreateBody {
  name: string;
  category: 'Marketing' | 'Utility';
  /** Meta language code: 'en', or 'ta' for the Tamil copies. */
  language: string;
  body: string;
  bodyParamExamples: Record<string, string>;
  header?: { type: Exclude<HeaderType, 'NONE'> };
  headerMediaUrl?: string;
  footer?: string;
  buttons?: WasiButton[];
}

export const toWasiCategory = (c: SalesTemplateCategory): 'Marketing' | 'Utility' => (c === 'UTILITY' ? 'Utility' : 'Marketing');

/**
 * Our template -> Wasi's POST /api/v1/templates body. Pure. `headerMediaUrl`
 * is required when the template has a header (see createTemplate).
 */
export function buildWasiBody(t: MetaTemplateDraft, headerMediaUrl?: string | null): WasiCreateBody {
  const vars = bodyVariables(t.body).filter((v) => /^\w+$/.test(v));
  const out: WasiCreateBody = {
    name: t.wasiName,
    category: toWasiCategory(t.category),
    language: t.language?.trim() || 'en',
    body: t.body,
    // One example per variable in the body, nothing extra (Meta matches them up).
    bodyParamExamples: Object.fromEntries(vars.map((v) => [v, String(t.samples?.[v] ?? '')])),
  };
  const header = t.headerType ?? 'NONE';
  if (header !== 'NONE') {
    if (!headerMediaUrl) throw new Error(`The ${header.toLowerCase()} header has no file`);
    out.header = { type: header };
    out.headerMediaUrl = headerMediaUrl;
  }
  if (t.footer?.trim()) out.footer = t.footer.trim();
  if (t.buttons?.length) {
    out.buttons = t.buttons.map((b): WasiButton => {
      if (b.type === 'URL') return { type: 'URL', text: b.text, url: b.url };
      if (b.type === 'PHONE_NUMBER') return { type: 'PHONE_NUMBER', text: b.text, phone_number: b.phone };
      return { type: 'QUICK_REPLY', text: b.text };
    });
  }
  return out;
}

/** The header file's public URL: platform_settings 'sales_media' { [key]: url | { url } }. */
export async function headerMediaUrl(key: string): Promise<string | null> {
  const sql = db();
  if (!sql) return null;
  const [r] = await sql<{ value: unknown }[]>`select value from platform_settings where key = 'sales_media'`;
  let v: unknown = r?.value;
  if (typeof v === 'string') { try { v = JSON.parse(v); } catch { v = null; } }
  const entry = v && typeof v === 'object' ? (v as Record<string, unknown>)[key] : undefined;
  const url = typeof entry === 'string' ? entry : entry && typeof entry === 'object' ? (entry as { url?: unknown }).url : undefined;
  return typeof url === 'string' && /^https:\/\//.test(url) ? url : null;
}

// ---- Wasi HTTP -----------------------------------------------------------------

export class WasiNotConfiguredError extends Error {
  constructor() { super('Wasi is not configured (WHATSAPP_PROVIDER=wasi and WASI_API_KEY are needed to submit templates)'); }
}
export class WasiApiError extends Error {
  constructor(public status: number, public code: string | null, message: string) { super(message); }
}

export const wasiConfigured = () => env.WHATSAPP_PROVIDER === 'wasi' && !!env.WASI_API_KEY;

async function wasiFetch(path: string, init: { method?: 'GET' | 'POST'; body?: unknown } = {}): Promise<unknown> {
  if (!wasiConfigured()) throw new WasiNotConfiguredError();
  const res = await fetch(`${env.WASI_API_BASE_URL.replace(/\/$/, '')}${path}`, {
    method: init.method ?? 'GET',
    headers: {
      Authorization: `Bearer ${env.WASI_API_KEY}`,
      ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    signal: AbortSignal.timeout(20_000),
  });
  const text = await res.text().catch(() => '');
  let json: unknown = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = null; }
  if (!res.ok) {
    const e = (json && typeof json === 'object' ? (json as Record<string, unknown>) : {}) as Record<string, unknown>;
    const err = (e.error && typeof e.error === 'object' ? e.error : e) as Record<string, unknown>;
    const code = typeof err.code === 'string' ? err.code : typeof e.error === 'string' ? e.error : null;
    const msg = typeof err.message === 'string' ? err.message : text.slice(0, 300);
    // Wasi puts the real reason in details (e.g. Meta's words-per-variable rule); "Invalid template body." alone says nothing.
    const detailText = (d: unknown): string => (typeof d === 'string' ? d
      : d && typeof d === 'object' && typeof (d as { message?: unknown }).message === 'string' ? (d as { message: string }).message : '');
    const details = Array.isArray(err.details) ? err.details.map(detailText).filter((d) => !!d.trim()) : [];
    const full = [msg, ...details].filter(Boolean).join(' ');
    throw new WasiApiError(res.status, code, `Wasi ${res.status}${code ? ` ${code}` : ''}: ${full.slice(0, 600) || 'no detail'}`);
  }
  return json;
}

/** Wasi answers { data: {...} }, { template: {...} } or the object itself. */
function unwrap(j: unknown): Record<string, unknown> {
  if (!j || typeof j !== 'object') return {};
  const o = j as Record<string, unknown>;
  for (const k of ['data', 'template']) {
    const v = o[k];
    if (v && typeof v === 'object' && !Array.isArray(v)) return v as Record<string, unknown>;
  }
  return o;
}

const STATUSES: readonly WasiApprovalStatus[] = ['pending', 'approved', 'rejected', 'paused', 'disabled'];
/** Wasi / Meta status words -> our five (anything unknown counts as still in review). */
export function normaliseStatus(s: unknown): WasiApprovalStatus {
  const v = String(s ?? '').trim().toLowerCase();
  if ((STATUSES as readonly string[]).includes(v)) return v as WasiApprovalStatus;
  if (v.includes('approv') || v === 'active') return 'approved';
  if (v.includes('reject')) return 'rejected';
  if (v.includes('pause')) return 'paused';
  if (v.includes('disab') || v.includes('delet')) return 'disabled';
  return 'pending';
}
const normaliseCategory = (c: unknown) => (typeof c === 'string' && c.trim() ? c.trim().toUpperCase() : null);

function warningsOf(...sources: unknown[]): string[] {
  const out: string[] = [];
  for (const s of sources) {
    const w = s && typeof s === 'object' ? (s as Record<string, unknown>).warnings : undefined;
    if (!Array.isArray(w)) continue;
    for (const x of w) {
      if (typeof x === 'string') out.push(x);
      else if (x && typeof x === 'object') {
        const o = x as Record<string, unknown>;
        out.push(String(o.message ?? o.detail ?? o.code ?? JSON.stringify(o)));
      }
    }
  }
  return [...new Set(out)];
}

function reasonOf(t: Record<string, unknown>): string | null {
  for (const k of ['rejected_reason', 'rejectedReason', 'rejection_reason', 'rejectionReason', 'reason', 'status_reason', 'statusReason']) {
    const v = t[k];
    if (typeof v === 'string' && v.trim() && v.trim().toUpperCase() !== 'NONE') return v.trim().slice(0, 500);
  }
  return null;
}

export interface WasiTemplateState {
  id: string | null;
  name: string;
  status: WasiApprovalStatus;
  category: string | null;
  language: string | null;
  header: unknown;
  reason: string | null;
}

function toState(t: Record<string, unknown>): WasiTemplateState {
  const id = t.id ?? t._id ?? t.template_id ?? t.templateId;
  return {
    id: id == null ? null : String(id),
    name: String(t.name ?? ''),
    status: normaliseStatus(t.status),
    category: normaliseCategory(t.category),
    language: typeof t.language === 'string' ? t.language : null,
    header: t.header ?? null,
    reason: reasonOf(t),
  };
}

export interface CreateResult {
  id: string | null;
  status: WasiApprovalStatus;
  /** Category Wasi / Meta stored (upper case), when it said. */
  category: string | null;
  warnings: string[];
  /** The exact body sent. */
  request: WasiCreateBody;
}

/** The body createTemplate would send (resolves the header file). Used by --dry-run too. */
export async function requestBodyFor(t: MetaTemplateDraft): Promise<WasiCreateBody> {
  const header = t.headerType ?? 'NONE';
  let url: string | null = null;
  if (header !== 'NONE') {
    const key = t.headerMediaKey?.trim();
    url = key ? await headerMediaUrl(key) : null;
    if (!url) throw new Error(`No file for the ${header.toLowerCase()} header "${key ?? ''}" in platform_settings sales_media: add it before submitting`);
  }
  return buildWasiBody(t, url);
}

/** Submits one template for Meta review through Wasi. Throws with Wasi's reason. */
export async function createTemplate(t: MetaTemplateDraft): Promise<CreateResult> {
  if (!wasiConfigured()) throw new WasiNotConfiguredError();
  const request = await requestBodyFor(t);
  const j = await wasiFetch('/api/v1/templates', { method: 'POST', body: request });
  const data = unwrap(j);
  const s = toState(data);
  return { id: s.id, status: s.status, category: s.category, warnings: warningsOf(j, data), request };
}

/** One template by Wasi id; null when Wasi has no such id. */
export async function getTemplate(id: string): Promise<WasiTemplateState | null> {
  try {
    return toState(unwrap(await wasiFetch(`/api/v1/templates/${encodeURIComponent(id)}`)));
  } catch (err) {
    if (err instanceof WasiApiError && err.status === 404) return null;
    throw err;
  }
}

/** Every template on the Wasi account, newest first (as Wasi lists them). */
export async function listTemplates(): Promise<WasiTemplateState[]> {
  const j = await wasiFetch('/api/v1/templates');
  const o = (j && typeof j === 'object' ? j : {}) as Record<string, unknown>;
  const list = Array.isArray(j) ? j : Array.isArray(o.data) ? o.data : Array.isArray(o.templates) ? o.templates : [];
  return (list as unknown[]).filter((t): t is Record<string, unknown> => !!t && typeof t === 'object').map(toState).filter((t) => t.name);
}
