import { Router, type Request, type RequestHandler, type Response } from 'express';
import { z } from 'zod';
import { draftingService, type NoteContextItem, type CaseFacts } from '../services/drafting.service';
import { draftAgentService, NoProviderError } from '../services/draft-agent.service';
import { draftingOrchestratorService } from '../services/drafting-orchestrator.service';
import { draftAutoService } from '../services/draft-auto.service';
import { draftChatService } from '../services/draft-chat.service';
import {
  draftReviseService,
  ReviseUnavailableError,
  MAX_REVISE_CHARS,
  MAX_REVISE_PARAGRAPHS,
} from '../services/draft-revise.service';
import { localEdit } from '../lib/draft-local-edit';
import { draftReviewService, ReviewUnavailableError } from '../services/draft-review.service';
import {
  documentAskService,
  DocumentReadError,
  AskUnavailableError,
  MAX_ASK_PAGES,
  MAX_DOC_CHARS,
} from '../services/document-ask.service';
import { draftExtractService } from '../services/draft-extract.service';
import { offenceKbService } from '../services/offence-kb.service';
import { caseNotesService } from '../services/case-notes.service';
import { casesService } from '../services/cases.service';
import { firmIdForUser } from '../services/tenant';
import { firmFormatsService, isFirmFormatLabel } from '../services/firm-formats.service';
import { requireFeature } from '../services/permissions.service';
import { draftProgress } from '../lib/draft-progress';
import { creditService } from '../services/credit.service';
import { draftMeterService } from '../services/draft-meter.service';
import { DRAFT_LANG_CODES, draftTranslateService, type DraftLang } from '../services/draft-translate.service';
import type { IntakeState } from '@lexdraft/types';
import { CREDIT_COSTS, countWords } from '../lib/credit-costs';
import { aiUsageService } from '../services/ai-usage.service';
import {
  engineClient,
  EngineValidationError,
  EngineSignoffConflict,
  EngineDisabledError,
  EngineError,
} from '../services/engine-client.service';
import { importedDocumentsService, ImportError, MAX_IMPORT_BYTES } from '../services/imported-documents.service';
import { shadowRecorderService } from '../services/shadow-recorder.service';
import { shadowReportService } from '../services/shadow-report.service';
import { factSheetService } from '../services/factsheet.service';
import { intakeService, IntakeAnswered, IntakeError, IntakeUnavailableError, isAttachedFormatLabel, attachedFormatDocType } from '../services/intake.service';
import { FormatReadError } from '../services/format-reader.service';
import { AiUnavailableError } from '../lib/anthropic-client';
import { mapFormToEngine, isRoutable, LABEL_TO_ENGINE_DOC, LEGACY_FORM_BLOCKED } from '../lib/engine-field-map';
import { llmGenerationLimiter, perUserWriteLimit } from '../middleware/rateLimit';
import { env } from '../env';
import { logger } from '../logger';
import { createFormFiles, type LibraryForm } from '../services/format-files.service';
import { watchClient, type ClientWatch } from '../lib/client-watch';
import { backgroundDrafts, STOPPED, type DraftRun } from '../services/background-draft.service';
import type { StreamMeter } from '../services/draft-meter.service';
import { renderDraftBlocks } from '../lib/draft-blocks';

const ExtractFields = z.object({
  docType: z.string().min(1),
  brief: z.string().min(1).max(20_000),
  provider: z.enum(['xai', 'anthropic']).optional(),
  fields: z
    .array(
      z.object({
        key: z.string().min(1),
        label: z.string().min(1),
        type: z.enum(['text', 'textarea', 'select', 'date', 'number', 'currency']),
        options: z.array(z.string()).optional(),
        required: z.boolean().optional(),
      }),
    )
    .min(1)
    .max(200),
});

// One-input auto draft: the advocate gives ONLY a free-form brief (typed or
// dictated). The server triages the document type/forum/blocks, then runs the
// grounded pipeline. No doc type or field form required.
const AutoDraft = z.object({
  brief: z.string().min(1).max(40_000),
  provider: z.enum(['xai', 'anthropic']).optional(),
  docTypeOverride: z.string().min(1).max(120).optional(),
  // Advocate-corrected section set (offence-KB ids). When present the pipeline
  // SKIPS automatic classification and grounds the draft on exactly these
  // sections — this is how "add / remove / swap sections" is honoured.
  sectionsOverride: z.array(z.string().min(1)).max(30).optional(),
  // The advocate's own format text; the agent drafts into it (form only).
  templateFormat: z.string().max(60_000).optional(),
  // A client-made id for this run, so the Stop button can cancel it
  // (POST /drafting/cancel) instead of it carrying on in the background.
  runId: z.string().uuid().optional(),
});

// Grounded pipeline: reason -> BNS/BNSS sections -> draft. The advocate supplies
// a free-text brief; the orchestrator classifies KB-backed sections and drafts
// the requested blocks. Blocks/requiredFields come from the doc skeleton.
const PipelineDraft = z.object({
  docType: z.string().min(1),
  forum: z.string().min(1),
  brief: z.string().min(1).max(40_000),
  requiredFields: z.array(z.string()).max(100).optional(),
  blocks: z
    .array(
      z.object({
        block: z.string().min(1),
        instruction: z.string().min(1).max(2_000),
      }),
    )
    .min(1)
    .max(20),
  provider: z.enum(['xai', 'anthropic']).optional(),
  // Shadow mode (engine migration, Phase 1): when the client supplies the fact
  // sheet's matterId AND the engine-shaped inbound fields, the model draft is
  // ALSO run through the engine and the pair is recorded for the shadow report.
  // Both optional; absent -> no capture (never synthetic). User-visible output is
  // unchanged either way.
  shadowMatterId: z.string().uuid().optional(),
  shadowFields: z.record(z.string(), z.unknown()).optional(),
  // A client-made id for this run, so the Stop button can cancel it
  // (POST /drafting/cancel) instead of it carrying on in the background.
  runId: z.string().uuid().optional(),
});

const Generate = z.object({
  docType: z.string().min(1),
  language: z.enum(['EN', 'HI', 'TA']),
  tone: z.enum(['Professional', 'Firm', 'Urgent', 'Conciliatory']),
  fields: z.record(z.string(), z.string()),
  draftDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'draftDate must be YYYY-MM-DD')
    .optional(),
  // Optional per-request provider override. Falls back to env.llmProvider.
  provider: z.enum(['xai', 'anthropic']).optional(),
  // Case-notes context. When `caseId` is set and `includeNotes` is not
  // explicitly false, accessible notes are folded into the user message.
  caseId: z.string().uuid().optional(),
  includeNotes: z.boolean().optional(),
  noteIds: z.array(z.string().uuid()).max(50).optional(),
  // A client-made id for this run, so the Stop button can cancel it
  // (POST /drafting/cancel) instead of it carrying on in the background.
  runId: z.string().uuid().optional(),
});

export const draftingRouter: Router = Router();

/**
 * Code review item 24: the model finished, but the advocate's browser (or the
 * gateway in front of us) gave up first. A plain-text / pipeline draft is not
 * saved anywhere, so it is not charged: the caller returns without metering.
 * (If the client leaves while the response is being sent, the meter gives the
 * credits back: draftMeterService `client` option.)
 */
function deliveredTooLate(client: ClientWatch, route: string, userId: string): boolean {
  if (!client.gone()) return false;
  logger.info({ route, userId }, 'draft finished after the client left: not charged');
  return true;
}

/** Thrown inside withCredits so it refunds a turn the client never got. */
class ClientGoneError extends Error {}

/** A draft the advocate stopped (POST /drafting/cancel) while still connected. */
function sendStopped(res: Response, client: ClientWatch): void {
  if (!client.gone() && !res.headersSent) res.status(409).json({ error: 'The draft was stopped.', code: 'draft_cancelled' });
}

/** A whole-document draft that finished after the client left: saved in the
 *  background (and charged) when the run holds a background slot, else
 *  dropped uncharged as before. */
async function finishedAfterLeaving(
  run: DraftRun, route: string, userId: string,
  draft: () => Parameters<typeof backgroundDrafts.saveFinished>[0] | null,
): Promise<void> {
  const d = run.background && !run.stopped() ? draft() : null;
  if (d) await backgroundDrafts.saveFinished(d);
  else logger.info({ route, userId }, 'draft finished after the client left: not charged');
}

/** A pipeline's words as its foreground charge counts them (draftMeterService.record). */
const blockWords = (rec: Record<string, string>) => Object.values(rec).reduce((n, t) => n + countWords(t), 0);

interface StreamSession {
  client: ClientWatch;
  run: DraftRun;
  meter: StreamMeter;
  send: (event: string, data: unknown) => void;
}

/**
 * Feeds the model's chunks to the advocate. After a disconnect that took a
 * background slot it keeps generating without sending (the text is held for
 * the saved draft). Returns true when the model ran to the end; false when
 * the stream has to stop now: an explicit Stop, the background time limit,
 * or a disconnect with no free background slot.
 */
async function pumpDraft(chunks: AsyncIterable<string>, s: StreamSession): Promise<boolean> {
  const it = chunks[Symbol.asyncIterator]();
  let finished = false;
  try {
    for (;;) {
      const next = await backgroundDrafts.race(s.run, it.next());
      if (next === STOPPED || s.run.stopped()) return false;
      if (next.done) { finished = true; return true; }
      if (s.client.gone()) {
        if (!s.run.background) return false;
        s.meter.hold(next.value);
      } else {
        const out = s.meter.push(next.value);
        if (out) s.send('delta', { text: out });
      }
    }
  } finally {
    // Like leaving a for-await early: close the model stream.
    if (!finished) void Promise.resolve(it.return?.()).catch(() => undefined);
  }
}

/**
 * Ends a streamed draft. Still connected: charged in full and `done` sent (as
 * before). Gone with a background slot: saved, charged, the advocate told.
 * A background run past the time limit: dropped, not charged. A Stop or a
 * disconnect without a slot: the words already sent are charged (as before).
 */
