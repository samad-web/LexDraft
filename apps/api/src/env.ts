import 'dotenv/config';
import { z } from 'zod';
import { Buffer } from 'node:buffer';

const Schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
  JWT_SECRET: z.string().min(16, 'JWT_SECRET must be at least 16 characters'),
  JWT_EXPIRES_IN: z.string().default('7d'),
  /** Field-level encryption key for PII columns (esign_signers.name/email/
   *  signed_ip, clients.email) - see src/lib/field-crypto.ts. Base64-encoded
   *  32 bytes (AES-256-GCM). Required once any firm has esign/client rows;
   *  blank is only tolerated so the schema/migrations can be reviewed before
   *  a key is minted - decrypt of real ciphertext will throw without it. */
  FIELD_ENCRYPTION_KEY: z.string().optional().default(''),
  CORS_ORIGINS: z.string().default('http://localhost:5173'),
  // Drafting / research provider. `auto` picks based on which key is set,
  // preferring xAI when both are configured.
  LLM_PROVIDER: z.enum(['auto', 'anthropic', 'xai', 'none']).default('auto'),
  ANTHROPIC_API_KEY: z.string().optional().default(''),
  /** Extra Anthropic keys, comma-separated, tried in order after ANTHROPIC_API_KEY
   *  when a key is out of credit / revoked (anthropic-client key pool). */
  ANTHROPIC_API_KEYS: z.string().optional().default(''),
  /** Anthropic Admin API key (sk-ant-admin…): read-only month-to-date spend for
   *  /admin (Usage and Cost Analytics API). Empty = DifAi's own estimate only. */
  ANTHROPIC_ADMIN_KEY: z.string().optional().default(''),
  /** When every Anthropic key fails for credit / auth / outage, answer from the
   *  xAI/OpenAI slot instead of failing the request. 'false' = fail as before. */
  LLM_FAILOVER: z.enum(['true', 'false']).default('true'),
  /** DEVELOPMENT ONLY: answer Claude calls through the local Claude Code CLI on the
   *  developer's own Claude login (Agent SDK / `claude -p`) instead of the API key,
   *  for testing without API credit. Ignored when NODE_ENV=production — a product
   *  serving users must use an API key. */
  LLM_DEV_VIA_CLAUDE_CODE: z.enum(['true', 'false']).default('false'),
  /** Path to the claude CLI (default: `claude` on PATH). */
  CLAUDE_CODE_BIN: z.string().optional().default('claude'),
  ANTHROPIC_MODEL: z.string().default('claude-sonnet-5-5'),
  /** Model that reads an uploaded drafting format (scan / PDF / Word) into an
   *  engine template spec. Accuracy matters more than cost here: it runs once per
   *  uploaded format, not per draft. */
  FORMAT_READER_MODEL: z.string().default('claude-sonnet-5-5'),
  XAI_API_KEY: z.string().optional().default(''),
  XAI_MODEL: z.string().default('grok-4'),
  // OpenAI, through the same OpenAI-compatible client as xAI (lib/grok-client).
  // When this key is set, the "xai" provider slot calls OpenAI instead of xAI:
  // pick it with LLM_PROVIDER=xai / INTAKE_PROVIDER=xai.
  OPENAI_API_KEY: z.string().optional().default(''),
  OPENAI_MODEL: z.string().default('gpt-5.5'),
  /** 'openai' = Contract Review runs on OpenAI (OPENAI_API_KEY + OPENAI_MODEL) while
   *  everything else stays on LLM_PROVIDER. User's choice 2026-11-08. */
  REVIEW_PROVIDER: z.enum(['default', 'openai']).default('default'),
  /** The fast extraction/question model when INTAKE_PROVIDER=xai routes to OpenAI. */
  OPENAI_INTAKE_MODEL: z.string().default('gpt-5.4-mini'),
  // Conversational-intake extractor/classifier use a SEPARATE, FAST model — the
  // heavy drafting model (grok-4 / sonnet) is overkill for extraction/routing and
  // makes each intake turn slow. When set, intake uses these instead of the
  // drafting provider/model above. Leave blank to reuse the drafting model.
  INTAKE_PROVIDER: z.enum(['anthropic', 'xai', '']).default(''),
  INTAKE_MODEL: z.string().default(''),
  /** 'true' = intake classify/phrase/extract run at a lower Claude effort
   *  (features/ai-cost-efficiency.md). 'false' = model default, as before. */
  INTAKE_EFFORT_TUNED: z.enum(['true', 'false']).default('true'),
  // Postgres / Supabase. Optional - when blank the API falls back to its
  // in-memory store (the demo mode). Provide a Supabase pooled URI in prod.
  DATABASE_URL: z.string().optional().default(''),
  DATABASE_SSL: z.enum(['true', 'false']).default('true'),

  // File storage. `local` writes to STORAGE_LOCAL_DIR and serves presigned URLs
  // back through this API. `s3` and `r2` are stubs awaiting credentials.
  STORAGE_DRIVER: z.enum(['local', 's3', 'r2']).default('local'),
  STORAGE_LOCAL_DIR: z.string().default('./uploads'),
  /** Absolute base URL the API is reachable at (used to build presigned URLs
   *  for the local driver). Defaults to `http://localhost:<PORT>`. */
  STORAGE_PUBLIC_BASE_URL: z.string().optional().default(''),
  /** Secret used to sign upload/download URLs (local driver only). Must be
   *  ≥ 32 chars in production; falls back to JWT_SECRET when blank. */
  STORAGE_SIGNING_SECRET: z.string().optional().default(''),
  /** Per-user write rate limit (writes per WINDOW). */
  WRITE_RATE_LIMIT: z.coerce.number().int().positive().default(120),
  /** AI drafting calls per user per hour (cost guard). Keep 30 in production. */
  LLM_RATE_LIMIT_PER_HOUR: z.coerce.number().int().positive().default(30),
  WRITE_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(15 * 60 * 1000),

  /** Optional Redis URL for cross-replica rate limiting + cache fanout. When
   *  blank, the rate limiter and caches stay in-process (single replica). */
  REDIS_URL: z.string().optional().default(''),

  /** The co-located Python drafting-engine service (FastAPI). When blank, the
   *  engine client is DISABLED — shadow mode and engine routing are no-ops, and
   *  the existing model pipeline is unaffected. Set to e.g.
   *  http://127.0.0.1:8099 to enable. */
  ENGINE_SERVICE_URL: z.string().optional().default(''),
  /** Shared service-to-service token; must match the engine's
   *  LEXDRAFT_SERVICE_TOKEN. Sent as `Authorization: Bearer <token>`. */
  ENGINE_SERVICE_TOKEN: z.string().optional().default(''),
  /** Land Records worker (build-docs/features/land-worker.md). Empty = the
   *  browser runs inside the API (local dev). Prod: http://land-worker:4100. */
  LAND_WORKER_URL: z.string().optional().default(''),
  /** Shared secret API <-> land worker (min 32 chars). The worker refuses to
   *  start without it; the API answers 503 for Land Records without it. */
  LAND_WORKER_SECRET: z.string().optional().default(''),
  LAND_WORKER_PORT: z.coerce.number().int().positive().default(4100),
  /** Most Land Records searches open at once (each is a browser context). */
  LAND_MAX_SESSIONS: z.coerce.number().int().positive().default(4),

  /** Comma-separated advocate emails allowed onto the engine-routed Draft path
   *  (Phase 2 flag). Empty = nobody (the flag is off for everyone). This is how
   *  "me as the only user" is expressed — put your email here. */
  ENGINE_ROUTING_ALLOWLIST: z.string().optional().default(''),

  /** Absolute path to the LibreOffice `soffice` binary used to convert the engine
   *  .docx to a filing PDF (document.render job). Defaults to the PATH lookup
   *  `soffice`; pin the full path in the container. When the binary is missing the
   *  render job records render_status='failed' rather than crashing the worker. */
  SOFFICE_BIN: z.string().optional().default('soffice'),
  /** Hard timeout (ms) for a single soffice conversion. LibreOffice hangs on
   *  malformed input; the job kills it past this and marks the render failed. */
  SOFFICE_TIMEOUT_MS: z.coerce.number().int().positive().default(60_000),
  /** Dev-only escape hatch: open the engine-routed Draft path to EVERY logged-in
   *  user, bypassing the allowlist. Convenient for local dev where you don't want
   *  to enumerate emails. Double-gated on NODE_ENV below (same pattern as
   *  DEV_AUTH_AUTO_PROVISION / WEBHOOK_ALLOW_UNVERIFIED): even if set in a prod
   *  .env by mistake, NODE_ENV='production' forces it off. */
  ENGINE_ROUTING_ALLOW_ALL: z.enum(['true', 'false']).default('false'),
  /** Production-safe "open to everyone" switch: unlike ENGINE_ROUTING_ALLOW_ALL,
   *  this is NOT gated off by NODE_ENV='production' — set it deliberately when
   *  the engine-routed Draft path should be live for every current AND future
   *  account (not just an enumerated allowlist). Off by default. */
  ENGINE_ROUTING_OPEN_PROD: z.enum(['true', 'false']).default('false'),

  /** Run the conversational intake with ZERO LLM calls: a deterministic,
   *  rule-based extractor (dates/amounts/cheque no/enums via regex) plus the
   *  built-in plain-language questions (no phraser). No API cost per turn. The
   *  trade-off is weaker handling of free natural phrasing — good for cost-free
   *  testing, or where an LLM key isn't available. When 'false' (default) the
   *  intake uses the LLM extractor + phraser as before. */
  INTAKE_DETERMINISTIC: z.enum(['true', 'false']).default('false'),

  /** COMPOSE (post-generation prose enrichment, see intake-compose.service) —
   *  independent of INTAKE_DETERMINISTIC (which only controls extraction).
   *  Default 'true' — an advocate expects filing-ready prose, not a bare
   *  skeleton; set 'false' for ONLY the engine's plain deterministic draft
   *  (e.g. a fully offline / no-LLM-key deployment). */
  INTAKE_COMPOSE: z.enum(['true', 'false']).default('true'),
  /** COMPOSE depth: plan the grounds before writing (argued documents), feed the
   *  advocate's own account + verified authorities, and redraft once on a failed
   *  check before falling back. 'false' = the single-pass compose. */
  INTAKE_COMPOSE_DEEP: z.enum(['true', 'false']).default('true'),
  /** 'false' turns judgment search off (drafting and Research continue without
   *  case law) — for when the corpus DB is short of IO. */
  JUDGMENTS_SEARCH: z.enum(['true', 'false']).default('true'),

  /** SMTP wiring for transactional email (invitations, password resets,
   *  hearing reminders, etc.). When SMTP_HOST is blank, `email.send` logs to
   *  stdout instead — fine for dev, never sends mail. */
  SMTP_HOST: z.string().optional().default(''),
  SMTP_PORT: z.coerce.number().int().positive().default(587),
  SMTP_USER: z.string().optional().default(''),
  SMTP_PASSWORD: z.string().optional().default(''),
  SMTP_SECURE: z.enum(['true', 'false']).default('false'),
  EMAIL_FROM: z.string().optional().default(''),
  /** Firms that still see eFiling, Clause Bank, Matter Intelligence, Title
   *  Reports and Mock Arguments as "Coming soon": any firm with a user whose
   *  email is listed (owner 2026-12-03: open for everyone except Ananth). */
  COMING_SOON_EMAILS: z.string().optional().default('')
    .refine((v) => v.split(',').map((s) => s.trim()).filter(Boolean).every((e) => /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]+$/i.test(e)), 'COMING_SOON_EMAILS: comma list of emails'),

  /** S3 / R2 credentials. Only consulted when STORAGE_DRIVER is 's3' or 'r2'. */
  STORAGE_S3_BUCKET: z.string().optional().default(''),
  STORAGE_S3_REGION: z.string().optional().default(''),
  STORAGE_S3_ACCESS_KEY_ID: z.string().optional().default(''),
  STORAGE_S3_SECRET_ACCESS_KEY: z.string().optional().default(''),
  /** Custom endpoint, e.g. Cloudflare R2 (https://<account>.r2.cloudflarestorage.com). */
  STORAGE_S3_ENDPOINT: z.string().optional().default(''),
  /** When 'true', generate path-style URLs (required by some R2-compatible hosts). */
  STORAGE_S3_FORCE_PATH_STYLE: z.enum(['true', 'false']).default('false'),

  /** Public URL of the web app - used to build magic links so the email
   *  link lands on the right host. Falls back to the first CORS origin. */
  WEB_PUBLIC_BASE_URL: z.string().optional().default(''),

  /** Dev-only escape hatch. When 'true' AND NODE_ENV !== 'production', an
   *  unknown email at sign-in auto-provisions a user (and `admin` in the
   *  email auto-promotes to superadmin). Convenient for demos, fatal for
   *  prod - kept off by default and double-gated on NODE_ENV below. */
  DEV_AUTH_AUTO_PROVISION: z.enum(['true', 'false']).default('false'),

  /** Google OAuth client id(s) whose ID tokens /auth/google accepts, comma
   *  separated (web client first; add the Android client id when the native
   *  app gets Google sign-in). Blank disables Google sign-in. */
  GOOGLE_CLIENT_IDS: z.string().optional().default(''),
  /** Sign in with Apple (iPhone app, build 4+): the audience(s) an Apple
   *  identity token must carry, comma separated. For the native app this is
   *  the bundle id. Blank turns Sign in with Apple off. */
  APPLE_CLIENT_IDS: z.string().optional().default('in.sirahdigital.difai'),
  /** Sign in with Apple token revocation on account deletion (App Store
   *  5.1.1(v), lib/apple-siwa.ts): a key from developer.apple.com > Keys with
   *  "Sign in with Apple" enabled for in.sirahdigital.difai. Its Key ID and the
   *  base64 of AuthKey_<id>.p8 (a secret, secrets.env). Team = APNS_TEAM_ID.
   *  Blank = no Apple refresh token is kept and nothing is revoked (no-op). */
  APPLE_SIWA_KEY_ID: z.string().optional().default(''),
  APPLE_SIWA_KEY_P8: z.string().optional().default(''),
  /** Demo booking on the owner's Google Calendar (owner 2026-12-27): the web
   *  OAuth client's secret (same client as GOOGLE_CLIENT_IDS' first id unless
   *  GOOGLE_CALENDAR_CLIENT_ID is set). Blank = the Google embed stays. */
  GOOGLE_CALENDAR_CLIENT_ID: z.string().optional().default(''),
  GOOGLE_CALENDAR_CLIENT_SECRET: z.string().optional().default(''),
  /** Who gets the "new demo booked" email. Empty = SMTP_USER. */
  DEMO_NOTIFY_EMAIL: z.string().optional().default(''),
  /** Razorpay (self-serve plan upgrades). Blank key = online payment off; the
   *  plan page says so instead of offering checkout. rzp_test_ keys are ignored
   *  in production so a test card can never unlock a paid plan there. */
  RAZORPAY_KEY_ID: z.string().optional().default(''),
  RAZORPAY_KEY_SECRET: z.string().optional().default(''),
  RAZORPAY_WEBHOOK_SECRET: z.string().optional().default(''),
  /** Owner's ₹1 test code (features/test-coupon.md): accepted only for the
   *  account emails in BILLING_TEST_EMAILS (comma list). Blank = off. */
  BILLING_TEST_COUPON: z.string().optional().default(''),
  BILLING_TEST_EMAILS: z.string().optional().default(''),
  /** Owner 2026-12-26: emails (also on BILLING_TEST_EMAILS) whose test code
   *  makes a real ₹1 Razorpay payment for a plan instead of the simulated one,
   *  to try the real payment page. Set for one test, then blank again. */
  BILLING_TEST_REAL_EMAILS: z.string().optional().default(''),
  /** Owner's test WhatsApp numbers (comma list, 10 digits or +91...): these may
   *  sign up again and again although an account already has them (owner
   *  2026-12-25). Kept in the server env, never in this public repo. Blank = off. */
  SIGNUP_TEST_PHONES: z.string().optional().default(''),
  /** Owner's test emails (comma list): signing up again with one replaces its
   *  old account (deleted once Google/email and the WhatsApp code are verified).
   *  Server env only, never in this public repo. Blank = off. */
  SIGNUP_TEST_EMAILS: z.string().optional().default(''),
  /** Accounts that never have to use two-step login (comma list of emails,
   *  case-insensitive), e.g. the App Store review demo account, which must sign
   *  in with only an email and password. Server env only, never in this public
   *  repo. Blank = nobody is exempt. */
  MFA_EXEMPT_EMAILS: z.string().optional().default(''),
  /** Seller printed on DifAi's GST tax invoices (Sirah Digital). Blank GSTIN =
   *  invoices are not issued (logged); payments still work. */
  INVOICE_SELLER_LEGAL_NAME: z.string().optional().default(''),
  INVOICE_SELLER_TRADE_NAME: z.string().optional().default(''),
  INVOICE_SELLER_GSTIN: z.string().optional().default(''),
  INVOICE_SELLER_ADDRESS: z.string().optional().default(''),
  INVOICE_SELLER_EMAIL: z.string().optional().default(''),
  INVOICE_SELLER_PHONE: z.string().optional().default(''),
  INVOICE_SAC: z.string().optional().default('998315'),
  INVOICE_PREFIX: z.string().regex(/^[A-Z]{1,4}$/).optional().default('DIF'),
  /** Self-serve email + password sign-up. New accounts are meant to come in
   *  through Google + WhatsApp OTP, so this is off in production unless set
   *  to 'true'; outside production it stays on unless set to 'false' (the
   *  e2e suites sign up with passwords). Existing users can always sign in
   *  with their password either way. */
  PASSWORD_SIGNUP: z.enum(['true', 'false']).optional(),
  /** Email + password sign-in. On everywhere unless set to 'false'
   *  (Google sign-in is offered alongside it). */
  PASSWORD_SIGNIN: z.enum(['true', 'false']).optional(),

  /** WhatsApp OTP delivery. 'console' logs the code to the API log (dev
   *  only - refused in production). 'wasi' sends the approved authentication
   *  template through the Wasi Hub API (wasi.sirahagents.com). 'meta' sends it
   *  through the WhatsApp Cloud API directly. */
  WHATSAPP_PROVIDER: z.enum(['console', 'wasi', 'meta']).default('console'),
  WASI_API_BASE_URL: z.string().default('https://wasi.sirahagents.com'),
  WASI_API_KEY: z.string().optional().default(''),
  /** Wasi account id (GET /api/v1/account -> client_id). Not a secret. */
  WASI_CLIENT_ID: z.string().optional().default(''),
  WHATSAPP_META_PHONE_NUMBER_ID: z.string().optional().default(''),
  WHATSAPP_META_ACCESS_TOKEN: z.string().optional().default(''),
  WHATSAPP_META_API_VERSION: z.string().default('v21.0'),
  /** Name + language of the approved authentication template. */
  WHATSAPP_OTP_TEMPLATE: z.string().default('test_message'),
  WHATSAPP_OTP_TEMPLATE_LANG: z.string().default('en'),
  /** Wasi template for the GST invoice after payment (invoice-whatsapp.md), e.g.
   *  'difai_invoice'. Empty = invoices are not sent on WhatsApp (until Meta approves it). */
  WHATSAPP_INVOICE_TEMPLATE: z.string().optional().default(''),
  /** Wasi template for low-credit warnings (credits-not-pages.md), e.g.
   *  'difai_credits_low'. Empty = bell notice only. */
  WHATSAPP_CREDITS_TEMPLATE: z.string().optional().default(''),
  /** Wasi template sent to a member when work is assigned to them (team-work.md).
   *  Params: member_name, assigned_by, work, due_date, app_link. Blank = off. */
  WHATSAPP_ASSIGN_TEMPLATE: z.string().optional().default(''),
  /** Wasi template for the day-before hearing reminder (case-sync). Params:
   *  member_name, case_title, hearing_date, court, app_link. Blank = off. */
  WHATSAPP_HEARING_TEMPLATE: z.string().optional().default(''),
  /** Web push (phone notification bar). VAPID key pair from `npx web-push
   *  generate-vapid-keys`; the private key is a secret. Blank = push off. */
  VAPID_PUBLIC_KEY: z.string().optional().default(''),
  VAPID_PRIVATE_KEY: z.string().optional().default(''),
  /** Contact for push services: the site URL (a mailto: also works). */
  VAPID_SUBJECT: z.string().optional().default('https://difai.in'),
  /** Android app push (Firebase Cloud Messaging): base64 of the Firebase
   *  service-account JSON. A secret (lives in /etc/lexdraft/secrets.env).
   *  Blank = Android push off (build-docs/features/android-push.md). */
  FCM_SERVICE_ACCOUNT: z.string().optional().default(''),
  /** iPhone app push (APNs, lib/apns.ts; build-docs/features/mobile-push.md).
   *  An APNs Auth Key from developer.apple.com > Keys: its Key ID, and the
   *  base64 of the downloaded AuthKey_<id>.p8 (a secret, secrets.env). Blank
   *  key = iPhone push off. APNS_ENV: production (TestFlight and App Store
   *  builds) or sandbox (apps run from Xcode). */
  APNS_KEY_ID: z.string().optional().default(''),
  APNS_TEAM_ID: z.string().optional().default('K9NZMR7664'),
  APNS_KEY_P8: z.string().optional().default(''),
  APNS_BUNDLE_ID: z.string().optional().default('in.sirahdigital.difai'),
  APNS_ENV: z.string().optional().default('production'),
  /** Wasi templates for "plan active" after a plan payment and the renewal
   *  reminders (app-handoff-and-renewal-reminders.md). Empty = not sent. */
  WHATSAPP_PLAN_ACTIVE_TEMPLATE: z.string().optional().default(''),
  WHATSAPP_RENEWAL_TEMPLATE: z.string().optional().default(''),
  /** Signing secret of the Wasi webhook (message.received, message.status) at
   *  /api/webhooks/wasi (sales-pipeline.md). Blank = the webhook is refused,
   *  so replies and STOP are not read. A secret: /etc/lexdraft/secrets.env. */
  WASI_WEBHOOK_SECRET: z.string().optional().default(''),

  /** Per-provider HMAC-SHA256 webhook secrets. Each provider stamps a
   *  hex digest of the raw body in the `x-signature` header (or a
   *  provider-specific header - see services/webhooks.verify.ts). Any
   *  webhook mounted at /api/webhooks/:source with a configured secret
   *  is verified before its body is parsed. Sources without a configured
   *  secret are rejected with 503 unless WEBHOOK_ALLOW_UNVERIFIED='true'. */
  WEBHOOK_SECRET_ECOURTS: z.string().optional().default(''),
  WEBHOOK_SECRET_PAYMENT: z.string().optional().default(''),
  WEBHOOK_SECRET_ESIGN: z.string().optional().default(''),
  /** Dev escape hatch - allow unsigned webhooks. NEVER set in prod. */
  WEBHOOK_ALLOW_UNVERIFIED: z.enum(['true', 'false']).default('false'),

  /** Research provider. 'none' (default) returns 501 from /api/research so
   *  prod never ships the canned demo answer. 'demo' returns the canned
   *  answer with a clear "Demonstration" banner - useful for sales demos
   *  but never claims to be real legal research. 'indiacode' wires through
   *  to the indiacode-rag corpus (see LEXDRAFT_INTEGRATION.md). */
  RESEARCH_PROVIDER: z.enum(['none', 'demo', 'indiacode']).default('none'),

  // ---- indiacode-rag integration ------------------------------------------
  // Separate Postgres DB hosting the Indian-law corpus (acts/sections/chunks
  // with pgvector embeddings). NOT the same as DATABASE_URL — that's
  // DifAi's own tenancy / matter / billing DB.
  LAWS_DATABASE_URL: z.string().optional().default(''),
  LAWS_DATABASE_SSL: z.enum(['true', 'false']).default('false'),
  /** Supabase REST/Storage gateway. Only needed for signed PDF URLs. */
  SUPABASE_URL: z.string().optional().default(''),
  /** Bypasses RLS; OK because the corpus is public reference data. */
  SUPABASE_SERVICE_KEY: z.string().optional().default(''),
  SUPABASE_STORAGE_BUCKET: z.string().default('indiacode'),
  /** Embed-service base URL. Self-hosted FastAPI; see §1 of the integration doc. */
  EMBED_SERVICE_URL: z.string().optional().default(''),
  /** Bearer for /embed and /rerank. Required when the service is configured
   *  with a key; the service falls back to open mode if blank server-side. */
  EMBED_API_KEY: z.string().optional().default(''),
  /** Assertion fields. The corpus is built with bge-m3 @ 1024d; any other
   *  model produces vectors in an incompatible space. */
  EMBEDDING_MODEL: z.string().default('BAAI/bge-m3'),
  EMBEDDING_DIMS: z.coerce.number().int().positive().default(1024),
});

