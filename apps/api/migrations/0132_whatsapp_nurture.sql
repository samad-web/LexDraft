-- WhatsApp nurture: a 7-day message flow for each new sign-up, run from
-- /admin/nurture (build-docs/features/whatsapp-nurture.md). Additive only.

-- 1. The messages. One row per track + segment + day. segment 'all' is the
--    fallback; a 'solo' / 'chambers' / 'firm' row replaces it for that kind of
--    account. wasi_template empty = this step is sent by hand (wa.me) only.
create table if not exists nurture_messages (
  id            uuid primary key default gen_random_uuid(),
  track         text not null check (track in ('unpaid', 'paid', 'student')),
  segment       text not null default 'all' check (segment in ('all', 'solo', 'chambers', 'firm')),
  day           smallint not null check (day between 0 and 7),
  body          text not null check (length(body) between 1 and 1024),
  wasi_template text,
  active        boolean not null default true,
  updated_at    timestamptz not null default now(),
  updated_by    uuid references users(id) on delete set null,
  unique (track, segment, day)
);

-- 2. Who is in the flow. One row per account owner; "restart" bumps round and
--    started_at, so earlier sends stay as history.
create table if not exists nurture_enrollments (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null unique references users(id) on delete cascade,
  firm_id           uuid not null references firms(id) on delete cascade,
  round             smallint not null default 1,
  started_at        timestamptz not null default now(),
  status            text not null default 'active'
                    check (status in ('active', 'paused', 'stopped', 'opted_out', 'completed')),
  status_changed_at timestamptz not null default now(),
  started_by        uuid references users(id) on delete set null, -- null = enrolled automatically at sign-up
  paid_at_start     boolean not null default false,
  converted_at      timestamptz,                                  -- first payment seen while in the flow
  note              text
);
create index if not exists nurture_enrollments_status_idx on nurture_enrollments (status, started_at);

-- 3. Every send, skip or failure. A 'sending' / 'sent' / 'skipped' row claims
--    the day for that round, so a step goes out at most once.
create table if not exists nurture_sends (
  id            uuid primary key default gen_random_uuid(),
  enrollment_id uuid not null references nurture_enrollments(id) on delete cascade,
  round         smallint not null default 1,
  day           smallint not null check (day between 0 and 7),
  message_id    uuid references nurture_messages(id) on delete set null,
  channel       text not null check (channel in ('auto', 'manual')),
  status        text not null check (status in ('sending', 'sent', 'failed', 'skipped')),
  error         text,
  body          text,
  sent_by       uuid references users(id) on delete set null,
  created_at    timestamptz not null default now()
);
create unique index if not exists nurture_sends_once
  on nurture_sends (enrollment_id, round, day) where status in ('sending', 'sent', 'skipped');
create index if not exists nurture_sends_created_idx on nurture_sends (created_at desc);

-- 4. Default copy (owner edits it in /admin/nurture). Placeholders: {name}
--    (first name), {firm}, {link} (finish-payment page if unpaid, else the app).
insert into nurture_messages (track, segment, day, body) values
  ('unpaid', 'all', 0, 'Hi {name}, welcome to DifAi! Your account is ready. Finish setting up your plan here and draft your first notice or petition in minutes: {link}'),
  ('unpaid', 'all', 1, 'Hi {name}, a quick tip: DifAi drafts legal notices, plaints, bail and writ petitions in Indian court formats. Tell it the facts and it writes the draft for you to check. Pick your plan to start: {link}'),
  ('unpaid', 'all', 3, 'Hi {name}, DifAi also tracks your eCourts cases by CNR and reminds you before each hearing, so your diary stays up to date. Your account is waiting: {link}'),
  ('unpaid', 'all', 5, 'Hi {name}, is anything stopping you from starting on DifAi? Reply here with your question and we will help you set up.'),
  ('unpaid', 'all', 7, 'Hi {name}, last reminder from DifAi this week. Your account is saved, and you can pick a plan any time to start drafting: {link}. Reply STOP if you do not want these messages.'),
  ('unpaid', 'chambers', 0, 'Hi {name}, welcome to DifAi! The Chambers plan gives your team 3 seats to draft and track cases together. Finish setting up {firm} here: {link}'),
  ('unpaid', 'firm', 0, 'Hi {name}, welcome to DifAi! The Firm plan gives {firm} 8 seats with shared drafts, cases and hearing reminders. Finish your set-up here: {link}'),
  ('paid', 'all', 0, 'Hi {name}, your DifAi plan is active. Start with your first draft: open DifAi, choose a draft type and type the facts in plain words: {link}'),
  ('paid', 'all', 1, 'Hi {name}, tip for today: add your cases by CNR number and DifAi will fetch the details from eCourts and remind you before each hearing: {link}'),
  ('paid', 'all', 3, 'Hi {name}, have you tried editing a draft with DifAi? Ask it to change a paragraph, add a ground or translate, and check the result before you file: {link}'),
  ('paid', 'all', 5, 'Hi {name}, DifAi is also on Android, so your cases and hearing dates are with you in court. Sign in with the same account. Any questions? Just reply here.'),
  ('paid', 'all', 7, 'Hi {name}, one week with DifAi! How is it going? Reply with anything you want us to improve; we read every message.'),
  ('paid', 'chambers', 1, 'Hi {name}, tip for today: invite your juniors to {firm} on DifAi so the whole chamber shares cases, drafts and hearing dates: {link}'),
  ('paid', 'firm', 1, 'Hi {name}, tip for today: invite your team to {firm} on DifAi so everyone shares cases, drafts and hearing dates: {link}'),
  ('student', 'all', 0, 'Hi {name}, welcome to DifAi! Learn how real notices and petitions are drafted in Indian court formats. Finish your set-up here: {link}'),
  ('student', 'all', 2, 'Hi {name}, a tip for moots and internships: ask DifAi to draft a notice or petition from a fact pattern, then compare it with your own draft: {link}'),
  ('student', 'all', 5, 'Hi {name}, DifAi explains the BNS, BNSS and other new criminal laws section by section. Useful for exams and internships: {link}'),
  ('student', 'all', 7, 'Hi {name}, how are you finding DifAi so far? Reply with any questions. Reply STOP if you do not want these messages.')
on conflict (track, segment, day) do nothing;
