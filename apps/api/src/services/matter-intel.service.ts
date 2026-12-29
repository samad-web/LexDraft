/**
 * matter-intel.service — orchestrates document ingestion, per-document AI
 * summarisation, and matter-level brief synthesis for the Matter Intelligence
 * feature (see migration 0041_matter_intelligence.sql).
 *
 * Tenant safety:
 *   Every read and write filters by `firm_id`. Callers pass the resolved
 *   firmId from req.user; we never read it from the row being mutated.
 *
 * AI-disabled fallback:
 *   When `env.llmProvider === 'none'` (no ANTHROPIC_API_KEY / XAI_API_KEY),
 *   summarisation and brief generation return a deterministic stub so the
 *   UI renders end-to-end. The stub carries `model_used = 'fallback:none'`
 *   and the UI surfaces a "degraded mode" badge.
 *
 * Idempotent re-ingest:
 *   Files are content-hashed (SHA-256). The (case_id, content_hash) unique
 *   constraint on matter_documents means re-uploading the same bytes for
 *   the same matter is a no-op and returns the existing row.
 *
 * Background work:
 *   Files above LARGE_FILE_BYTES_THRESHOLD are enqueued on pg-boss
 *   (`matter-intel.process` job). The synchronous path is used for smaller
 *   files so the typical-case dev experience stays snappy. The job handler
 *   is registered at the bottom of this module so a single import wires
 *   everything up.
 */

import crypto from 'node:crypto';
import { z } from 'zod';
import type {
  MatterBrief,
  MatterDocument,
  MatterDocumentSummary,
  MatterDocumentStatus,
  MatterDocumentSource,
  MatterFact,
} from '@lexdraft/types';
import { db } from '../db/client';
import { env } from '../env';
import { logger } from '../logger';
import { creditService } from './credit.service';
import { CREDIT_COSTS } from '../lib/credit-costs';
import { withRetry } from '../lib/retry';
import { HttpError } from '../lib/errors';
import { extractText, SUPPORTED_NOTE_MIME_TYPES } from '../lib/text-extraction';
import { storage } from './storage.service';
import { documentsService } from './documents.service';
import { caseIdVisible, caseVisible, linkedRowVisible } from './case-access';
import { auditService } from './audit.service';
import { jobs } from './jobs.service';
import { aiUsageService } from './ai-usage.service';
import { xaiUsage, type NormalizedUsage } from '../lib/llm-usage';
import { claudeComplete } from '../lib/anthropic-client';
import { grok, outputLimit, asRetryError } from '../lib/grok-client';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

// Files above this size go through the pg-boss queue. The synchronous path
// stays usable for the small documents that dominate dev/test traffic. The
// 5 MB threshold is the same heuristic case-notes uses for "this might
// stall the request, push it to background" — keep them in sync.
const LARGE_FILE_BYTES_THRESHOLD = 5 * 1024 * 1024;

// Target chunk size in characters (approximate; pg-vector cares about
// tokens at retrieval time, but at chunk time char-count is the cheap
// proxy). 800 tokens ≈ 3,200 chars for English; we use 3,000 as a safer
// upper bound to leave headroom for the overlap window.
const CHUNK_CHARS = 3_000;
const CHUNK_OVERLAP_CHARS = 400;

// Maximum chunks we'll embed for a single matter document. Far beyond the
// expected ceiling (a 200-page PDF rarely produces more than ~120 chunks
// at this sizing); we cap to keep one pathological file from running the
// embedding budget dry.
const MAX_CHUNKS_PER_DOC = 240;

// Approximate "page" size for DOCX / text files that have no native page
// breaks. Each window of this many characters maps to one logical page
// for citation rendering.
const APPROX_PAGE_CHARS = 3_000;

export const ACCEPTED_MIME_TYPES = SUPPORTED_NOTE_MIME_TYPES;

// ---------------------------------------------------------------------------
// Row mappers
// ---------------------------------------------------------------------------

interface MatterDocumentRow {
  id: string;
  firm_id: string;
  case_id: string;
  ingested_by: string;
  source_type: MatterDocumentSource;
  source_document_id: string | null;
  file_name: string;
  file_size_bytes: string | number | null;
  mime_type: string | null;
  storage_ref: string | null;
  content_hash: string | null;
  extracted_text: string | null;
  page_count: number | null;
  status: MatterDocumentStatus;
  status_error: string | null;
  ingested_at: Date;
  updated_at: Date;
}

function toMatterDocument(r: MatterDocumentRow): MatterDocument {
  return {
    id: r.id,
    firmId: r.firm_id,
    caseId: r.case_id,
    ingestedBy: r.ingested_by,
    sourceType: r.source_type,
    sourceDocumentId: r.source_document_id,
    fileName: r.file_name,
    fileSizeBytes: r.file_size_bytes != null ? Number(r.file_size_bytes) : null,
    mimeType: r.mime_type,
    storageRef: r.storage_ref,
    contentHash: r.content_hash,
    pageCount: r.page_count,
    status: r.status,
    statusError: r.status_error,
    ingestedAt: r.ingested_at.toISOString(),
    updatedAt: r.updated_at.toISOString(),
  };
}

interface SummaryRow {
  id: string;
  firm_id: string;
  matter_document_id: string;
  document_type: string | null;
  parties: unknown;
  key_dates: unknown;
  operative_content: string | null;
  citations: unknown;
  executive_summary: string | null;
  model_used: string;
  generated_at: Date;
}

function jsonish<T>(raw: unknown, fallback: T): T {
  if (raw == null) return fallback;
  if (typeof raw === 'string') {
    try { return JSON.parse(raw) as T; } catch { return fallback; }
  }
  return raw as T;
}

function toSummary(r: SummaryRow): MatterDocumentSummary {
  return {
    id: r.id,
    matterDocumentId: r.matter_document_id,
    documentType: r.document_type,
    parties: jsonish(r.parties, []),
    keyDates: jsonish(r.key_dates, []),
    operativeContent: r.operative_content,
    citations: jsonish(r.citations, []),
    executiveSummary: r.executive_summary,
    modelUsed: r.model_used,
    generatedAt: r.generated_at.toISOString(),
  };
}

interface BriefRow {
  id: string;
  firm_id: string;
  case_id: string;
  generated_by: string | null;
  posture: string | null;
  key_facts: unknown;
  disputed_issues: unknown;
  timeline: unknown;
  open_questions: unknown;
  model_used: string;
  generated_at: Date;
  superseded_at: Date | null;
}