const parsed = Schema.safeParse(process.env);
if (!parsed.success) {
  // eslint-disable-next-line no-console
  console.error('Invalid environment configuration:', parsed.error.format());
  process.exit(1);
}

/** Claude only (owner, 2026-11-19): client facts never go to another AI vendor.
 *  Whatever the server .env says, the xAI/OpenAI keys are dropped and every
 *  provider setting that could pick them falls back to Claude. Returns the
 *  setting names it overrode so boot can log them. */
export function claudeOnly(d: {
  XAI_API_KEY: string; OPENAI_API_KEY: string; LLM_PROVIDER: string;
  INTAKE_PROVIDER: string; REVIEW_PROVIDER: string; LLM_FAILOVER: string;
}): string[] {
  const ignored: string[] = [];
  const set = <K extends keyof typeof d>(k: K, bad: boolean, v: string) => {
    if (bad) { ignored.push(k); d[k] = v; }
  };
  set('XAI_API_KEY', !!d.XAI_API_KEY, '');
  set('OPENAI_API_KEY', !!d.OPENAI_API_KEY, '');
  set('LLM_PROVIDER', d.LLM_PROVIDER === 'xai', 'anthropic');
  set('INTAKE_PROVIDER', d.INTAKE_PROVIDER === 'xai', 'anthropic');
  set('REVIEW_PROVIDER', d.REVIEW_PROVIDER !== 'default', 'default');
  set('LLM_FAILOVER', d.LLM_FAILOVER !== 'false', 'false');
  return ignored;
}
const claudeOnlyIgnored = claudeOnly(parsed.data!);
if (claudeOnlyIgnored.some((k) => k !== 'LLM_FAILOVER')) {
  // eslint-disable-next-line no-console
  console.warn(`Claude only: ignoring ${claudeOnlyIgnored.join(', ')} (no other AI vendor is used).`);
}