async function endStream(
  ranToEnd: boolean, s: StreamSession, route: string, userId: string,
  draft: (text: string) => Parameters<typeof backgroundDrafts.saveFinished>[0],
  done: () => unknown,
): Promise<void> {
  if (ranToEnd && !s.client.gone() && !s.run.stopped()) {
    await s.meter.finish(s.send);
    s.send('done', done());
    return;
  }
  if (ranToEnd && s.run.background && !s.run.stopped()) {
    await backgroundDrafts.saveFinished(draft(s.meter.handOver()));
    return;
  }
  if (s.run.timedOut) { s.meter.handOver(); return; }
  if (s.run.cancelled) {
    logger.info({ route, userId }, 'draft stopped by the advocate: charged for the words already sent');
    s.send('cancelled', {});
  }
  await s.meter.abandon();
}

/**
 * Pull case-note context for a draft request, gated by the same shared/own-
 * private rules the notes routes use. Silent when caseId is missing, the
 * user has no firm, or includeNotes was explicitly toggled off.
 */
async function resolveNotesForDraft(
  body: z.infer<typeof Generate>,
  userId: string | undefined,
): Promise<NoteContextItem[]> {
  if (!body.caseId) return [];
  if (body.includeNotes === false) return [];
  if (!userId) return [];
  const firmId = await firmIdForUser(userId);
  if (!firmId) return [];
  return caseNotesService.contextForDrafting(
    body.caseId,
    { firmId, viewerUserId: userId },
    { ...(body.noteIds ? { noteIds: body.noteIds } : {}) },
  );
}

/**
 * Pull the authoritative case-record facts (court, CNR, stage, FIR particulars,
 * parties) for a draft request. Tenant-safe: casesService.get enforces the
 * firm_id match, so a caseId belonging to another firm resolves to null and no
 * facts leak. Returns null when there's no caseId, no firm, or the case isn't
 * found — the agent then simply drafts without a case-record block.
 */
async function resolveCaseFacts(
  body: z.infer<typeof Generate>,
  userId: string | undefined,
): Promise<CaseFacts | null> {
  if (!body.caseId || !userId) return null;
  const firmId = await firmIdForUser(userId);
  if (!firmId) return null;
  const c = await casesService.get(body.caseId, firmId);
  if (!c) return null;
  const facts: CaseFacts = {
    ...(c.title ? { title: c.title } : {}),
    ...(c.court ? { court: c.court } : {}),
    ...(c.cnr ? { cnr: c.cnr } : {}),
    ...(c.stage ? { stage: c.stage } : {}),
    ...(c.type ? { caseType: c.type } : {}),
    ...(c.client ? { client: c.client } : {}),
    ...(c.firNo ? { firNo: c.firNo } : {}),
    ...(c.firYear != null ? { firYear: c.firYear } : {}),
    ...(c.policeStCode != null ? { policeStation: String(c.policeStCode) } : {}),
    ...(c.firDetails ? { firDetails: c.firDetails } : {}),
    ...(c.next ? { nextHearing: c.next } : {}),
  };
  // Return null when literally nothing usable came back, so the renderer skips
  // the block entirely rather than emitting an empty heading.
  return Object.keys(facts).length > 0 ? facts : null;
}

draftingRouter.post('/generate', requireFeature('drafting.ai'), llmGenerationLimiter, async (req, res, next) => {
  const client = watchClient(res);
  let run: DraftRun | null = null;
  try {
    const parsed = Generate.parse(req.body);
    const { provider, caseId: _caseId, includeNotes: _inc, noteIds: _ids, runId, ...draftReq } = parsed;
    const userId = req.user?.id;
    if (!userId) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    run = backgroundDrafts.begin(userId, runId, client);
    const firmId = await firmIdForUser(userId);
    // At least one page of credit before the model runs (402 credits_exhausted).
      await creditService.assertAvailable({ firmId, userId }, await creditService.draftEstimate());
    const [notes, facts] = await Promise.all([
      resolveNotesForDraft(parsed, userId),
      resolveCaseFacts(parsed, userId),
    ]);
    // The model call is not aborted when the client leaves: the draft carries
    // on in the background (background-draft.service) unless it is stopped.
    const generated = await backgroundDrafts.race(run, draftingService.generate(draftReq, {
      provider,
      notes,
      facts,
      onUsage: (u) =>
        aiUsageService.recordAsync({
          firmId, userId, feature: 'drafting',
          provider: u.provider, model: u.model,
          tokensIn: u.tokensIn, tokensOut: u.tokensOut,
          cacheReadTokens: u.cacheRead, cacheWriteTokens: u.cacheWrite,
        }),
    }));
    // Stopped by the advocate, or past the background time limit: not charged.
    if (generated === STOPPED) { sendStopped(res, client); return; }
    const result = generated;
    // Charged only now that there is text (a throw or a timeout above charges
    // nothing). The advocate gone: saved in the background, or dropped.
    const r = run;
    if (r.stopped()) { sendStopped(res, client); return; }
    if (client.gone()) {
      await finishedAfterLeaving(r, '/generate', userId, () => ({
        ctx: { firmId, userId }, run: r, route: '/generate', docType: parsed.docType, text: result.text,
        language: parsed.language, tone: parsed.tone, fields: parsed.fields,
        ...(parsed.draftDate ? { draftDate: parsed.draftDate } : {}),
        ...(facts?.title ? { matter: facts.title } : {}),
        ...(facts && parsed.caseId ? { caseId: parsed.caseId } : {}),
        delivered: false,
      }));
      return;
    }
    // Pages beyond the balance are cut here and held for unlock.
    const metered = await draftMeterService.text({ firmId, userId }, result.text, { client });
    res.json({ ...result, text: metered.text, ...(metered.locked ? { locked: metered.locked } : {}) });
  } catch (err) {
    next(err);
  } finally {
    run?.end();
  }
});