function toBrief(r: BriefRow): MatterBrief {
  return {
    id: r.id,
    caseId: r.case_id,
    generatedBy: r.generated_by,
    posture: r.posture,
    keyFacts: jsonish(r.key_facts, []),
    disputedIssues: jsonish(r.disputed_issues, []),
    timeline: jsonish(r.timeline, []),
    openQuestions: jsonish(r.open_questions, []),
    modelUsed: r.model_used,
    generatedAt: r.generated_at.toISOString(),
    supersededAt: r.superseded_at?.toISOString() ?? null,
  };
}

// ---------------------------------------------------------------------------
// Chunking
// ---------------------------------------------------------------------------

export interface BuiltChunk {
  index: number;
  pageNumber: number;
  charStart: number;
  charEnd: number;
  text: string;
}

/**
 * Page-aware chunking. For PDFs we expect the caller to have segmented the
 * extracted text by page (using the `\f` form-feed character pdf-parse
 * already emits at page boundaries). For DOCX / TXT we fall back to
 * APPROX_PAGE_CHARS windows.
 */
export function buildChunks(text: string): BuiltChunk[] {
  if (!text.trim()) return [];

  // Split on form-feed first. pdf-parse emits \f between pages; if there
  // are none we treat the whole document as one logical page and the
  // approximate-page logic kicks in inside the splitter.
  const hasFormFeeds = text.includes('\f');
  const pages = hasFormFeeds ? text.split('\f') : [text];
  const chunks: BuiltChunk[] = [];

  let cursor = 0;          // absolute char offset in `text`
  let chunkIndex = 0;

  for (let p = 0; p < pages.length; p++) {
    const pageText = pages[p];
    if (!pageText) {
      // page boundary character itself adds 1 char to the absolute cursor.
      cursor += hasFormFeeds ? 1 : 0;
      continue;
    }

    let local = 0;
    while (local < pageText.length) {
      if (chunks.length >= MAX_CHUNKS_PER_DOC) return chunks;
      const end = Math.min(local + CHUNK_CHARS, pageText.length);
      const slice = pageText.slice(local, end).trim();
      if (slice.length > 0) {
        // Page number: 1-based for PDFs (real pages), 1-based for
        // approximate-page fallback (every APPROX_PAGE_CHARS).
        const pageNumber = hasFormFeeds
          ? p + 1
          : Math.floor(local / APPROX_PAGE_CHARS) + 1;
        chunks.push({
          index: chunkIndex++,
          pageNumber,
          charStart: cursor + local,
          charEnd: cursor + end,
          text: slice,
        });
      }
      // Advance by chunk size minus overlap; never go backwards.
      const next = end - CHUNK_OVERLAP_CHARS;
      local = next > local ? next : end;
    }
    cursor += pageText.length + (hasFormFeeds ? 1 : 0);
  }

  return chunks;
}

// ---------------------------------------------------------------------------
// Verification helpers
// ---------------------------------------------------------------------------

interface CaseGate {
  ok: boolean;
}

async function assertCaseInFirm(firmId: string, caseId: string): Promise<CaseGate> {
  const sql = db();
  if (!sql) return { ok: true }; // demo mode — no DB means no check
  const [row] = await sql<{ id: string }[]>`
    select c.id from cases c where c.id = ${caseId}::uuid and c.firm_id = ${firmId}::uuid
      and ${caseVisible(sql, 'c')} limit 1
  `;
  return { ok: Boolean(row) };
}

// ---------------------------------------------------------------------------
// matter_facts — promotes key_dates (jsonb, lossy, untyped) into typed,
// source-attributed, deduped rows. See migration 0075_matter_facts.sql.
// ---------------------------------------------------------------------------

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Strict: only a well-formed, calendar-valid YYYY-MM-DD is accepted. An LLM
 *  that returns "circa 2024" or "last Tuesday" yields an undated fact rather
 *  than a guessed one — consistent with this module's "don't guess" stance
 *  elsewhere (see SUMMARY_SYSTEM: "If a field is unknown, return null"). */