/** Secrets still set to the repo's "change-me-..." placeholders. The tracked
 *  .env files are public on GitHub, so a token signed with one can be forged
 *  (audit 2026-11-07: prod once ran on the placeholder JWT secret). */
export function placeholderSecrets(e: { JWT_SECRET?: string; STORAGE_SIGNING_SECRET?: string }): string[] {
  return (['JWT_SECRET', 'STORAGE_SIGNING_SECRET'] as const).filter((k) => /^change[-_ ]?me/i.test(e[k] ?? ''));
}
if (parsed.data!.NODE_ENV === 'production' && placeholderSecrets(parsed.data!).length) {
  // eslint-disable-next-line no-console
  console.error(`Refusing to start: ${placeholderSecrets(parsed.data!).join(', ')} still the repo placeholder; set a real random secret.`);
  process.exit(1);
}

// FIELD_ENCRYPTION_KEY must decode to exactly 32 bytes (AES-256) when set -
// a truncated/garbled key would otherwise fail at the first encrypt/decrypt
// call deep inside a request instead of at boot.
let fieldEncryptionKey: Buffer | null = null;
if (parsed.data!.FIELD_ENCRYPTION_KEY) {
  const decoded = Buffer.from(parsed.data!.FIELD_ENCRYPTION_KEY, 'base64');
  if (decoded.length !== 32) {
    // eslint-disable-next-line no-console
    console.error(
      `FIELD_ENCRYPTION_KEY must decode (base64) to exactly 32 bytes for AES-256-GCM, got ${decoded.length}`,
    );
    process.exit(1);
  }
  fieldEncryptionKey = decoded;
}