draftingRouter.post('/generate/stream', requireFeature('drafting.ai'), llmGenerationLimiter, async (req, res, next) => {
  const client = watchClient(res);
  let run: DraftRun | null = null;
  try {
    const parsed = Generate.parse(req.body);
    const { provider, caseId: _caseId, includeNotes: _inc, noteIds: _ids, runId, ...draftReq } = parsed;
    const userId = req.user?.id;
    if (!userId) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    run = backgroundDrafts.begin(userId, runId, client);
    const firmId = await firmIdForUser(userId);
    // At least one page of credit before the model runs (402 credits_exhausted).
      await creditService.assertAvailable({ firmId, userId }, await creditService.draftEstimate());
    const [notes, facts] = await Promise.all([
      resolveNotesForDraft(parsed, userId),
      resolveCaseFacts(parsed, userId),
    ]);
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    // Nothing is written once the advocate has gone (a background draft).
    const send = (event: string, data: unknown) => {
      if (client.gone()) return;
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    // Charged once, at the end, with the advocate still connected; a draft
    // that finishes in the background is charged when it is saved. An error
    // charges nothing; a Stop pays for the words already sent. Watches the
    // response: req 'close' fires as soon as the body is read.
    const meter = await draftMeterService.stream({ firmId, userId }, { client });
    const session: StreamSession = { client, run, meter, send };
    const r = run;
    const saved = (text: string) => ({
      ctx: { firmId, userId }, run: r, route: '/generate/stream', docType: parsed.docType, text,
      language: parsed.language, tone: parsed.tone, fields: parsed.fields,
      ...(parsed.draftDate ? { draftDate: parsed.draftDate } : {}),
      ...(facts?.title ? { matter: facts.title } : {}),
      ...(facts && parsed.caseId ? { caseId: parsed.caseId } : {}),
      delivered: true,
    });
    const done = () => ({ generatedAt: new Date().toISOString(), notesUsed: notes.length });

    try {
      const ran = await pumpDraft(draftingService.generateStream(draftReq, {
        provider,
        notes,
        facts,
        onUsage: (u) =>
          aiUsageService.recordAsync({
            firmId, userId, feature: 'drafting',
            provider: u.provider, model: u.model,
            tokensIn: u.tokensIn, tokensOut: u.tokensOut,
          }),
      }), session);
      await endStream(ran, session, '/generate/stream', userId, saved, done);
    } catch (err) {
      // Log the raw error server-side, ship a generic message to the wire.
      // Provider errors (Anthropic / xAI) frequently embed prompt fragments,
      // model names, and request URLs in `err.message` — none of which
      // belongs in a client-visible SSE frame.
      logger.warn({ err }, 'drafting stream failed');
      send('error', { message: 'Drafting stream failed. Please retry.' });
    } finally {
      res.end();
    }
  } catch (err) {
    next(err);
  } finally {
    run?.end();
  }
});

// Grounded drafting agent: plan -> draft -> review -> refine. Streams the final
// document token-by-token exactly like /generate/stream (same `delta`/`done`/
// `error` events) plus a `stage` event on each pipeline transition so the UI
// can show progress. Falls back to single-shot streaming when no provider key
// is configured, so behaviour in a keyless dev env is unchanged.
draftingRouter.post('/agent/stream', requireFeature('drafting.ai'), llmGenerationLimiter, async (req, res, next) => {
  const client = watchClient(res);
  let run: DraftRun | null = null;
  try {
    const parsed = Generate.parse(req.body);
    const { provider, caseId: _caseId, includeNotes: _inc, noteIds: _ids, runId, ...draftReq } = parsed;
    const userId = req.user?.id;
    if (!userId) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    run = backgroundDrafts.begin(userId, runId, client);
    const firmId = await firmIdForUser(userId);
    // At least one page of credit before the model runs (402 credits_exhausted).
      await creditService.assertAvailable({ firmId, userId }, await creditService.draftEstimate());
    const [notes, facts] = await Promise.all([
      resolveNotesForDraft(parsed, userId),
      resolveCaseFacts(parsed, userId),
    ]);
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    // Nothing is written once the advocate has gone (a background draft).
    const send = (event: string, data: unknown) => {
      if (client.gone()) return;
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    // Charged as /generate/stream is (see there).
    const meter = await draftMeterService.stream({ firmId, userId }, { client });
    const session: StreamSession = { client, run, meter, send };
    const r = run;
    const saved = (text: string) => ({
      ctx: { firmId, userId }, run: r, route: '/agent/stream', docType: parsed.docType, text,
      language: parsed.language, tone: parsed.tone, fields: parsed.fields,
      ...(parsed.draftDate ? { draftDate: parsed.draftDate } : {}),
      ...(facts?.title ? { matter: facts.title } : {}),
      ...(facts && parsed.caseId ? { caseId: parsed.caseId } : {}),
      delivered: true,
    });
    const done = () => ({ generatedAt: new Date().toISOString(), notesUsed: notes.length });

    try {
      const iterator = draftAgentService.run(draftReq, {
        provider,
        notes,
        facts,
        onUsage: (u) =>
          aiUsageService.recordAsync({
            firmId, userId, feature: 'drafting',
            provider: u.provider, model: u.model,
            tokensIn: u.tokensIn, tokensOut: u.tokensOut,
          }),
        onStage: (evt) => {
          send('stage', evt);
        },
      });
      const ran = await pumpDraft(iterator, session);
      await endStream(ran, session, '/agent/stream', userId, saved, done);
    } catch (err) {
      if (err instanceof NoProviderError) {
        // No key configured — degrade to the deterministic single-shot path so
        // the dev experience is identical to /generate/stream.
        try {
          const ran = await pumpDraft(draftingService.generateStream(draftReq, { provider, notes, facts }), session);
          await endStream(ran, session, '/agent/stream', userId, saved, done);
        } catch (inner) {
          logger.warn({ err: inner }, 'drafting agent fallback failed');
          send('error', { message: 'Drafting failed. Please retry.' });
        }
      } else {
        logger.warn({ err }, 'drafting agent stream failed');
        send('error', { message: 'Drafting agent failed. Please retry.' });
      }
    } finally {
      res.end();
    }
  } catch (err) {
    next(err);
  } finally {
    run?.end();
  }
});

// One-input auto draft: brief (typed/dictated) -> TRIAGE (pick document) ->
// grounded pipeline. Returns the triage decision + the pipeline result so the
// UI can show "Detected: <doc> · <forum>" and let the advocate override.
draftingRouter.post('/auto', requireFeature('drafting.ai'), llmGenerationLimiter, async (req, res, next) => {
  const client = watchClient(res);
  let run: DraftRun | null = null;
  try {
    const parsed = AutoDraft.parse(req.body);
    const userId = req.user?.id;
    if (!userId) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    const r = (run = backgroundDrafts.begin(userId, parsed.runId, client));
    const firmId = await firmIdForUser(userId);
    await creditService.assertAvailable({ firmId, userId }, await creditService.draftEstimate());
    try {
      const generated = await backgroundDrafts.race(r, draftAutoService.run(
        {
          brief: parsed.brief,
          ...(parsed.provider ? { provider: parsed.provider } : {}),
          ...(parsed.docTypeOverride ? { docTypeOverride: parsed.docTypeOverride } : {}),
          ...(parsed.sectionsOverride ? { sectionsOverride: parsed.sectionsOverride } : {}),
          ...(parsed.templateFormat ? { templateFormat: parsed.templateFormat } : {}),
        },
        { firmId, userId },
      ));
      if (generated === STOPPED || r.stopped()) { sendStopped(res, client); return; }
      const result = generated;
      if (client.gone()) {
        // Saved only when there is a usable document: not a "confirm the
        // document type" answer, and not one the audit blocked from export.
        const p = result.pipeline;
        await finishedAfterLeaving(r, '/auto', userId, () => (p && !p.blocked && !result.needsConfirmation ? {
          ctx: { firmId, userId }, run: r, route: '/auto', docType: result.triage.docType || parsed.docTypeOverride || 'Draft',
          text: renderDraftBlocks(p.draft), words: blockWords(p.draft), delivered: false,
        } : null));
        return;
      }
      res.json({ ...result, pipeline: await draftMeterService.pipeline({ firmId, userId }, result.pipeline, { client }) });
    } catch (err) {
      throw err;
    }
  } catch (err) {
    next(err);
  } finally {
    run?.end();
  }
});

// Conversational drafting chat: the advocate talks in plain words. This routes
// intent (greeting / question / off-topic / ready-to-draft) and replies
// naturally. On ready_to_draft it hands the distilled brief to the SAME grounded
// auto-draft engine, so all legal content still comes from the pipeline — the
// chat layer never states law itself.
const ChatBody = z.object({
  message: z.string().min(1).max(8_000),
  history: z
    .array(z.object({
      role: z.enum(['advocate', 'assistant']),
      text: z.string().max(8_000),
    }))
    .max(40)
    .optional(),
  provider: z.enum(['xai', 'anthropic']).optional(),
});

draftingRouter.post('/chat', requireFeature('drafting.ai'), llmGenerationLimiter, async (req, res, next) => {
  const client = watchClient(res);
  try {
    const parsed = ChatBody.parse(req.body);
    const userId = req.user?.id;
    if (!userId) { res.status(401).json({ error: 'Unauthorized' }); return; }
    const firmId = await firmIdForUser(userId);

    const chat = await creditService.withCredits({ firmId, userId }, 'draft_chat', CREDIT_COSTS.draft_chat, async () => {
      const reply = await draftChatService.converse({
        message: parsed.message,
        history: parsed.history ?? [],
        ...(parsed.provider ? { provider: parsed.provider } : {}),
      });
      // The advocate left while the model ran: refund the chat turn too
      // (withCredits gives it back on a throw). Review item 24.
      if (client.gone()) throw new ClientGoneError();
      return reply;
    }).catch((err) => {
      if (err instanceof ClientGoneError) return null;
      throw err;
    });
    if (!chat) { logger.info({ route: '/chat', userId }, 'chat finished after the client left: not charged'); return; }

    // If the advocate is ready to draft, run the grounded engine now and return
    // the draft ALONGSIDE the chat reply, so the UI shows one assistant turn:
    // a natural line + the drafted document (or the clarifying questions).
    if (chat.intent === 'ready_to_draft' && chat.draftBrief) {
      try {
        const draft = await draftAutoService.run(
          { brief: chat.draftBrief, ...(parsed.provider ? { provider: parsed.provider } : {}) },
          { firmId, userId },
        );
        if (deliveredTooLate(client, '/chat', userId)) return;
        res.json({ intent: chat.intent, reply: chat.reply, draft: { ...draft, pipeline: await draftMeterService.pipeline({ firmId, userId }, draft.pipeline, { client }) } });
        return;
      } catch (err) {
        throw err;
      }
    }

    // Conversational turn only — no drafting.
    res.json({ intent: chat.intent, reply: chat.reply, draft: null });
  } catch (err) {
    next(err);
  }
});

// One-line redraft instruction on a finished draft. Returns PROPOSED paragraph
// edits plus guard warnings; nothing is applied until the advocate accepts in the
// UI. See draft-revise.service for the no-invented-facts rules.
const ReviseBody = z.object({
  docType: z.string().min(1).max(200),
  instruction: z.string().min(3).max(2_000),
  paragraphs: z.array(z.string().max(20_000)).min(1).max(MAX_REVISE_PARAGRAPHS),
  focus: z.object({ from: z.number().int().min(0), to: z.number().int().min(0) }).optional(),
  /** 'review' when the instruction is an AI-review fix (not trusted by the guard). */
  source: z.enum(['advocate', 'review']).optional(),
  provider: z.enum(['xai', 'anthropic']).optional(),
});

// The Stop button: a deliberate stop, unlike a lost connection, is not carried
// on in the background (a stream pays for the words already sent).
const CancelBody = z.object({ runId: z.string().uuid() });
draftingRouter.post('/cancel', (req, res) => {
  const parsed = CancelBody.safeParse(req.body);
  const userId = req.user?.id;
  if (!userId) { res.status(401).json({ error: 'Unauthorized' }); return; }
  if (!parsed.success) { res.status(400).json({ error: 'runId is required' }); return; }
  res.json({ cancelled: backgroundDrafts.cancel(userId, parsed.data.runId) });
});

// Drafts that finished in the background since the advocate left and that
// they have not opened yet (the drafting page's "finished while you were
// away" prompt). Opening or dismissing one marks its notification read.
draftingRouter.get('/away', async (req, res, next) => {
  try {
    const userId = req.user?.id;
    if (!userId) { res.status(401).json({ error: 'Unauthorized' }); return; }
    res.json({ items: await backgroundDrafts.away(userId) });
  } catch (err) {
    next(err);
  }
});

// What the caller's in-flight draft is doing ("Planning the grounds"), for the
// Draft screen's progress line. Cheap and unmetered: the screen polls it.
draftingRouter.get('/progress', (req, res) => {
  res.json(req.user?.id ? draftProgress.get(req.user.id) ?? { stage: null, label: null } : { stage: null, label: null });
});

// An exact edit ("change X to Y") makes no AI call, so it must not use up the hourly AI limit.
const reviseLimiter: RequestHandler = (req, res, next) => {
  const { instruction, paragraphs, source } = (req.body ?? {}) as { instruction?: unknown; paragraphs?: unknown; source?: unknown };
  const local = source !== 'review' && typeof instruction === 'string' && Array.isArray(paragraphs)
    && paragraphs.every((p) => typeof p === 'string') && localEdit(instruction, paragraphs as string[]);
  return local ? next() : llmGenerationLimiter(req, res, next);
};

draftingRouter.post('/revise', requireFeature('drafting.ai'), reviseLimiter, async (req, res, next) => {
  const client = watchClient(res);
  try {
    const parsed = ReviseBody.parse(req.body);
    if (parsed.paragraphs.reduce((n, p) => n + p.length, 0) > MAX_REVISE_CHARS) {
      res.status(413).json({ error: 'draft_too_long', code: 'draft_too_long' });
      return;
    }
    const userId = req.user?.id;
    if (!userId) { res.status(401).json({ error: 'Unauthorized' }); return; }
    const firmId = await firmIdForUser(userId);
    const { provider, focus, source, ...rest } = parsed;
    const result = await draftReviseService.revise(
      {
        ...rest,
        ...(provider ? { provider } : {}),
        ...(source ? { source } : {}),
        ...(focus && focus.from <= focus.to ? { focus } : {}),
      },
      { firmId, userId },
      { client },
    );
    res.json(result);
  } catch (err) {
    if (err instanceof ReviseUnavailableError) { res.status(503).json({ error: err.message, code: 'ai_unavailable' }); return; }
    next(err);
  }
});

// "Review this draft": a senior-counsel critique (findings with severity, the
// paragraph, the issue, an optional fix). Read-only — a fix is applied only via
// /revise with source:'review'. See draft-review.service for the no-invented-
// facts checks.
const ReviewBody = z.object({
  docType: z.string().min(1).max(200),
  paragraphs: z.array(z.string().max(20_000)).min(1).max(MAX_REVISE_PARAGRAPHS),
  provider: z.enum(['xai', 'anthropic']).optional(),
});

draftingRouter.post('/review', requireFeature('drafting.ai'), llmGenerationLimiter, async (req, res, next) => {
  const client = watchClient(res);
  try {
    const parsed = ReviewBody.parse(req.body);
    if (parsed.paragraphs.reduce((n, p) => n + p.length, 0) > MAX_REVISE_CHARS) {
      res.status(413).json({ error: 'draft_too_long', code: 'draft_too_long' });
      return;
    }
    const userId = req.user?.id;
    if (!userId) { res.status(401).json({ error: 'Unauthorized' }); return; }
    const firmId = await firmIdForUser(userId);
    const { provider, ...rest } = parsed;
    // 1 credit; given back on a throw, an unreadable or empty review, or the
    // advocate leaving before it arrives (not saved anywhere; review item 24).
    res.json(await creditService.withCredits({ firmId, userId }, 'check_missing', CREDIT_COSTS.check_missing,
      () => draftReviewService.review({ ...rest, ...(provider ? { provider } : {}) }, { firmId, userId }), {}, { client }));
  } catch (err) {
    if (err instanceof ReviewUnavailableError) { res.status(503).json({ error: err.message, code: 'ai_unavailable' }); return; }
    next(err);
  }
});

// "Ask this document". Session-only: /document/read turns the upload into page
// texts and returns them (nothing stored); the browser sends those pages back
// with each question to /document/ask. Reading is local (pdf-parse / tesseract /
// mammoth, no model) but OCR is heavy, so both have their own per-user limits —
// separate from llmGenerationLimiter so questions don't eat the drafting hour.
// /ask still checks the monthly AI quota like every model call.
const MAX_ASK_FILE_BYTES = 8 * 1024 * 1024; // same cap as intake attachments
const documentReadLimiter = perUserWriteLimit({ windowMs: 60 * 60 * 1000, limit: 20, name: 'document reads' });
const documentAskLimiter = perUserWriteLimit({ windowMs: 60 * 60 * 1000, limit: 60, name: 'document questions' });

const DocumentReadBody = z.object({
  file: z.object({
    fileName: z.string().min(1).max(400),
    mime: z.string().max(200),
    dataBase64: z.string().min(1).refine(
      (b) => Buffer.byteLength(b, 'base64') <= MAX_ASK_FILE_BYTES,
      `the file must be at most ${MAX_ASK_FILE_BYTES} bytes`,
    ),
  }),
});

draftingRouter.post('/document/read', requireFeature('drafting.ai'), documentReadLimiter, async (req, res, next) => {
  try {
    const parsed = DocumentReadBody.parse(req.body);
    res.json(await documentAskService.read(parsed.file));
  } catch (err) {
    if (err instanceof DocumentReadError) { res.status(422).json({ error: err.message, code: 'document_unreadable' }); return; }
    next(err);
  }
});

// "Open a document" / "Edit in DifAi" (import-edit-document): the advocate's own
// Word/PDF file in the editor. No model (engine / LibreOffice / pdf-parse), so
// drafting.basic and no credits; its own per-user limit because OCR is heavy.
const documentOpenLimiter = perUserWriteLimit({ windowMs: 60 * 60 * 1000, limit: 30, name: 'document opens' });
const DocumentOpenBody = z.union([
  z.object({ documentId: z.string().uuid() }),
  z.object({
    fileName: z.string().min(1).max(300),
    fileBase64: z.string().min(1).refine(
      (b) => Buffer.byteLength(b, 'base64') <= MAX_IMPORT_BYTES,
      { message: 'too_large' },
    ),
    matter: z.string().max(300).default(''),
    docType: z.string().trim().min(1).max(80).default('Other'),
  }),
]);
draftingRouter.post('/document/open', requireFeature('drafting.basic'), documentOpenLimiter, async (req, res, next) => {
  try {
    const parsed = DocumentOpenBody.safeParse(req.body);
    if (!parsed.success) {
      const tooLarge = parsed.error.issues.some((i) => i.message === 'too_large');
      res.status(tooLarge ? 413 : 400).json({ error: tooLarge ? 'too_large' : 'validation' });
      return;
    }
    const userId = req.user!.id;
    const ctx = { userId, firmId: await firmIdForUser(userId) };
    const b = parsed.data;
    res.json('documentId' in b
      ? await importedDocumentsService.openDocument(b.documentId, ctx)
      : await importedDocumentsService.openUpload(b, ctx));
  } catch (err) {
    if (err instanceof ImportError) { res.status(err.status).json({ error: err.code }); return; }
    if (err instanceof EngineDisabledError || err instanceof EngineError) {
      res.status(503).json({ error: 'engine_unavailable' });
      return;
    }
    next(err);
  }
});

const DocumentAskBody = z.object({
  fileName: z.string().min(1).max(400),
  pages: z
    .array(z.object({ page: z.number().int().min(1).nullable(), text: z.string().max(MAX_DOC_CHARS) }))
    .min(1)
    .max(MAX_ASK_PAGES),
  question: z.string().min(2).max(2_000),
  history: z
    .array(z.object({ question: z.string().max(2_000), answer: z.string().max(4_000) }))
    .max(10)
    .optional(),
  provider: z.enum(['xai', 'anthropic']).optional(),
});

draftingRouter.post('/document/ask', requireFeature('drafting.ai'), documentAskLimiter, async (req, res, next) => {
  const client = watchClient(res);
  try {
    const parsed = DocumentAskBody.parse(req.body);
    if (parsed.pages.reduce((n, p) => n + p.text.length, 0) > MAX_DOC_CHARS + 10_000) {
      res.status(413).json({ error: 'document_too_long', code: 'document_too_long' });
      return;
    }
    const userId = req.user?.id;
    if (!userId) { res.status(401).json({ error: 'Unauthorized' }); return; }
    const firmId = await firmIdForUser(userId);
    const { provider, history, ...rest } = parsed;
    // ½ credit; given back on a throw, an unreadable answer, or the advocate
    // leaving before it arrives (session-only, nothing saved; review item 24).
    const result = await creditService.withCredits({ firmId, userId }, 'document_ask', CREDIT_COSTS.document_ask, () => documentAskService.ask(
      { ...rest, ...(history ? { history } : {}), ...(provider ? { provider } : {}) },
      { firmId, userId },
    ), {}, { client });
    res.json(result);
  } catch (err) {
    if (err instanceof AskUnavailableError) { res.status(503).json({ error: err.message, code: 'ai_unavailable' }); return; }
    next(err);
  }
});

// Grounded four-stage pipeline: EXTRACT -> CLASSIFY (KB-grounded BNS/BNSS
// sections) -> DRAFT -> VERIFY. Returns a structured review result (sections,
// drafted blocks, audit verdict) rather than a finished filing — the client
// renders a review screen and only lets the advocate export when not `blocked`.
// The orchestrator handles quota internally and never throws on AI failure.
draftingRouter.post('/pipeline', requireFeature('drafting.ai'), llmGenerationLimiter, async (req, res, next) => {
  const client = watchClient(res);
  let run: DraftRun | null = null;
  try {
    const parsed = PipelineDraft.parse(req.body);
    const userId = req.user?.id;
    if (!userId) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    const r = (run = backgroundDrafts.begin(userId, parsed.runId, client));
    const firmId = await firmIdForUser(userId);
    try {
      const generated = await backgroundDrafts.race(r, draftingOrchestratorService.run(
        {
          docType: parsed.docType,
          forum: parsed.forum,
          brief: parsed.brief,
          requiredFields: parsed.requiredFields ?? [],
          blocks: parsed.blocks,
          ...(parsed.provider ? { provider: parsed.provider } : {}),
        },
        { firmId, userId },
      ));
      if (generated === STOPPED || r.stopped()) { sendStopped(res, client); return; }
      const result = generated;
      // Respond to the advocate FIRST — the model result is what they see; shadow
      // capture is a fire-and-forget background step that never blocks or throws.
      // Drafted pages beyond the balance are cut (shadow capture keeps the full result).
      // The advocate already left: saved in the background (not when the
      // audit blocked it from export), else not charged nor sent. The shadow
      // capture below still runs, as before.
      if (client.gone()) {
        await finishedAfterLeaving(r, '/pipeline', userId, () => (!result.blocked ? {
          ctx: { firmId, userId }, run: r, route: '/pipeline', docType: parsed.docType,
          text: renderDraftBlocks(result.draft), words: blockWords(result.draft), delivered: false,
        } : null));
      } else {
        res.json(await draftMeterService.pipeline({ firmId, userId }, result, { client }));
      }
      if (parsed.shadowMatterId && parsed.shadowFields && engineClient.enabled) {
        void shadowRecorderService
          .capture({
            docType: parsed.docType,
            matterId: parsed.shadowMatterId,
            firmId,
            capturedBy: userId,
            fields: parsed.shadowFields,
            model: result,
          })
          .catch((err) => logger.warn({ err }, 'shadow capture failed (non-fatal)'));
      }
    } catch (err) {
      throw err;
    }
  } catch (err) {
    next(err);
  } finally {
    run?.end();
  }
});

// Extract structured field values from a free-form brief (dictated or typed) so
// the drafting form can be pre-filled and the gaps surfaced for completion. The
// client supplies the target doc type's field spec (the schema lives web-side).
draftingRouter.post('/extract-fields', requireFeature('drafting.ai'), llmGenerationLimiter, async (req, res, next) => {
  const client = watchClient(res);
  try {
    const parsed = ExtractFields.parse(req.body);
    const userId = req.user?.id;
    if (!userId) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    const firmId = await firmIdForUser(userId);
    res.json(await draftExtractService.extractFields(parsed, { firmId, userId }, { client }));
  } catch (err) {
    next(err);
  }
});

// ---- Offence-KB search: lets the advocate ADD / SWAP sections by hand -------
// The agent classifies KB-grounded sections automatically, but counsel must be
// able to correct them. This endpoint searches the offence knowledge base by
// plain words ("cheating", "grievous hurt") or a section number ("318") and
// returns candidate sections the UI renders as add-able chips. Read-only, no
// LLM, no quota — just the deterministic KB index.
// Shadow report: the classified engine-vs-model divergences from REAL recorded
// pairs (engine migration, Phase 1). Read-only, no LLM. Reports only on captured
// traffic — with zero pairs it says so rather than inventing any.
draftingRouter.get('/shadow-report/:docType', requireFeature('drafting.ai'), async (req, res, next) => {
  try {
    const raw = req.params.docType;
    const docType = Array.isArray(raw) ? raw[0] ?? '' : raw ?? '';
    if (!docType) {
      res.status(400).json({ error: 'docType is required' });
      return;
    }
    const report = await shadowReportService.build(docType);
    res.json(report);
  } catch (err) {
    next(err);
  }
});

draftingRouter.get('/kb/search', requireFeature('drafting.ai'), async (req, res, next) => {
  try {
    const q = typeof req.query['q'] === 'string' ? req.query['q'].trim() : '';
    if (!q) {
      res.json({ items: [] });
      return;
    }
    const hits = offenceKbService.search(q, { limit: 8 });
    const items = hits.map((h) => ({
      id: h.entry.id,
      citation: `${h.entry.law} ${h.entry.section}`,
      offenceName: h.entry.offenceName,
      law: h.entry.law,
      section: h.entry.section,
      sectionTitle: h.entry.sectionTitle,
      verified: h.entry.verification === 'verified',
      status: h.entry.verification,
    }));
    res.json({ items });
  } catch (err) {
    next(err);
  }
});

// =============================================================================
// ENGINE-ROUTED PATH (Phase 2, flagged). s.138 notice leads.
//
// This path calls ONLY the drafting engine — never the model orchestrator. For
// s.138 (no narrative slots) the model is out of the loop entirely: no EXTRACT,
// no CLASSIFY, no DRAFT, no VERIFY, no LLM. The engine validates (422), refuses
// (200 outcome:refused), or generates (200 with blocks + banner + docx).
//
// The flag is an email allowlist (env ENGINE_ROUTING_ALLOWLIST). When the caller
// is not allowlisted, or the engine is not configured, or the doc type has no
// field map, these endpoints report the path as unavailable and the frontend
// keeps using the existing model pipeline.
// =============================================================================

// KNOWN LATENT BREAK — read before widening the allowlist. The engine's
// `affidavit` doc type now REQUIRES matter_type + affidavit_kind (and, when
// matter_type == "s138", the cheque/dishonour fields). The web Draft form
// (doc-schemas.ts) does not yet collect matter_type/affidavit_kind, and the
// affidavit path is passthrough, so an engine-routed affidavit draft will 422
// until doc-schemas.ts gains those inputs. This is inert while the allowlist is
// empty (the default); do NOT enable engine routing for a user who will draft
// affidavits until the web form is updated. See engine-doc-contract.json for the
// current required-field contract.
function engineRoutingAllowed(email: string | undefined): boolean {
  if (!engineClient.enabled) return false;
  if (!email) return false;
  // Dev-only escape hatch: any logged-in user (still requires the engine to be
  // configured and an authenticated email). Force-off in production via env.
  if (env.engineRoutingAllowAll) return true;
  // Deliberate production-wide open (not NODE_ENV-gated) — every current AND
  // future account, not just an enumerated allowlist.
  if (env.engineRoutingOpenProd) return true;
  return env.engineRoutingAllowlist.has(email.toLowerCase());
}

// The live engine's served doc types, cached briefly so /engine/status (hit on
// every Draft page load) doesn't round-trip the engine each time.
let servedCache: { at: number; value: Set<string> | null } | null = null;
const SERVED_TTL_MS = 60_000;
async function servedDocTypesCached(): Promise<Set<string> | null> {
  if (servedCache && Date.now() - servedCache.at < SERVED_TTL_MS) return servedCache.value;
  const value = engineClient.enabled ? await engineClient.servedDocTypes() : null;
  servedCache = { at: Date.now(), value };
  return value;
}

const EngineDraftBody = z.object({
  /** Draft-page document label, e.g. "Notice u/s 138 NI Act". */
  docLabel: z.string().min(1),
  /** The fact sheet's matter id (the engine keys sign-off on its current version). */
  matterId: z.string().uuid(),
  /** The Draft-page FORM fields (form vocabulary; mapped to the engine here). */
  form: z.record(z.string(), z.unknown()),
  /** Fields the form doesn't collect yet (advocate enrolment, dates, dispatch). */
  extra: z.record(z.string(), z.unknown()).optional(),
});

// Tell the client whether the engine-routed path is available for this user +
// document. Drives whether the frontend shows the engine panel or the model UI.
draftingRouter.get('/engine/status', requireFeature('drafting.ai'), async (req, res, next) => {
  try {
    const email = req.user?.email;
    const allowed = engineRoutingAllowed(email);
    // Only list what the LIVE engine serves: an imported format awaiting approval
    // is hidden by the production engine, so it must not appear here either. If
    // the engine can't be reached, fall back to the static list (as before).
    const served = await servedDocTypesCached();
    const routableLabels = Object.keys(LABEL_TO_ENGINE_DOC).filter((l) => {
      const docType = LABEL_TO_ENGINE_DOC[l]!;
      return isRoutable(docType) && (served === null || served.has(docType));
    });
    // The firm's own approved formats (uploaded on the Draft page).
    const firmFormats = (await firmFormatsService.list(await firmIdForUser(req.user?.id), { approvedOnly: true }))
      .map((f) => ({ id: f.id, label: f.label, title: f.title }));
    const labels = [...routableLabels, ...firmFormats.map((f) => f.label)];
    res.json({
      enabled: allowed,
      // Documents the CURRENT user can draft through the engine right now (empty
      // until the allowlist flag is on for them).
      docLabels: allowed ? labels : [],
      // The full engine format catalogue, INDEPENDENT of the per-user flag, so
      // surfaces like "My formats" can bind a saved house-style format to a real
      // engine document even before engine routing is switched on for the user.
      formats: labels,
      firmFormats,
    });
  } catch (err) {
    next(err);
  }
});

// The FORMS LIBRARY (Draft page "Formats"): the LAWE forms, each mapped to the
// Draft-page label that drafts it here (+ the variant preset) and a link to the
// original on lawe.co.in. DifAi never re-hosts LAWE's own files. Cached
// briefly — it only changes on an engine deploy.
let laweCache: { at: number; value: unknown[] } | null = null;
async function laweForms(): Promise<LibraryForm[]> {
  if (!laweCache || Date.now() - laweCache.at > 10 * 60_000) {
    const forms = engineClient.enabled ? await engineClient.laweCatalog() : [];
    const labelFor = new Map(Object.entries(LABEL_TO_ENGINE_DOC).map(([label, dt]) => [dt, label]));
    const value = forms
      .map((f) => ({
        id: f.id, title: f.title, group: f.group, url: f.url,
        docLabel: labelFor.get(f.doc_type) ?? null, preset: f.preset ?? {},
      }))
      .filter((f) => f.docLabel !== null);
    laweCache = { at: Date.now(), value };
  }
  return laweCache.value as LibraryForm[];
}

draftingRouter.get('/engine/library', requireFeature('drafting.ai'), async (_req, res, next) => {
  try {
    res.json({ lawe: await laweForms(), laweSource: 'https://www.lawe.co.in/lawe-downloads.html' });
  } catch (err) {
    if (err instanceof EngineDisabledError) { res.json({ lawe: [], laweSource: null }); return; }
    next(err);
  }
});

// court-mode-reference: a library form as ready Word + PDF files, built and
// converted once and shared by every user, so phones keep every format offline.
const formFiles = createFormFiles({
  forms: laweForms,
  blank: async (f) => {
    const docType = f.docLabel ? LABEL_TO_ENGINE_DOC[f.docLabel] : undefined;
    if (!docType) return null;
    const out = await engineClient.blank({ docType, ...(f.preset ? { preset: f.preset } : {}) });
    return 'needsFacts' in out ? null : out.docxBase64;
  },
  toPdf: async (docx) => (await import('../services/document-render.service')).documentRenderService.convertBase64ToPdf(docx),
});
draftingRouter.get('/engine/library/:id/files', requireFeature('drafting.ai'), async (req, res, next) => {
  try {
    const files = await formFiles(String(req.params['id'] ?? ''));
    if (files === undefined) { res.status(404).json({ error: 'form_not_found' }); return; }
    if (files === null) { res.status(409).json({ error: 'needs_facts' }); return; }
    res.setHeader('Cache-Control', 'private, max-age=86400');
    res.json(files);
  } catch (err) {
    if (err instanceof EngineDisabledError) { res.status(503).json({ error: 'engine_unavailable' }); return; }
    next(err);
  }
});

// A format as a BLANK, editable Word form (Draft page "Download blank").
// 409 needs_facts when the format's legal checks need real facts to render.
const BlankBody = z.object({
  docLabel: z.string().min(1),
  preset: z.record(z.string(), z.string().max(200)).optional(),
});
draftingRouter.post('/engine/blank', requireFeature('drafting.ai'), async (req, res, next) => {
  try {
    const parsed = BlankBody.parse(req.body);
    let docType = LABEL_TO_ENGINE_DOC[parsed.docLabel];
    let spec: unknown;
    if (!docType && isFirmFormatLabel(parsed.docLabel)) {
      const firm = await firmFormatsService.getByLabel(await firmIdForUser(req.user?.id), parsed.docLabel);
      if (firm) { docType = firm.docType; spec = firm.spec; }
    }
    if (!docType) { res.status(404).json({ error: 'doc_not_routable' }); return; }
    const out = await engineClient.blank({
      docType, ...(spec !== undefined ? { spec } : {}), ...(parsed.preset ? { preset: parsed.preset } : {}),
    });
    if ('needsFacts' in out) {
      res.status(409).json({ error: 'needs_facts', message: out.needsFacts });
      return;
    }
    res.json({ docxBase64: out.docxBase64, blocks: out.blocks, fileName: `${parsed.docLabel} (blank)` });
  } catch (err) {
    if (err instanceof EngineDisabledError) { res.status(503).json({ error: 'engine_unavailable' }); return; }
    next(err);
  }
});

// Download after HAND EDITS: write the edited paragraphs back into the engine
// .docx (or the advocate's own imported .docx) so the Word/PDF keeps its layout,
// paragraphs added/removed included. {matched:false} when it can't be mapped (the
// client then uses its generic export). No model, so drafting.basic (Munshi too).
const ApplyEditsBody = z.object({
  docxBase64: z.string().min(1).max(20_000_000),
  paragraphs: z.array(z.string().max(20_000)).max(5_000),
});
draftingRouter.post('/engine/apply-edits', requireFeature('drafting.basic'), async (req, res, next) => {
  try {
    const parsed = ApplyEditsBody.parse(req.body);
    const docx = await engineClient.applyEdits(parsed.docxBase64, parsed.paragraphs);
    res.json(docx ? { matched: true, docxBase64: docx } : { matched: false });
  } catch (err) {
    if (err instanceof EngineDisabledError) { res.status(503).json({ error: 'engine_unavailable' }); return; }
    next(err);
  }
});

// Replace engine-block lines [start, end] of an engine .docx with new paragraphs —
// how an accepted Redraft reaches the filing copy (paragraphs added or removed
// included), so the preview PDF and downloads keep the court layout.
const SpliceLinesBody = z.object({
  docxBase64: z.string().min(1).max(20_000_000),
  start: z.number().int().min(0),
  end: z.number().int().min(0),
  paragraphs: z.array(z.string().max(20_000)).min(1).max(5_000),
});
draftingRouter.post('/engine/splice-lines', requireFeature('drafting.ai'), async (req, res, next) => {
  try {
    const p = SpliceLinesBody.parse(req.body);
    const spliced = await engineClient.spliceLines(p.docxBase64, p.start, p.end, p.paragraphs);
    res.json(spliced ? { matched: true, docxBase64: spliced.docxBase64, blocks: spliced.blocks } : { matched: false });
  } catch (err) {
    if (err instanceof EngineDisabledError) { res.status(503).json({ error: 'engine_unavailable' }); return; }
    next(err);
  }
});

// Ensure a fact sheet exists for this draft and return its matterId. The Draft
// page has no fact sheet of its own yet; this creates one (version 1) from the
// current form so the engine has a versioned matter to key sign-off on. If a
// matterId is supplied, the form is committed as a NEW version (immutable revise),
// which is exactly what makes a prior sign-off go stale when the facts change.
const EnsureMatterBody = z.object({
  matterId: z.string().uuid().optional(),
  facts: z.record(z.string(), z.unknown()),
});

draftingRouter.post('/engine/ensure-matter', requireFeature('drafting.ai'), async (req, res, next) => {
  try {
    const parsed = EnsureMatterBody.parse(req.body);
    if (!engineRoutingAllowed(req.user?.email)) {
      res.status(403).json({ error: 'engine_routing_not_enabled' });
      return;
    }
    const userId = req.user!.id;
    const firmId = await firmIdForUser(userId);
    const ctx = { firmId, userId };
    const sheet = parsed.matterId
      ? await factSheetService.revise(parsed.matterId, parsed.facts, ctx)
      : await factSheetService.create(parsed.facts, ctx);
    res.json({ matterId: sheet.matterId, version: sheet.version });
  } catch (err) {
    next(err);
  }
});

// Draft through the ENGINE. No model call anywhere on this path.
draftingRouter.post('/engine/draft', requireFeature('drafting.ai'), async (req, res, next) => {
  try {
    const parsed = EngineDraftBody.parse(req.body);
    if (!engineRoutingAllowed(req.user?.email)) {
      res.status(403).json({ error: 'engine_routing_not_enabled' });
      return;
    }
    const docType = LABEL_TO_ENGINE_DOC[parsed.docLabel];
    if (!docType || !isRoutable(docType) || LEGACY_FORM_BLOCKED.has(docType)) {
      res.status(404).json({ error: 'doc_not_routable', docLabel: parsed.docLabel });
      return;
    }

    // FORM -> ENGINE fields. No LLM extraction: a field the form lacks is simply
    // absent, and the engine returns a 422 "required" the advocate completes.
    const { fields } = mapFormToEngine(docType, parsed.form, parsed.extra ?? {});

    try {
      // render:true so we get blocks + the .docx; the engine resolves the review
      // banner from sign-off state. Version comes from the fact sheet inside the
      // client — the caller never supplies one.
      const result = await engineClient.draft(docType, parsed.matterId, fields, {
        render: true,
      });

      // A refusal is a legal finding the client renders conversationally (200, no
      // render). Only a generated doc gets rendered to a filing artifact.
      if (result.outcome === 'refused') {
        res.json(result);
        return;
      }

      // SINGLE RENDERING PATH: the engine's .docx becomes the filing artifact. We do
      // NOT return docx_base64 to the client (it must never re-render its own copy).
      // Instead we create a draft_renders row and enqueue the LibreOffice conversion
      // as a background job; the client polls GET /engine/render/:id for the PDF/.docx.
      const { documentRenderService } = await import('../services/document-render.service');
      const { jobs } = await import('../services/jobs.service');
      const firmId = await firmIdForUser(req.user?.id);
      const current = await factSheetService.getCurrent(parsed.matterId);
      const factSheetVersion = current?.version ?? 1;

      const { docxBase64, ...clientResult } = result;
      let renderId: string | null = null;
      let renderStatus: 'pending' | 'ready' | 'failed' | 'unavailable' = 'unavailable';

      if (docxBase64) {
        const renderReq = {
          matterId: parsed.matterId,
          factSheetVersion,
          firmId,
          docType,
          docxBase64,
          templateId: result.templateId,
          templateVersion: result.templateVersion,
        };
        const row = await documentRenderService.ensurePending(renderReq);
        renderId = row.id;
        renderStatus = row.renderStatus;
        // Enqueue conversion. In memory mode this runs inline (jobs.service fallback),
        // so dev without pg-boss still produces the PDF before the response returns.
        await jobs.enqueue('document.render', renderReq, {
          singletonKey: `${parsed.matterId}:${factSheetVersion}`,
        });
      }

      // Return blocks/signals (display metadata) + a handle to the render, never the
      // raw .docx bytes.
      res.json({ ...clientResult, renderId, renderStatus });
    } catch (err) {
      if (err instanceof EngineValidationError) {
        // 422: incomplete/malformed FORM — a different channel from a refusal.
        res.status(422).json({ error: 'validation', issues: err.issues });
        return;
      }
      if (err instanceof EngineDisabledError) {
        res.status(503).json({ error: 'engine_unavailable' });
        return;
      }
      throw err;
    }
  } catch (err) {
    next(err);
  }
});

// Poll a render's status and, when ready, get short-lived presigned URLs for the
// filing artifacts. AUTHORISATION: the render is scoped to the requesting user's firm
// — a render whose firm_id does not match the caller's firm returns 404 (not 403, so
// we don't leak the existence of another firm's render). These are privileged client
// documents; the presigned URLs expire in 15 minutes.
draftingRouter.get('/engine/render/:id', requireFeature('drafting.ai'), async (req, res, next) => {
  try {
    if (!engineRoutingAllowed(req.user?.email)) {
      res.status(403).json({ error: 'engine_routing_not_enabled' });
      return;
    }
    const id = z.string().uuid().safeParse(req.params.id);
    if (!id.success) {
      res.status(400).json({ error: 'bad_render_id' });
      return;
    }
    const { documentRenderService } = await import('../services/document-render.service');
    const firmId = await firmIdForUser(req.user?.id);
    const render = await documentRenderService.getForFirm(id.data, firmId);
    if (!render) {
      // Not found OR belongs to another firm — same response either way.
      res.status(404).json({ error: 'render_not_found' });
      return;
    }
    const body: Record<string, unknown> = {
      id: render.id,
      renderStatus: render.renderStatus,
      docType: render.docType,
      templateId: render.templateId,
      templateVersion: render.templateVersion,
      sofficeVersion: render.sofficeVersion,
    };
    if (render.renderStatus === 'ready') {
      const urls = await documentRenderService.presignArtifacts(render);
      body.pdfUrl = urls.pdfUrl;
      body.docxUrl = urls.docxUrl;
      body.expiresAt = urls.expiresAt;
    } else if (render.renderStatus === 'failed') {
      body.error = render.errorDetail;
    }
    res.json(body);
  } catch (err) {
    next(err);
  }
});

// Sign a rendered engine document final (records reviewer/date/version; the banner
// then clears). 409 when a narrative slot is unfilled (n/a for s.138).
const EngineSignOffBody = z.object({
  docLabel: z.string().min(1),
  matterId: z.string().uuid(),
  signedOn: z.string().min(1),
  context: z.record(z.string(), z.unknown()),
});

draftingRouter.post('/engine/sign-off', requireFeature('drafting.ai'), async (req, res, next) => {
  try {
    const parsed = EngineSignOffBody.parse(req.body);
    if (!engineRoutingAllowed(req.user?.email)) {
      res.status(403).json({ error: 'engine_routing_not_enabled' });
      return;
    }
    let docType = LABEL_TO_ENGINE_DOC[parsed.docLabel];
    if (!docType && isFirmFormatLabel(parsed.docLabel)) {
      const firm = await firmFormatsService.getByLabel(await firmIdForUser(req.user?.id), parsed.docLabel);
      docType = firm?.docType;
    }
    if (!docType && isAttachedFormatLabel(parsed.docLabel)) {
      // Same doc type the intake drafted it under (see intake resolveDoc).
      docType = attachedFormatDocType(parsed.matterId);
    }
    if (!docType) {
      res.status(404).json({ error: 'doc_not_routable' });
      return;
    }
    try {
      const out = await engineClient.signOff({
        docType,
        matterId: parsed.matterId,
        reviewer: req.user!.email,      // the advocate signing off, from their session
        signedOn: parsed.signedOn,
        context: parsed.context,
      });
      res.json({ outcome: 'signed_off', version: out.version });
    } catch (err) {
      if (err instanceof EngineSignoffConflict) {
        res.status(409).json({ error: 'signoff_refused', message: err.message });
        return;
      }
      if (err instanceof EngineValidationError) {
        res.status(422).json({ error: 'validation', issues: err.issues });
        return;
      }
      throw err;
    }
  } catch (err) {
    next(err);
  }
});

// =============================================================================
// CONVERSATIONAL INTAKE (engine-driven, model-phrased). See
// docs/conversational-intake-plan.md. The advocate narrates the matter; the
// MODEL extracts prose into fields and phrases the engine's questions; the
// ENGINE decides which fields are required and whether the matter is sound.
//
// This path DOES call the LLM (extractor + phraser) — deliberately, unlike the
// form draft path. It is fenced into intake.service + intake-llm.service, which
// never import the drafting orchestrator/agent (a static test enforces that).
// Gated by the SAME engine-routing allowlist as the form path.
// =============================================================================

// The opening `message` carries the CASE CONTEXT (preamble + the extracted text of
// every document on the matter), so it grows with the number/size of case
// documents — a matter with several affidavits easily exceeds 20k chars. The cap
// exists only to bound abuse; the extractor truncates its own view internally
// (MAX_TRANSCRIPT_CHARS), so a generous 200k ceiling is safe and stops a legit
// multi-document case from being rejected at the door with a 400.
const CASE_CONTEXT_MAX = 200_000;

const IntakeStart = z.object({
  docLabel: z.string().min(1),
  message: z.string().min(1).max(CASE_CONTEXT_MAX),
  provider: z.enum(['xai', 'anthropic']).optional(),
  /** Variant pre-selected from the forms library (e.g. a LAWE "Property" form =
   *  Court Warrant with kind=possession). Seeds the form; the facts still win. */
  preset: z.record(z.string(), z.string().max(200)).optional(),
});

const IntakeReply = z.object({
  matterId: z.string().uuid(),
  docLabel: z.string().min(1),
  message: z.string().min(1).max(CASE_CONTEXT_MAX),
  provider: z.enum(['xai', 'anthropic']).optional(),
});

// DRAFT NOW (DraftBot-style): draft the WHOLE document from what's on record,
// filling genuinely-missing required fields with clearly-marked [placeholders]
// instead of running a question loop. Hard-stops (refusals) still block.
/** Every intake response: translated into the draft language (the one asked for,
 *  else the one saved for the matter), then metered. features/regional-languages.md */
async function finishIntake(ctx: { firmId: string | null; userId: string | null }, state: IntakeState, requested?: DraftLang): Promise<IntakeState> {
  const lang = state.status === 'generated' && state.matterId && ctx.userId
    ? await intakeService.draftLanguage(state.matterId, { firmId: ctx.firmId, userId: ctx.userId }, requested)
    : requested;
  return draftMeterService.intake(ctx, await draftTranslateService.intake(ctx, state, lang as DraftLang | null));
}

const IntakeDraftNow = z.object({
  matterId: z.string().uuid(),
  docLabel: z.string().min(1),
  // Draft language (features/regional-languages.md). Drafted in English, translated last.
  language: z.enum(DRAFT_LANG_CODES).optional(),
});

const IntakeEdit = z.object({
  matterId: z.string().uuid(),
  docLabel: z.string().min(1),
  edits: z.record(z.string(), z.string()).refine((e) => Object.keys(e).length > 0, 'no edits'),
  /** Live "Missing details" panel: save the edits, then re-draft at once with
   *  [placeholders] for whatever is still missing (no questions asked). */
  draftNow: z.boolean().optional(),
  /** false (with draftNow) = typing in the live panel: engine re-draft only, no model call. */
  compose: z.boolean().optional(),
  language: z.enum(DRAFT_LANG_CODES).optional(),
});
/** An engine-only live edit makes no model call (see intakeService.edit). */
export const isEngineOnlyEdit = (body: unknown): boolean => {
  const b = body as { compose?: unknown; draftNow?: unknown } | null | undefined;
  return b?.compose === false && b?.draftNow === true;
};

const IntakeLoad = z.object({
  matterId: z.string().uuid(),
  docLabel: z.string().min(1),
});

// Attachments are session-only: read to extract facts, then discarded (nothing
// persisted). Capped in size/count so a big upload can't blow the request body.
const MAX_ATTACH_BYTES = 8 * 1024 * 1024; // 8 MB per file (base64-decoded)
const IntakeAttach = z.object({
  matterId: z.string().uuid(),
  docLabel: z.string().min(1),
  caption: z.string().max(20_000).optional(),
  files: z
    .array(
      z.object({
        fileName: z.string().min(1).max(400),
        mime: z.string().max(200),
        dataBase64: z.string().min(1).refine(
          (b) => Buffer.byteLength(b, 'base64') <= MAX_ATTACH_BYTES,
          `each file must be at most ${MAX_ATTACH_BYTES} bytes`,
        ),
      }),
    )
    .min(1)
    .max(8),
});

// "Draft in this format": a format file attached in the chat plus the opening brief.
const IntakeStartFormat = z.object({
  message: z.string().min(1).max(CASE_CONTEXT_MAX),
  format: z.object({
    fileName: z.string().min(1).max(400),
    mime: z.string().max(200),
    dataBase64: z.string().min(1).refine(
      (b) => Buffer.byteLength(b, 'base64') <= MAX_ATTACH_BYTES,
      `the format file must be at most ${MAX_ATTACH_BYTES} bytes`,
    ),
  }),
  provider: z.enum(['xai', 'anthropic']).optional(),
  /** Also save it to the firm's formats, so later drafts need no reading. */
  save: z.boolean().optional(),
});

/** Shared guard + quota + ctx resolution for the intake endpoints. Returns the
 *  run context, or writes an error response and returns null. */
async function intakeSetup(
  req: Request,
  res: Response,
  docLabel: string,
  usesLlm: boolean,
): Promise<{ firmId: string | null; userId: string } | null> {
  if (!engineRoutingAllowed(req.user?.email)) {
    res.status(403).json({ error: 'engine_routing_not_enabled' });
    return null;
  }
  const userId = req.user?.id;
  if (!userId) {
    res.status(401).json({ error: 'Unauthorized' });
    return null;
  }
  draftProgress.clear(userId); // a new request: no stale stage from the last one
  const firmId = await firmIdForUser(userId);
  // firmId is needed to resolve the firm's own formats; built-ins ignore it.
  if (!(await intakeService.routable(docLabel, firmId))) {
    res.status(404).json({ error: 'doc_not_routable', docLabel });
    return null;
  }
  if (usesLlm) {
    // Extractor + phraser are real model calls: the credits this kind of
    // document usually needs, up front (402). The draft is charged when it comes out.
    await creditService.assertAvailable({ firmId, userId }, await creditService.draftEstimate(docLabel));
  }
  return { firmId, userId };
}

/** Map an engine-unavailable / intake error to a response; returns true if handled. */
function handleIntakeError(err: unknown, res: Response): boolean {
  // No AI credit / bad key: say so, rather than a draft that looks like "missing facts".
  if (err instanceof AiUnavailableError) {
    res.status(503).json({ error: 'ai_unavailable', message: err.message });
    return true;
  }
  if (err instanceof EngineDisabledError) {
    res.status(503).json({ error: 'engine_unavailable' });
    return true;
  }
  if (err instanceof IntakeError) {
    res.status(400).json({ error: 'intake_error', message: err.message });
    return true;
  }
  return false;
}

const IntakeStartAuto = z.object({
  message: z.string().min(1).max(CASE_CONTEXT_MAX),
  /** The advocate's OWN instruction ("draft a complaint u/s 138"), separate from
   *  the case/reference-document text folded into `message`. Used to classify the
   *  document type authoritatively so an attached Notice/agreement can't override
   *  what the advocate asked to draft. Optional (older clients omit it). */
  instruction: z.string().max(2_000).optional(),
  provider: z.enum(['xai', 'anthropic']).optional(),
});

// Begin a conversation WITHOUT a chosen format — the opening description is
// classified into one of the engine's routable documents, then the normal intake
// runs for it. The response's detectedDocLabel tells the UI what was picked.
draftingRouter.post('/engine/intake/start-auto', requireFeature('drafting.ai'), llmGenerationLimiter, async (req, res, next) => {
  const client = watchClient(res);
  try {
    const parsed = IntakeStartAuto.parse(req.body);
    // Guard on the engine flag + quota, but NOT on a specific docLabel (there
    // isn't one yet — classification chooses it).
    if (!engineRoutingAllowed(req.user?.email)) {
      res.status(403).json({ error: 'engine_routing_not_enabled' });
      return;
    }
    const userId = req.user?.id;
    if (!userId) { res.status(401).json({ error: 'Unauthorized' }); return; }
    const firmId = await firmIdForUser(userId);
    await creditService.assertAvailable({ firmId, userId }, await creditService.draftEstimate());
    try {
      const state = await intakeService.startAuto(
        parsed.message,
        { firmId, userId, ...(parsed.provider ? { provider: parsed.provider } : {}) },
        parsed.instruction,
      );
      res.json(await finishIntake({ firmId: firmId, userId: userId }, state));
    } catch (err) {
      // A question, answered: no matter was created.
      if (err instanceof IntakeAnswered) {
        // A Draft-box question answered: ½ credit (the model already ran).
        const charged = await creditService.charge({ firmId, userId }, 'draft_chat', CREDIT_COSTS.draft_chat).catch(() => null);
        // Not saved anywhere: given back if the advocate never gets it (review item 24).
        if (charged) client.onGone(() => { void charged.refund().catch(() => undefined); });
        res.json({ answer: err.answer });
        return;
      }
      // The advocate named a document that can't be drafted here: say so,
      // rather than drafting something else.
      if (err instanceof IntakeUnavailableError) {
        res.status(422).json({ error: 'doc_unavailable', message: err.message });
        return;
      }
      // Couldn't classify -> ask the client to pick a format explicitly.
      if (err instanceof IntakeError) {
        res.status(422).json({ error: 'doc_type_unclear', message: err.message });
        return;
      }
      if (handleIntakeError(err, res)) return;
      throw err;
    }
  } catch (err) {
    next(err);
  }
});

// Before drafting: name the document the text is for and list the facts it lacks.
// Never rewrites the advocate's text. No matter is created.
draftingRouter.post('/engine/intake/check-brief', requireFeature('drafting.ai'), llmGenerationLimiter, async (req, res, next) => {
  const client = watchClient(res);
  try {
    const parsed = z.object({ message: z.string().trim().min(10).max(CASE_CONTEXT_MAX) }).parse(req.body);
    const userId = req.user?.id;
    if (!userId) { res.status(401).json({ error: 'Unauthorized' }); return; }
    const firmId = await firmIdForUser(userId);
    // 1 credit; given back on a throw, an unreadable answer, or the advocate
    // leaving before it arrives (no matter is created; review item 24).
    res.json(await creditService.withCredits({ firmId, userId }, 'check_missing', CREDIT_COSTS.check_missing,
      () => intakeService.checkBrief(parsed.message, { firmId, userId }), {}, { client }));
  } catch (err) {
    if (handleIntakeError(err, res)) return;
    next(err);
  }
});

// Begin a conversation that drafts in a format the advocate attached in the chat.
// The format is read into an engine spec for THIS conversation only (not saved).
draftingRouter.post('/engine/intake/start-format', requireFeature('drafting.ai'), llmGenerationLimiter, async (req, res, next) => {
  try {
    const parsed = IntakeStartFormat.parse(req.body);
    if (!engineRoutingAllowed(req.user?.email)) {
      res.status(403).json({ error: 'engine_routing_not_enabled' });
      return;
    }
    const userId = req.user?.id;
    if (!userId) { res.status(401).json({ error: 'Unauthorized' }); return; }
    const firmId = await firmIdForUser(userId);
    try {
      await creditService.assertAvailable({ firmId, userId }, 1 + CREDIT_COSTS.format_read);
      // Reading the attached format: 2 credits, refunded if it can't be used.
      const state = await creditService.withCredits({ firmId, userId }, 'format_read', CREDIT_COSTS.format_read, () => intakeService.startWithFormat(
        parsed.message,
        parsed.format,
        { firmId, userId, ...(parsed.provider ? { provider: parsed.provider } : {}) },
        { save: parsed.save === true },
      ));
      res.json(await finishIntake({ firmId: firmId, userId: userId }, state));
    } catch (err) {
      if (err instanceof IntakeUnavailableError) {
        res.status(422).json({ error: 'format_unusable', message: err.message });
        return;
      }
      if (err instanceof FormatReadError) {
        res.status(err.status).json({ error: 'format_read_failed', message: err.message });
        return;
      }
      if (handleIntakeError(err, res)) return;
      throw err;
    }
  } catch (err) {
    next(err);
  }
});

// Begin a conversation from the advocate's opening description.
draftingRouter.post('/engine/intake/start', requireFeature('drafting.ai'), llmGenerationLimiter, async (req, res, next) => {
  try {
    const parsed = IntakeStart.parse(req.body);
    const ctx = await intakeSetup(req, res, parsed.docLabel, true);
    if (!ctx) return;
    try {
      const state = await intakeService.start(parsed.docLabel, parsed.message, {
        ...ctx, ...(parsed.provider ? { provider: parsed.provider } : {}),
      }, parsed.preset);
      res.json(await finishIntake({ firmId: ctx.firmId, userId: ctx.userId }, state));
    } catch (err) {
      if (handleIntakeError(err, res)) return;
      throw err;
    }
  } catch (err) {
    next(err);
  }
});

// Continue a conversation with the advocate's next message.
draftingRouter.post('/engine/intake/reply', requireFeature('drafting.ai'), llmGenerationLimiter, async (req, res, next) => {
  try {
    const parsed = IntakeReply.parse(req.body);
    const ctx = await intakeSetup(req, res, parsed.docLabel, true);
    if (!ctx) return;
    try {
      const state = await intakeService.reply(parsed.matterId, parsed.docLabel, parsed.message, {
        ...ctx, ...(parsed.provider ? { provider: parsed.provider } : {}),
      });
      res.json(await finishIntake({ firmId: ctx.firmId, userId: ctx.userId }, state));
    } catch (err) {
      if (handleIntakeError(err, res)) return;
      throw err;
    }
  } catch (err) {
    next(err);
  }
});

// DRAFT NOW — force the whole document out with [placeholders] for gaps.
draftingRouter.post('/engine/intake/draft-now', requireFeature('drafting.ai'), llmGenerationLimiter, async (req, res, next) => {
  try {
    const parsed = IntakeDraftNow.parse(req.body);
    const ctx = await intakeSetup(req, res, parsed.docLabel, true);
    if (!ctx) return;
    try {
      const state = await intakeService.draftNow(parsed.matterId, parsed.docLabel, ctx);
      res.json(await finishIntake({ firmId: ctx.firmId, userId: ctx.userId }, state, parsed.language));
    } catch (err) {
      if (handleIntakeError(err, res)) return;
      throw err;
    }
  } catch (err) {
    next(err);
  }
});

// Directly edit fact-sheet fields (§10). Uses the phraser (LLM) to re-ask any
// still-missing fields, so it is quota-guarded too. Engine-only live edits make no
// model call, so they skip the hourly LLM limiter and the AI quota (the per-user
// write limiter still bounds them).
draftingRouter.post('/engine/intake/edit', requireFeature('drafting.ai'), (req, res, next) => {
  if (isEngineOnlyEdit(req.body)) { next(); return; }
  llmGenerationLimiter(req, res, next);
}, async (req, res, next) => {
  try {
    const parsed = IntakeEdit.parse(req.body);
    const engineOnly = isEngineOnlyEdit(parsed);
    const ctx = await intakeSetup(req, res, parsed.docLabel, !engineOnly);
    if (!ctx) return;
    try {
      const state = await intakeService.edit(parsed.matterId, parsed.docLabel, parsed.edits, ctx,
        { draftNow: parsed.draftNow === true, ...(engineOnly ? { compose: false } : {}) });
      res.json(await finishIntake(ctx, state, parsed.language));
    } catch (err) {
      if (handleIntakeError(err, res)) return;
      throw err;
    }
  } catch (err) {
    next(err);
  }
});

// Attach files (cheque/memo image, scanned PDF, .docx) as an extraction source.
// Session-only: the files are read to fill fields, then discarded (not stored).
// Reading is FREE + LOCAL (tesseract OCR for images, mammoth/pdf-parse for docs,
// then the deterministic rule extractor) — no vision API. The only possible model
// call is phrasing the next question, so it stays quota-guarded like the others.
draftingRouter.post('/engine/intake/attach', requireFeature('drafting.ai'), llmGenerationLimiter, async (req, res, next) => {
  try {
    const parsed = IntakeAttach.parse(req.body);
    const ctx = await intakeSetup(req, res, parsed.docLabel, true);
    if (!ctx) return;
    try {
      const state = await intakeService.attach(
        parsed.matterId, parsed.docLabel, parsed.files, parsed.caption ?? '', ctx,
      );
      res.json(await finishIntake({ firmId: ctx.firmId, userId: ctx.userId }, state));
    } catch (err) {
      if (handleIntakeError(err, res)) return;
      throw err;
    }
  } catch (err) {
    next(err);
  }
});

// On-demand: convert an engine .docx (base64) to PDF via LibreOffice and stream it
// back. This makes "Download PDF" produce a PDF that is IDENTICAL to the engine's
// formatted .docx (tables, backing sheet, exact font/alignment) instead of a
// client-side HTML rasterisation that flattens the layout. No storage, no DB row —
// a stateless conversion of bytes the client already holds.
const DocxToPdf = z.object({
  docxBase64: z.string().min(1),
  fileName: z.string().max(200).optional(),
});
draftingRouter.post('/engine/docx-to-pdf', requireFeature('drafting.ai'), async (req, res, next) => {
  try {
    const parsed = DocxToPdf.parse(req.body);
    const { documentRenderService } = await import('../services/document-render.service');
    let pdf: Buffer;
    try {
      pdf = await documentRenderService.convertBase64ToPdf(parsed.docxBase64);
    } catch (err) {
      logger.warn({ err }, 'docx-to-pdf conversion failed');
      res.status(503).json({ error: 'pdf_render_unavailable', message: (err as Error)?.message });
      return;
    }
    const name = (parsed.fileName ?? 'document').replace(/[^a-zA-Z0-9._ -]+/g, '_');
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${name}.pdf"`);
    res.send(pdf);
  } catch (err) {
    next(err);
  }
});

// Reload an existing conversation (no LLM call — re-evaluates against the engine
// and re-renders; does not phrase new questions or advance ask counts).
draftingRouter.post('/engine/intake/load', requireFeature('drafting.ai'), async (req, res, next) => {
  try {
    const parsed = IntakeLoad.parse(req.body);
    const ctx = await intakeSetup(req, res, parsed.docLabel, false);
    if (!ctx) return;
    try {
      const state = await intakeService.load(parsed.matterId, parsed.docLabel, ctx);
      res.json(await finishIntake(ctx, state));
    } catch (err) {
      if (handleIntakeError(err, res)) return;
      throw err;
    }
  } catch (err) {
    next(err);
  }
});