/** Exported for unit tests — not part of the service's public API surface. */
export function parseStrictIsoDate(raw: string | null | undefined): string | null {
  if (!raw || !ISO_DATE_RE.test(raw)) return null;
  const d = new Date(`${raw}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return null;
  // Reject rollover dates (e.g. 2026-02-30 → Date rolls to March 2) that
  // ISO_DATE_RE's shape check alone wouldn't catch.
  return d.toISOString().slice(0, 10) === raw ? raw : null;
}

/** Case-insensitive, whitespace-normalized key for cross-document dedup. Two
 *  documents independently mentioning "Cheque dishonoured" and "cheque
 *  dishoured  " (trailing space, same typo) collapse to the same fact rather
 *  than listing twice. Deliberately simple (not fuzzy/edit-distance) — exact
 *  normalized match is the safe default; a near-miss is a different fact
 *  until proven otherwise, not silently merged. */
/** Exported for unit tests — not part of the service's public API surface. */
export function factDedupeKey(eventDate: string | null, eventText: string): string {
  const normalizedText = eventText.trim().toLowerCase().replace(/\s+/g, ' ');
  return `${eventDate ?? 'undated'}:${normalizedText}`;
}

/**
 * Replaces this document's matter_facts wholesale with freshly promoted rows
 * from its key_dates. Delete-then-reinsert (not diff) — same idempotency
 * pattern matter_document_chunks already uses on re-summarisation. Never
 * throws: a malformed key_dates entry is dropped, not a summarisation
 * failure, since the summary itself already succeeded by the time this runs.
 */
async function promoteKeyDatesToFacts(input: {
  firmId: string;
  caseId: string;
  matterDocumentId: string;
  fileName: string;
  keyDates: ReadonlyArray<{ date?: string | null; event?: string | null }>;
}): Promise<void> {
  const sql = db();
  if (!sql) return;

  const seen = new Set<string>();
  const rows = input.keyDates
    .map((kd) => ({ eventDate: parseStrictIsoDate(kd.date), eventText: (kd.event ?? '').trim() }))
    .filter((r) => r.eventText.length > 0)
    .map((r) => ({ ...r, dedupeKey: factDedupeKey(r.eventDate, r.eventText) }))
    // Two key_dates entries on the SAME document that normalize identically
    // would otherwise collide on the insert below (ON CONFLICT only
    // resolves one of them per statement in a single INSERT ... SELECT, but
    // a plain multi-row INSERT with a duplicate key in the same statement
    // still errors) — drop in-batch duplicates before they reach SQL.
    .filter((r) => (seen.has(r.dedupeKey) ? false : (seen.add(r.dedupeKey), true)));

  await sql.begin(async (tx) => {
    await tx`delete from matter_facts where matter_document_id = ${input.matterDocumentId}::uuid`;
    if (rows.length === 0) return;
    for (const r of rows) {
      await tx`
        insert into matter_facts (
          firm_id, case_id, matter_document_id, event_date, event_text,
          dedupe_key, source_file_name
        ) values (
          ${input.firmId}::uuid, ${input.caseId}::uuid, ${input.matterDocumentId}::uuid,
          ${r.eventDate}, ${r.eventText}, ${r.dedupeKey}, ${input.fileName}
        )
        on conflict (case_id, dedupe_key) do update set
          matter_document_id = excluded.matter_document_id,
          source_file_name   = excluded.source_file_name,
          generated_at        = now()
      `;
    }
  });
}

async function fetchMatterDocumentRow(firmId: string, id: string): Promise<MatterDocumentRow | null> {
  const sql = db();
  if (!sql) return null;
  const [row] = await sql<MatterDocumentRow[]>`
    select md.* from matter_documents md
    where md.id = ${id}::uuid and md.firm_id = ${firmId}::uuid
      and ${caseIdVisible(sql, 'md.case_id')}
    limit 1
  `;
  return row ?? null;
}

// ---------------------------------------------------------------------------
// AI summary — per document
// ---------------------------------------------------------------------------

const SummarySchema = z.object({
  document_type: z.string().nullable().optional(),
  parties: z.array(z.object({
    name: z.string().nullable().optional(),
    role: z.string().nullable().optional(),
  })).optional().default([]),
  key_dates: z.array(z.object({
    date: z.string().nullable().optional(),
    event: z.string().nullable().optional(),
  })).optional().default([]),
  operative_content: z.string().nullable().optional(),
  citations: z.array(z.object({
    statute_or_case: z.string().nullable().optional(),
    reference: z.string().nullable().optional(),
  })).optional().default([]),
  executive_summary: z.string().nullable().optional(),
});

type ParsedSummary = z.infer<typeof SummarySchema>;

const SUMMARY_SYSTEM = `You are a legal analyst assisting an Indian advocate. Read the document and return STRICT JSON with the schema below. Do not include any prose outside the JSON. Be precise. If a field is unknown, return null or an empty array — do not guess.

Schema:
{
  "document_type": string | null,
  "parties": [{ "name": string, "role": string }],
  "key_dates": [{ "date": string (ISO-8601), "event": string }],
  "operative_content": string | null,
  "citations": [{ "statute_or_case": string, "reference": string }],
  "executive_summary": string | null
}`;

const BRIEF_SYSTEM = `You are briefing an Indian advocate on a matter. Given the per-document summaries below, return STRICT JSON synthesising the matter. Reflect the current procedural posture, key facts both sides have asserted, genuinely disputed issues, a chronological timeline, and open questions that the advocate should address. Indian legal context: respect BNS/BNSS/BSA where the matter is criminal; use CPC/Evidence Act/Contract Act vocabulary where civil. Do not fabricate facts.

Schema:
{
  "posture": string | null,
  "key_facts": string[],
  "disputed_issues": string[],
  "timeline": [{ "date": string, "event": string }],
  "open_questions": string[]
}`;

const BriefSchema = z.object({
  posture: z.string().nullable().optional(),
  key_facts: z.array(z.string()).optional().default([]),
  disputed_issues: z.array(z.string()).optional().default([]),
  timeline: z.array(z.object({
    date: z.string().nullable().optional(),
    event: z.string().nullable().optional(),
  })).optional().default([]),
  open_questions: z.array(z.string()).optional().default([]),
});

type ParsedBrief = z.infer<typeof BriefSchema>;

const SUMMARY_INPUT_CHAR_CAP = 30_000;
const BRIEF_INPUT_CHAR_CAP   = 40_000;

function modelTag(): string {
  return env.llmProvider === 'anthropic'
    ? `anthropic:${env.ANTHROPIC_MODEL}`
    : env.llmProvider === 'xai'
      ? `xai:${env.XAI_MODEL}`
      : 'fallback:none';
}

/** First well-formed JSON object in `s`. Tolerates leading prose / fences. */
function extractFirstJsonObject(s: string): string | null {
  const start = s.indexOf('{');
  if (start === -1) return null;
  let depth = 0;
  let inString = false;
  let escape = false;
  for (let i = start; i < s.length; i++) {
    const c = s[i]!;
    if (escape) { escape = false; continue; }
    if (c === '\\') { escape = true; continue; }
    if (c === '"') { inString = !inString; continue; }
    if (inString) continue;
    if (c === '{') depth++;
    else if (c === '}') {
      depth--;
      if (depth === 0) return s.slice(start, i + 1);
    }
  }
  return null;
}

interface LlmResult extends NormalizedUsage {
  text: string;
}

async function callClaudeJson(system: string, user: string): Promise<LlmResult> {
  // claudeComplete uses env.ANTHROPIC_MODEL, applies the ephemeral system-block
  // cache_control, and throws HttpRetryError on API errors — so the outer
  // withRetry keeps retrying 429/5xx exactly as the raw-fetch path did.
  return withRetry(
    () => claudeComplete({ system, user, maxTokens: 2048 }),
    {
      onRetry: (err, attempt, waitMs) =>
        logger.warn({ err, attempt, waitMs }, 'Claude (matter-intel) retry'),
    },
  );
}

async function callXaiJson(system: string, user: string): Promise<LlmResult> {
  // Uses the low-level grok() client (not grokComplete) so the JSON-mode
  // request stays byte-for-byte identical: response_format:{type:'json_object'}
  // is not part of grokComplete's signature. asRetryError reshapes OpenAI
  // API errors into HttpRetryError so withRetry still retries 429/5xx.
  return withRetry(async () => {
    let res;
    try {
      res = await grok().chat.completions.create({
        model: env.XAI_MODEL,
        ...outputLimit(2048),
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
      });
    } catch (err) {
      throw asRetryError(err);
    }
    return {
      text: res.choices[0]?.message?.content ?? '',
      ...xaiUsage(res.usage as Parameters<typeof xaiUsage>[0]),
    };
  });
}

async function llmJson(system: string, user: string): Promise<LlmResult | null> {
  if (env.llmProvider === 'anthropic') return callClaudeJson(system, user);
  if (env.llmProvider === 'xai')       return callXaiJson(system, user);
  return null;
}

/**
 * Call the LLM with the supplied system/user prompts, parse + validate the
 * JSON output with the supplied schema. Retries once on validation failure
 * before returning null. `onUsage` (when supplied) is invoked with the token
 * counts of each provider call so the caller can record AI spend.
 */
async function llmStructured<T>(
  system: string,
  user: string,
  schema: z.ZodType<T>,
  onUsage?: (u: NormalizedUsage) => void,
): Promise<T | null> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const result = await llmJson(system, user).catch((err) => {
      logger.warn({ err, attempt }, 'matter-intel LLM call threw');
      return null;
    });
    if (result == null) return null;
    onUsage?.({ tokensIn: result.tokensIn, tokensOut: result.tokensOut, cacheRead: result.cacheRead, cacheWrite: result.cacheWrite });
    const raw = result.text;
    const json = extractFirstJsonObject(raw);
    if (!json) {
      logger.warn({ attempt }, 'matter-intel LLM returned no JSON object');
      continue;
    }
    try {
      const parsed = schema.parse(JSON.parse(json));
      return parsed;
    } catch (err) {
      logger.warn({ err, attempt }, 'matter-intel structured-output validation failed');
    }
  }
  return null;
}

/**
 * The model was asked but gave nothing usable (it threw or timed out, or two
 * answers were empty / unreadable). Thrown instead of storing the "AI is
 * disabled" stand-in, so a failed regenerate neither replaces a good summary or
 * brief nor is charged: withCredits gives the 2 credits back on a throw (code
 * review item 24). With no provider configured the stand-in is still stored.
 */
export class MatterIntelAiError extends HttpError {
  constructor(what: 'summary' | 'brief') {
    super(502, `The ${what} could not be made just now. No credits were taken; please try again.`, { code: 'ai_failed', expose: true });
  }
}

/** True when the model made this summary / brief: only then is it charged. */
export const madeByAi = (r: { modelUsed: string | null }): boolean => r.modelUsed !== 'fallback:none';

function fallbackSummary(_text: string): ParsedSummary {
  return {
    document_type: 'unknown',
    parties: [],
    key_dates: [],
    operative_content: null,
    citations: [],
    executive_summary:
      'AI summarisation is disabled in this environment (no LLM provider configured). The document was ingested and is searchable, but no structured summary is available.',
  };
}

function fallbackBrief(): ParsedBrief {
  return {
    posture: 'Unknown — AI is disabled in this environment.',
    key_facts: [],
    disputed_issues: [],
    timeline: [],
    open_questions: [],
  };
}

// ---------------------------------------------------------------------------
// Hashing
// ---------------------------------------------------------------------------

function sha256(buf: Buffer): string {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export interface IngestUploadInput {
  firmId: string;
  caseId: string;
  userId: string;
  userEmail: string;
  file: { buffer: Buffer; fileName: string; mimeType: string };
}

export interface IngestExistingInput {
  firmId: string;
  caseId: string;
  userId: string;
  userEmail: string;
  documentId: string;
}

export const matterIntelService = {
  // -------------------------------------------------------------------------
  // Quick-study sandbox matters
  //
  // A "quick study" is a sandbox case (`cases.kind = 'sandbox'`) that lets a
  // user upload a file and chat against it without first creating a real
  // matter. They reuse the full matter-intel pipeline; the only difference
  // is that the casesService.list filter hides them from the Cases view and
  // every downstream surface that lists matters (clients, leads, billing,
  // analytics). Sandboxes are user-private — `created_by_user_id` is set so
  // other users in the same firm can't see them.
  // -------------------------------------------------------------------------
  async createQuickStudy({
    firmId,
    userId,
    title,
  }: {
    firmId: string;
    userId: string;
    title?: string;
  }): Promise<{ id: string; title: string; createdAt: string }> {
    const sql = db();
    if (!sql) throw new Error('Database not configured');
    const ts = Date.now();
    const rnd = crypto.randomBytes(2).toString('hex');
    // Synthetic CNR; the `cases.cnr` column is NOT NULL UNIQUE so we need
    // something distinguishable yet collision-free. `QS-<ms>-<rand>` is
    // both human-recognisable and safely unique.
    const cnr = `QS-${ts}-${rnd}`;
    const resolvedTitle = (title?.trim() || `Quick study · ${new Date(ts).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}`).slice(0, 200);
    const [row] = await sql<{ id: string; title: string; created_at: Date }[]>`
      insert into cases (
        firm_id, cnr, title, court, stage, client, status, type,
        kind, created_by_user_id
      ) values (
        ${firmId}::uuid, ${cnr}, ${resolvedTitle},
        '—', '—', '—', 'Active', 'Quick study',
        'sandbox', ${userId}::uuid
      )
      returning id, title, created_at
    `;
    if (!row) throw new Error('Failed to create quick study');
    return { id: row.id, title: row.title, createdAt: row.created_at.toISOString() };
  },

  async listQuickStudies({
    firmId,
    userId,
  }: {
    firmId: string;
    userId: string;
  }): Promise<Array<{ id: string; title: string; createdAt: string; documentCount: number }>> {
    const sql = db();
    if (!sql) return [];
    const rows = await sql<{ id: string; title: string; created_at: Date; document_count: string }[]>`
      select
        c.id,
        c.title,
        c.created_at,
        coalesce(
          (select count(*)::text from matter_documents md
            where md.case_id = c.id and md.firm_id = c.firm_id),
          '0'
        ) as document_count
      from cases c
      where c.firm_id = ${firmId}::uuid
        and c.kind = 'sandbox'
        and c.created_by_user_id = ${userId}::uuid
      order by c.created_at desc
      limit 100
    `;
    return rows.map((r) => ({
      id: r.id,
      title: r.title,
      createdAt: r.created_at.toISOString(),
      documentCount: Number.parseInt(r.document_count, 10) || 0,
    }));
  },

  async listMatterDocuments({ firmId, caseId }: { firmId: string; caseId: string }): Promise<Array<MatterDocument & { summary?: MatterDocumentSummary }>> {
    const sql = db();
    if (!sql) return [];
    const rows = await sql<(MatterDocumentRow & {
      s_id: string | null;
      s_document_type: string | null;
      s_parties: unknown;
      s_key_dates: unknown;
      s_operative_content: string | null;
      s_citations: unknown;
      s_executive_summary: string | null;
      s_model_used: string | null;
      s_generated_at: Date | null;
    })[]>`
      select
        md.*,
        s.id                as s_id,
        s.document_type     as s_document_type,
        s.parties           as s_parties,
        s.key_dates         as s_key_dates,
        s.operative_content as s_operative_content,
        s.citations         as s_citations,
        s.executive_summary as s_executive_summary,
        s.model_used        as s_model_used,
        s.generated_at      as s_generated_at
      from matter_documents md
      left join matter_document_summaries s on s.matter_document_id = md.id
      where md.firm_id = ${firmId}::uuid and md.case_id = ${caseId}::uuid
        and ${caseIdVisible(sql, 'md.case_id')}
      order by md.ingested_at desc
    `;
    return rows.map((r) => {
      const doc = toMatterDocument(r);
      if (!r.s_id || !r.s_model_used || !r.s_generated_at) return doc;
      const summary: MatterDocumentSummary = {
        id: r.s_id,
        matterDocumentId: doc.id,
        documentType: r.s_document_type,
        parties: jsonish(r.s_parties, []),
        keyDates: jsonish(r.s_key_dates, []),
        operativeContent: r.s_operative_content,
        citations: jsonish(r.s_citations, []),
        executiveSummary: r.s_executive_summary,
        modelUsed: r.s_model_used,
        generatedAt: r.s_generated_at.toISOString(),
      };
      return { ...doc, summary };
    });
  },

  async getMatterDocument({ firmId, id }: { firmId: string; id: string }): Promise<(MatterDocument & { summary?: MatterDocumentSummary }) | null> {
    const sql = db();
    if (!sql) return null;
    const row = await fetchMatterDocumentRow(firmId, id);
    if (!row) return null;
    const doc = toMatterDocument(row);
    const [s] = await sql<SummaryRow[]>`
      select * from matter_document_summaries
      where matter_document_id = ${id}::uuid and firm_id = ${firmId}::uuid
      limit 1
    `;
    return s ? { ...doc, summary: toSummary(s) } : doc;
  },

  async ingestUpload(input: IngestUploadInput): Promise<MatterDocument> {
    if (!ACCEPTED_MIME_TYPES.some((m) => input.file.mimeType.startsWith(m))) {
      throw new Error(`Unsupported file type "${input.file.mimeType}". Allowed: PDF, DOCX, TXT, MD.`);
    }
    const gate = await assertCaseInFirm(input.firmId, input.caseId);
    if (!gate.ok) throw new Error('Case not found in this firm.');

    const hash = sha256(input.file.buffer);

    // Idempotency: if we already have this exact byte stream for this matter,
    // return it. The unique constraint would catch this at insert time too,
    // but a lookup-first path avoids racing with the constraint error path.
    const existing = await findByHash(input.firmId, input.caseId, hash);
    if (existing) return toMatterDocument(existing);

    const sql = db();
    if (!sql) throw new Error('Database not configured.');

    // Item 16: a file uploaded here also shows in the case's Documents. A real
    // case (not a quick study) gets a documents row that points at the SAME
    // stored file, and the upload is recorded as a pull of that row, so the
    // documents row owns the file (removing it from Intelligence keeps it).
    // When the case already holds a document with these exact bytes, that one
    // is used and nothing new is stored.
    const [kase] = await sql<Array<{ title: string }>>`
      select title from cases
      where id = ${input.caseId}::uuid and firm_id = ${input.firmId}::uuid
        and kind = 'matter' and deleted_at is null
      limit 1
    `;
    if (kase) {
      const same = await findSameDocument(input.firmId, input.caseId, input.file.buffer, hash);
      if (same) return this.ingestExistingMatterDocument({ ...input, documentId: same });
    }

    // Store the bytes. `storage()` is keyed under a matter-scoped path so
    // operators eyeballing buckets can map keys back to a firm + case.
    const storageKey = `matter-intel/${input.firmId}/${input.caseId}/${hash.slice(0, 16)}-${safeFileName(input.file.fileName)}`;
    await storage().putObject({ key: storageKey, body: input.file.buffer, contentType: input.file.mimeType });

    const doc = kase
      ? await documentsService.create({
          name: input.file.fileName,
          type: 'Case paper',
          case: kase.title,
          caseId: input.caseId,
          updated: 'just now',
          createdBy: input.userId,
          storageKey,
          fileName: input.file.fileName,
          fileMime: input.file.mimeType,
          fileSize: input.file.buffer.length,
        }, input.firmId)
      : null;

    let row: MatterDocumentRow | undefined;
    try {
      [row] = await sql<MatterDocumentRow[]>`
        insert into matter_documents (
          firm_id, case_id, ingested_by, source_type, source_document_id,
          file_name, file_size_bytes, mime_type, storage_ref, content_hash, status
        ) values (
          ${input.firmId}::uuid,
          ${input.caseId}::uuid,
          ${input.userId}::uuid,
          ${doc ? 'matter_document' : 'upload'},
          ${doc?.id ?? null},
          ${input.file.fileName},
          ${input.file.buffer.length},
          ${input.file.mimeType},
          ${storageKey},
          ${hash},
          'pending'
        )
        returning *
      `;
    } catch (err) {
      // Don't leave a Documents row (or its file) behind for a failed ingest.
      if (doc?.id) await documentsService.purge(doc.id, input.firmId, { binnedOnly: false }).catch(() => false);
      throw err;
    }
    if (!row) throw new Error('Failed to insert matter_documents row.');

    void auditService.write({
      actorUserId: input.userId,
      actorEmail: input.userEmail,
      action: 'matter.intelligence.ingest',
      targetType: 'matter_document',
      targetId: row.id,
      payload: { caseId: input.caseId, sourceType: 'upload', fileName: input.file.fileName, sizeBytes: input.file.buffer.length },
    });

    // Background vs sync. Large files go through pg-boss; small files run
    // inline so the UI doesn't have to poll for trivial uploads.
    if (input.file.buffer.length >= LARGE_FILE_BYTES_THRESHOLD) {
      await jobs.enqueue('matter-intel.process', { matterDocumentId: row.id, firmId: input.firmId });
    } else {
      await processMatterDocument(row.id, input.firmId).catch((err) => {
        logger.error({ err, id: row.id }, 'sync matter-intel processing failed');
      });
    }

    const fresh = (await fetchMatterDocumentRow(input.firmId, row.id)) ?? row;
    return toMatterDocument(fresh);
  },

  async ingestExistingMatterDocument(input: IngestExistingInput): Promise<MatterDocument> {
    const gate = await assertCaseInFirm(input.firmId, input.caseId);
    if (!gate.ok) throw new Error('Case not found in this firm.');

    const sql = db();
    if (!sql) throw new Error('Database not configured.');

    const [src] = await sql<{
      id: string;
      case_id: string | null;
      storage_key: string | null;
      file_name: string | null;
      file_mime: string | null;
      file_size: string | number | null;
    }[]>`
      select d.id, d.case_id, d.storage_key, d.file_name, d.file_mime, d.file_size
      from documents d
      where d.id = ${input.documentId}::uuid and d.firm_id = ${input.firmId}::uuid and d.deleted_at is null
        and ${linkedRowVisible(sql, { caseIdCol: 'd.case_id', labelCol: 'd.case_label', firmCol: 'd.firm_id' })}
      limit 1
    `;
    if (!src) throw new Error('Source document not found in this firm.');
    if (!src.storage_key || !src.file_name || !src.file_mime) {
      throw new Error('Source document has no attached file to ingest.');
    }

    const obj = await storage().getObject(src.storage_key);
    if (!obj) throw new Error('Source document blob is missing from storage.');

    const hash = sha256(obj.body);
    const existing = await findByHash(input.firmId, input.caseId, hash);
    if (existing) return toMatterDocument(existing);

    const [row] = await sql<MatterDocumentRow[]>`
      insert into matter_documents (
        firm_id, case_id, ingested_by, source_type, source_document_id,
        file_name, file_size_bytes, mime_type, storage_ref, content_hash, status
      ) values (
        ${input.firmId}::uuid,
        ${input.caseId}::uuid,
        ${input.userId}::uuid,
        'matter_document',
        ${input.documentId}::uuid,
        ${src.file_name},
        ${src.file_size != null ? Number(src.file_size) : obj.body.length},
        ${src.file_mime},
        ${src.storage_key},
        ${hash},
        'pending'
      )
      returning *
    `;
    if (!row) throw new Error('Failed to insert matter_documents row.');

    void auditService.write({
      actorUserId: input.userId,
      actorEmail: input.userEmail,
      action: 'matter.intelligence.ingest',
      targetType: 'matter_document',
      targetId: row.id,
      payload: { caseId: input.caseId, sourceType: 'matter_document', sourceDocumentId: input.documentId },
    });

    if ((src.file_size != null ? Number(src.file_size) : obj.body.length) >= LARGE_FILE_BYTES_THRESHOLD) {
      await jobs.enqueue('matter-intel.process', { matterDocumentId: row.id, firmId: input.firmId });
    } else {
      await processMatterDocument(row.id, input.firmId).catch((err) => {
        logger.error({ err, id: row.id }, 'sync matter-intel processing failed (existing document)');
      });
    }

    const fresh = (await fetchMatterDocumentRow(input.firmId, row.id)) ?? row;
    return toMatterDocument(fresh);
  },

  async summariseDocument(input: { firmId: string; matterDocumentId: string; userId: string; userEmail: string }): Promise<MatterDocumentSummary> {
    const sql = db();
    if (!sql) throw new Error('Database not configured.');

    const row = await fetchMatterDocumentRow(input.firmId, input.matterDocumentId);
    if (!row) throw new Error('Matter document not found.');
    if (!row.extracted_text || !row.extracted_text.trim()) {
      throw new Error('Document has no extracted text yet — extraction may still be in progress.');
    }

    const text = row.extracted_text.length > SUMMARY_INPUT_CHAR_CAP
      ? `${row.extracted_text.slice(0, SUMMARY_INPUT_CHAR_CAP)}\n[... truncated for prompt budget]`
      : row.extracted_text;

    const userMsg = `Summarise this document. Return JSON only.\n\n# Document\n${text}`;
    const fromAi = await llmStructured(SUMMARY_SYSTEM, userMsg, SummarySchema, (u) =>
      aiUsageService.recordAsync({
        firmId: input.firmId, userId: input.userId, feature: 'matter_intel',
        provider: env.llmProvider, model: env.llmProvider === 'anthropic' ? env.ANTHROPIC_MODEL : env.XAI_MODEL,
        tokensIn: u.tokensIn, tokensOut: u.tokensOut,
        cacheReadTokens: u.cacheRead, cacheWriteTokens: u.cacheWrite,
      }),
    );
    if (!fromAi && env.llmProvider !== 'none') throw new MatterIntelAiError('summary');
    const parsed = fromAi ?? fallbackSummary(text);

    const model = parsed === undefined ? 'fallback:none' : modelTag();

    const [stored] = await sql<SummaryRow[]>`
      insert into matter_document_summaries (
        firm_id, matter_document_id, document_type, parties, key_dates,
        operative_content, citations, executive_summary, model_used
      ) values (
        ${input.firmId}::uuid,
        ${input.matterDocumentId}::uuid,
        ${parsed.document_type ?? null},
        ${JSON.stringify(parsed.parties ?? [])}::jsonb,
        ${JSON.stringify(parsed.key_dates ?? [])}::jsonb,
        ${parsed.operative_content ?? null},
        ${JSON.stringify(parsed.citations ?? [])}::jsonb,
        ${parsed.executive_summary ?? null},
        ${model}
      )
      on conflict (matter_document_id) do update set
        document_type     = excluded.document_type,
        parties           = excluded.parties,
        key_dates         = excluded.key_dates,
        operative_content = excluded.operative_content,
        citations         = excluded.citations,
        executive_summary = excluded.executive_summary,
        model_used        = excluded.model_used,
        generated_at      = now()
      returning *
    `;
    if (!stored) throw new Error('Failed to upsert matter_document_summaries row.');

    // Best-effort: a facts-promotion failure shouldn't fail the summarisation
    // that already succeeded and is already stored above.
    try {
      await promoteKeyDatesToFacts({
        firmId: input.firmId,
        caseId: row.case_id,
        matterDocumentId: input.matterDocumentId,
        fileName: row.file_name,
        keyDates: parsed.key_dates ?? [],
      });
    } catch (err) {
      logger.warn({ err, matterDocumentId: input.matterDocumentId }, 'matter_facts promotion failed');
    }

    void auditService.write({
      actorUserId: input.userId,
      actorEmail: input.userEmail,
      action: 'matter.intelligence.summarise',
      targetType: 'matter_document',
      targetId: input.matterDocumentId,
      payload: { modelUsed: model },
    });

    return toSummary(stored);
  },

  async getCurrentBrief({ firmId, caseId }: { firmId: string; caseId: string }): Promise<MatterBrief | null> {
    const sql = db();
    if (!sql) return null;
    const [row] = await sql<BriefRow[]>`
      select b.* from matter_briefs b
      where b.firm_id = ${firmId}::uuid and b.case_id = ${caseId}::uuid and b.superseded_at is null
        and ${caseIdVisible(sql, 'b.case_id')}
      limit 1
    `;
    return row ? toBrief(row) : null;
  },

  /**
   * The structured alternative to MatterBrief.timeline: real rows, typed
   * dates, source-attributed, deduped across documents — no LLM call on the
   * read path (unlike the brief, which re-synthesizes on every regenerate).
   * Ordered chronologically; undated facts (event_date is null) sort last.
   */
  async getTimeline({ firmId, caseId }: { firmId: string; caseId: string }): Promise<MatterFact[]> {
    const sql = db();
    if (!sql) return [];
    const rows = await sql<Array<{
      id: string; case_id: string; matter_document_id: string;
      event_date: string | null; event_text: string;
      source_file_name: string; generated_at: Date;
    }>>`
      select id, case_id, matter_document_id, event_date, event_text,
             source_file_name, generated_at
      from matter_facts f
      where f.firm_id = ${firmId}::uuid and f.case_id = ${caseId}::uuid
        and ${caseIdVisible(sql, 'f.case_id')}
      order by event_date asc nulls last, generated_at asc
    `;
    return rows.map((r) => ({
      id: r.id,
      caseId: r.case_id,
      matterDocumentId: r.matter_document_id,
      eventDate: r.event_date,
      eventText: r.event_text,
      sourceFileName: r.source_file_name,
      generatedAt: r.generated_at.toISOString(),
    }));
  },

  async generateMatterBrief(input: { firmId: string; caseId: string; userId: string; userEmail: string }): Promise<MatterBrief> {
    const gate = await assertCaseInFirm(input.firmId, input.caseId);
    if (!gate.ok) throw new Error('Case not found in this firm.');

    const sql = db();
    if (!sql) throw new Error('Database not configured.');

    const summaries = await sql<{ file_name: string; summary: unknown }[]>`
      select md.file_name, to_jsonb(s) as summary
      from matter_documents md
      join matter_document_summaries s on s.matter_document_id = md.id
      where md.firm_id = ${input.firmId}::uuid and md.case_id = ${input.caseId}::uuid
      order by md.ingested_at asc
    `;

    const blob = summaries.length === 0
      ? '[No document summaries yet for this matter.]'
      : summaries
          .map((s, i) => `## Document ${i + 1} — ${s.file_name}\n${JSON.stringify(s.summary)}`)
          .join('\n\n')
          .slice(0, BRIEF_INPUT_CHAR_CAP);

    const fromAi = await llmStructured(BRIEF_SYSTEM, `# Per-document summaries\n\n${blob}\n\nReturn JSON only.`, BriefSchema, (u) =>
      aiUsageService.recordAsync({
        firmId: input.firmId, userId: input.userId, feature: 'matter_intel',
        provider: env.llmProvider, model: env.llmProvider === 'anthropic' ? env.ANTHROPIC_MODEL : env.XAI_MODEL,
        tokensIn: u.tokensIn, tokensOut: u.tokensOut,
        cacheReadTokens: u.cacheRead, cacheWriteTokens: u.cacheWrite,
      }),
    );
    if (!fromAi && env.llmProvider !== 'none') throw new MatterIntelAiError('brief');
    const parsed = fromAi ?? fallbackBrief();
    const model = env.llmProvider === 'none' ? 'fallback:none' : modelTag();

    await sql.begin(async (tx) => {
      await tx`
        update matter_briefs
        set superseded_at = now()
        where firm_id = ${input.firmId}::uuid and case_id = ${input.caseId}::uuid and superseded_at is null
      `;
      await tx`
        insert into matter_briefs (
          firm_id, case_id, generated_by, posture, key_facts, disputed_issues,
          timeline, open_questions, model_used
        ) values (
          ${input.firmId}::uuid,
          ${input.caseId}::uuid,
          ${input.userId}::uuid,
          ${parsed.posture ?? null},
          ${JSON.stringify(parsed.key_facts ?? [])}::jsonb,
          ${JSON.stringify(parsed.disputed_issues ?? [])}::jsonb,
          ${JSON.stringify(parsed.timeline ?? [])}::jsonb,
          ${JSON.stringify(parsed.open_questions ?? [])}::jsonb,
          ${model}
        )
      `;
    });

    void auditService.write({
      actorUserId: input.userId,
      actorEmail: input.userEmail,
      action: 'matter.intelligence.brief.regenerate',
      targetType: 'matter_brief',
      targetId: input.caseId,
      payload: { modelUsed: model, sourceSummaries: summaries.length },
    });

    const current = await this.getCurrentBrief({ firmId: input.firmId, caseId: input.caseId });
    if (!current) throw new Error('Brief insert succeeded but read-back returned no row.');
    return current;
  },

  async removeMatterDocument(input: { firmId: string; id: string; userId: string; userEmail: string }): Promise<void> {
    const sql = db();
    if (!sql) return;
    const [row] = await sql<{ storage_ref: string | null; source_type: MatterDocumentSource }[]>`
      delete from matter_documents md
      where md.id = ${input.id}::uuid and md.firm_id = ${input.firmId}::uuid
        and ${caseIdVisible(sql, 'md.case_id')}
      returning md.storage_ref, md.source_type
    `;
    if (!row) return;
    // Only delete the blob if we own it (source_type='upload'). For pulled
    // documents the blob is owned by the documents table and must persist.
    if (row.source_type === 'upload' && row.storage_ref) {
      await storage().delete(row.storage_ref).catch((err) =>
        logger.warn({ err, key: row.storage_ref }, 'failed to delete matter-intel blob'));
    }
    void auditService.write({
      actorUserId: input.userId,
      actorEmail: input.userEmail,
      action: 'matter.intelligence.remove',
      targetType: 'matter_document',
      targetId: input.id,
      payload: {},
    });
  },
};