function resolveProvider(): 'anthropic' | 'xai' | 'none' {
  const explicit = parsed.data!.LLM_PROVIDER;
  if (explicit !== 'auto') return explicit;
  if (parsed.data!.XAI_API_KEY || parsed.data!.OPENAI_API_KEY) return 'xai';
  if (parsed.data!.ANTHROPIC_API_KEY) return 'anthropic';
  return 'none';
}

/** OPENAI_API_KEY points the OpenAI-compatible ("xai") slot at OpenAI. */
const usesOpenAI = Boolean(parsed.data.OPENAI_API_KEY);


/** The Android app's WebView origin (https://localhost) and the iPhone app's
 *  (capacitor://localhost) are always allowed, so a server's CORS_ORIGINS
 *  never has to list them (build-docs/features/ios-app.md). '*' stays '*'. */
export const NATIVE_APP_ORIGINS = ['https://localhost', 'capacitor://localhost'] as const;
export function withNativeAppOrigins(origins: string[]): string[] {
  if (origins.length === 1 && origins[0] === '*') return origins;
  return [...origins, ...NATIVE_APP_ORIGINS.filter((o) => !origins.includes(o))];
}

export const env = {
  ...parsed.data,
  ...(usesOpenAI ? { XAI_API_KEY: parsed.data.OPENAI_API_KEY, XAI_MODEL: parsed.data.OPENAI_MODEL } : {}),
  /** Where the OpenAI-compatible client sends requests, and which API it is. */
  openaiCompat: usesOpenAI
    ? { vendor: 'openai' as const, baseURL: 'https://api.openai.com/v1' }
    : { vendor: 'xai' as const, baseURL: 'https://api.x.ai/v1' },
  corsOrigins: withNativeAppOrigins(parsed.data.CORS_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean)),
  isProd: parsed.data.NODE_ENV === 'production',
  hasDatabase: parsed.data.DATABASE_URL.length > 0,
  databaseSsl: parsed.data.DATABASE_SSL === 'true',
  llmProvider: resolveProvider(),
  storageSigningSecret: parsed.data.STORAGE_SIGNING_SECRET || parsed.data.JWT_SECRET,
  storagePublicBaseUrl: parsed.data.STORAGE_PUBLIC_BASE_URL || `http://localhost:${parsed.data.PORT}`,
  webPublicBaseUrl: parsed.data.WEB_PUBLIC_BASE_URL
    || parsed.data.CORS_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean)[0]
    || 'http://localhost:5173',
  // Double-gate: even if someone sets the flag in a prod .env by mistake,
  // NODE_ENV='production' wins and shortcuts stay off.
  devAuthAutoProvision:
    parsed.data.NODE_ENV !== 'production'
    && parsed.data.DEV_AUTH_AUTO_PROVISION === 'true',
  googleClientIds: parsed.data.GOOGLE_CLIENT_IDS.split(',').map((s) => s.trim()).filter(Boolean),
  appleClientIds: parsed.data.APPLE_CLIENT_IDS.split(',').map((s) => s.trim()).filter(Boolean),
  signupTestPhones: parsed.data.SIGNUP_TEST_PHONES.split(',')
    .map((s) => s.replace(/\D/g, '').slice(-10)).filter((d) => d.length === 10).map((d) => `+91${d}`),
  signupTestEmails: parsed.data.SIGNUP_TEST_EMAILS.split(',').map((e) => e.trim().toLowerCase()).filter((e) => e.includes('@')),
  mfaExemptEmails: parsed.data.MFA_EXEMPT_EMAILS.split(',').map((e) => e.trim().toLowerCase()).filter(Boolean),
  razorpay: (() => {
    const testKeyInProd = parsed.data.NODE_ENV === 'production' && parsed.data.RAZORPAY_KEY_ID.startsWith('rzp_test_');
    const on = !testKeyInProd && !!parsed.data.RAZORPAY_KEY_ID && !!parsed.data.RAZORPAY_KEY_SECRET;
    return {
      keyId: on ? parsed.data.RAZORPAY_KEY_ID : '',
      keySecret: on ? parsed.data.RAZORPAY_KEY_SECRET : '',
      webhookSecret: parsed.data.RAZORPAY_WEBHOOK_SECRET,
      testCoupon: parsed.data.BILLING_TEST_COUPON.trim().toUpperCase(),
      testEmails: parsed.data.BILLING_TEST_EMAILS.split(',').map((e) => e.trim().toLowerCase()).filter(Boolean),
      testRealEmails: parsed.data.BILLING_TEST_REAL_EMAILS.split(',').map((e) => e.trim().toLowerCase()).filter(Boolean),
      testKeyInProd,
      baseUrl: 'https://api.razorpay.com/v1',
    };
  })(),
  passwordSignupEnabled: parsed.data.NODE_ENV === 'production'
    ? parsed.data.PASSWORD_SIGNUP === 'true'
    : parsed.data.PASSWORD_SIGNUP !== 'false',
  passwordSigninEnabled: parsed.data.PASSWORD_SIGNIN !== 'false',
  // Same double-gate pattern: unsigned webhooks only flow when NODE_ENV is
  // non-prod AND the operator opts in explicitly.
  webhookAllowUnverified:
    parsed.data.NODE_ENV !== 'production'
    && parsed.data.WEBHOOK_ALLOW_UNVERIFIED === 'true',
  webhookSecrets: {
    ecourts: parsed.data.WEBHOOK_SECRET_ECOURTS,
    payment: parsed.data.WEBHOOK_SECRET_PAYMENT,
    esign:   parsed.data.WEBHOOK_SECRET_ESIGN,
  } as Record<string, string>,
  // ---- indiacode-rag derived flags ----
  /** True when both the laws DB and the embed service are configured. The
   *  routes return 503 with a clear message otherwise so misconfigured
   *  envs are obvious instead of silently empty. */
  hasLawsCorpus:
    parsed.data.LAWS_DATABASE_URL.length > 0
    && parsed.data.EMBED_SERVICE_URL.length > 0,
  lawsDatabaseSsl: parsed.data.LAWS_DATABASE_SSL === 'true',
  hasSmtp: parsed.data.SMTP_HOST.length > 0,
  smtpSecure: parsed.data.SMTP_SECURE === 'true',
  comingSoonEmails: parsed.data.COMING_SOON_EMAILS.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean),
  hasRedis: parsed.data.REDIS_URL.length > 0,
  /** Engine client is enabled only when its URL is configured. */
  hasEngineService: parsed.data.ENGINE_SERVICE_URL.length > 0,
  /** Lowercased set of emails allowed onto the engine-routed Draft path. */
  engineRoutingAllowlist: new Set(
    parsed.data.ENGINE_ROUTING_ALLOWLIST.split(',')
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean),
  ),
  /** Dev-only: open the engine-routed path to every logged-in user. Same
   *  double-gate as devAuthAutoProvision — inert when NODE_ENV='production'. */
  engineRoutingAllowAll:
    parsed.data.NODE_ENV !== 'production'
    && parsed.data.ENGINE_ROUTING_ALLOW_ALL === 'true',
  /** Deliberate production-wide open — NOT NODE_ENV-gated. See
   *  ENGINE_ROUTING_OPEN_PROD above. */
  engineRoutingOpenProd: parsed.data.ENGINE_ROUTING_OPEN_PROD === 'true',
  /** Run conversational intake with no LLM calls (deterministic extractor +
   *  plain questions). Not NODE_ENV-gated — it's a quality/cost trade-off, safe
   *  in any environment (it never fabricates; it just extracts less). */
  intakeDeterministic: parsed.data.INTAKE_DETERMINISTIC === 'true',
  intakeComposeEnabled: parsed.data.INTAKE_COMPOSE === 'true',
  intakeComposeDeep: parsed.data.INTAKE_COMPOSE_DEEP === 'true',
  judgmentsSearch: parsed.data.JUDGMENTS_SEARCH === 'true',
  /** The FAST provider/model the conversational intake extractor+classifier use,
   *  when configured (else they fall back to the drafting provider/model). Keeps
   *  intake responsive without downgrading the heavy General-AI drafting model. */
  intakeProvider: (parsed.data.INTAKE_PROVIDER || '') as 'anthropic' | 'xai' | '',
  intakeModel: (usesOpenAI && parsed.data.INTAKE_PROVIDER === 'xai'
    ? parsed.data.OPENAI_INTAKE_MODEL
    : parsed.data.INTAKE_MODEL) || '',
  hasS3: parsed.data.STORAGE_DRIVER === 's3' || parsed.data.STORAGE_DRIVER === 'r2',
  storageS3ForcePathStyle: parsed.data.STORAGE_S3_FORCE_PATH_STYLE === 'true',
  /** Decoded 32-byte key, or null when FIELD_ENCRYPTION_KEY is unset. See
   *  src/lib/field-crypto.ts - encryptField/hmacEmailLookup throw if this
   *  is null, so booting without it is fine until an encrypted column is
   *  actually written to. */
  fieldEncryptionKey,
};