/** A live document in this case with exactly these bytes (same size, then
 *  the same SHA-256), so an upload of a file already in Documents is not
 *  stored twice. Checks at most a few same-size candidates. */
async function findSameDocument(firmId: string, caseId: string, body: Buffer, hash: string): Promise<string | null> {
  const sql = db();
  if (!sql) return null;
  const candidates = await sql<Array<{ id: string; storage_key: string }>>`
    select id, storage_key from documents
    where firm_id = ${firmId}::uuid and case_id = ${caseId}::uuid and deleted_at is null
      and storage_key is not null and file_size = ${body.length}
    order by created_at desc
    limit 5
  `;
  for (const c of candidates) {
    const obj = await storage().getObject(c.storage_key).catch(() => null);
    if (obj && sha256(obj.body) === hash) return c.id;
  }
  return null;
}

async function findByHash(firmId: string, caseId: string, hash: string): Promise<MatterDocumentRow | null> {
  const sql = db();
  if (!sql) return null;
  const [row] = await sql<MatterDocumentRow[]>`
    select * from matter_documents
    where firm_id = ${firmId}::uuid and case_id = ${caseId}::uuid and content_hash = ${hash}
    limit 1
  `;
  return row ?? null;
}

function safeFileName(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80);
}

// ---------------------------------------------------------------------------
// Processing pipeline: extract → chunk → embed → mark ready
// Exposed so the pg-boss handler and the sync path share one implementation.
// ---------------------------------------------------------------------------

export async function processMatterDocument(matterDocumentId: string, firmId: string): Promise<void> {
  const sql = db();
  if (!sql) return;

  const row = await fetchMatterDocumentRow(firmId, matterDocumentId);
  if (!row) {
    logger.warn({ matterDocumentId, firmId }, 'matter-intel: row vanished mid-processing');
    return;
  }
  if (row.status === 'ready') return;

  try {
    await sql`
      update matter_documents set status = 'extracting', status_error = null
      where id = ${matterDocumentId}::uuid and firm_id = ${firmId}::uuid
    `;

    const obj = row.storage_ref ? await storage().getObject(row.storage_ref) : null;
    if (!obj) throw new Error('Blob missing from storage.');

    const extraction = await extractText({
      body: obj.body,
      mime: row.mime_type ?? obj.contentType ?? 'application/octet-stream',
      fileName: row.file_name,
    });
    if (!extraction.ok) throw new Error(`Text extraction failed: ${extraction.error}`);

    const text = extraction.text;
    const pageCount = text.includes('\f') ? text.split('\f').length : Math.max(1, Math.ceil(text.length / APPROX_PAGE_CHARS));

    await sql`
      update matter_documents
      set extracted_text = ${text},
          page_count     = ${pageCount},
          status         = 'embedding'
      where id = ${matterDocumentId}::uuid and firm_id = ${firmId}::uuid
    `;

    const chunks = buildChunks(text);
    if (chunks.length > 0) {
      // Existing rows belong to a previous (failed) attempt — wipe first so
      // chunk_index stays canonical and the unique constraint isn't violated
      // by retry. Cascading via FK would not help here; same firm+matter row.
      await sql`
        delete from matter_document_chunks
        where matter_document_id = ${matterDocumentId}::uuid and firm_id = ${firmId}::uuid
      `;

      // Matter Intelligence runs without embeddings — chunks are persisted
      // text-only and chat retrieval uses Postgres FTS. Embedding adds
      // complexity (separate service, vector DB tuning, latency budget)
      // that isn't justified for the typical matter (a handful of docs,
      // tens of pages) where LLM context windows can ingest relevant text
      // directly. The `embedding vector(1024)` column on
      // matter_document_chunks stays for backwards-compat but is left
      // NULL for new ingests.
      for (const c of chunks) {
        await sql`
          insert into matter_document_chunks (
            firm_id, matter_document_id, chunk_index, page_number,
            char_start, char_end, text, token_count
          ) values (
            ${firmId}::uuid,
            ${matterDocumentId}::uuid,
            ${c.index},
            ${c.pageNumber},
            ${c.charStart},
            ${c.charEnd},
            ${c.text},
            ${Math.ceil(c.text.length / 4)}
          )
          on conflict (matter_document_id, chunk_index) do nothing
        `;
      }
    }

    await sql`
      update matter_documents set status = 'ready'
      where id = ${matterDocumentId}::uuid and firm_id = ${firmId}::uuid
    `;

    // Best-effort: kick off summary generation now that extraction is done.
    // Wrap in a try so a summary failure doesn't roll back the ready state.
    try {
      const [actor] = await sql<{ id: string; email: string }[]>`
        select id, email from users where id = ${row.ingested_by}::uuid limit 1
      `;
      if (actor) {
        // 2 credits, like a summary asked for by hand; skipped (logged) when out,
        // given back when the model fails (MatterIntelAiError) or did not run.
        await creditService.withCredits({ firmId, userId: actor.id }, 'matter_intel', CREDIT_COSTS.matter_intel, () =>
          matterIntelService.summariseDocument({
            firmId,
            matterDocumentId,
            userId: actor.id,
            userEmail: actor.email,
          }), {}, { usable: madeByAi });
      }
    } catch (err) {
      logger.warn({ err, matterDocumentId }, 'matter-intel summary auto-trigger failed');
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await sql`
      update matter_documents
      set status = 'failed', status_error = ${message.slice(0, 1000)}
      where id = ${matterDocumentId}::uuid and firm_id = ${firmId}::uuid
    `;
    logger.error({ err, matterDocumentId }, 'matter-intel processing failed');
  }
}

// ---------------------------------------------------------------------------
// pg-boss handler — registered at import time so the worker picks it up
// during `jobs.start()` in index.ts (which already imports all services).
// ---------------------------------------------------------------------------

interface ProcessJobPayload {
  matterDocumentId: string;
  firmId: string;
}

jobs.register<ProcessJobPayload>('matter-intel.process', async (data) => {
  await processMatterDocument(data.matterDocumentId, data.firmId);
});
