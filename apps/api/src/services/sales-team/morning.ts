/**
 * The 8:30 morning email for the sales team (jobs.service 'sales.morning',
 * Mon-Sat 08:30 IST; build-docs/features/sales-team.md, Phase 2, 0172).
 *
 * - Off for everyone when platform_settings.sales_team.morningEmail is false.
 * - Goes to sales staff who are active (users.status), not removed, have set
 *   a password, have the email on (sales_staff.morning_email), work today
 *   (their own work days, or the company's Mon-Sat: hours.ts) and are not on
 *   time off today. Superadmins get none (no staff row).
 * - Retries: morningJob() throws when any send failed (after trying everyone),
 *   so pg-boss runs it again (jobs.service: 3 retries, 5 min apart). The
 *   claims stop duplicates. From 10:00 IST a run sends nothing and logs
 *   it: the working day has started and Today in /sales has the same list.
 * - Once per person per day: the day is claimed with sales_morning_sent
 *   (insert ... on conflict do nothing returning) and the email goes only
 *   when this run made the claim. When sending fails, the claim is removed,
 *   so a rerun can try again.
 * - A rep: today's meetings, tasks due today and overdue, follow-ups due,
 *   deals waiting for Accept, the number of unanswered replies. A rep with
 *   nothing at all gets no email.
 * - A manager: their own day, then the team: yesterday's numbers (the last
 *   working day: Saturday on a Monday), today's meetings per person, who is
 *   off today, and what slipped. A manager always gets one.
 * - Phone numbers: never in full. Lists carry the masked number only, and
 *   any long run of digits in free text is masked too.
 */
import type { SalesToday, SalesTodayItem } from '@lexdraft/types';
import { env } from '../../env';
import { logger } from '../../logger';
import { emailService } from '../email.service';
import { sqlOrThrow } from '../sales/leads.repo';
import { hoursOrCompany, istMinuteOfDay, istWeekday } from './hours';
import { MEETING_MODES } from './meetings';
import { addDays, istDay, istStart, salesNumbers } from './numbers';
import { maskPhone, readTeamSettings, type Viewer } from './scope';
import { missed, today } from './today';

const TZ = 'Asia/Kolkata';
const dateFmt = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, weekday: 'short', day: 'numeric', month: 'short' });
const timeFmt = new Intl.DateTimeFormat('en-IN', { timeZone: TZ, hour: 'numeric', minute: '2-digit', hour12: true });
const weekdayFmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'long' });

/** "Wed 31 Dec" (no comma). */
const fmtDate = (d: Date) => dateFmt.format(d).replace(',', '');
const fmtTime = (d: Date | string) => timeFmt.format(new Date(d)).replace(/\s?(am|pm)/i, (m) => ` ${m.trim().toLowerCase()}`);
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Masks anything that looks like a phone number in free text (names, addresses, titles). */
export function scrubPhones(text: string): string {
  return text.replace(/\+?\d[\d\s-]{8,}\d/g, (m) => (m.replace(/\D/g, '').length >= 10 ? maskPhone(m) : m));
}
const esc = (s: string) => scrubPhones(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export interface MorningPerson { id: string; name: string; email: string; role: 'rep' | 'manager' }

export interface TeamDay {
  /** Label of the day the numbers are for: 'Yesterday' or 'Saturday'. */
  numbersDay: string;
  numbers: { assigned: number; accepted: number; meetingsHeld: number; won: number };
  meetings: Array<{ name: string; times: string[] }>;
  off: string[];
  missed: { notAccepted: number; formsMissing: number; unanswered: number; unassigned: number };
}

export interface MorningEmail { to: string; subject: string; body: string; html: string }

// ---- what goes in it -------------------------------------------------------

const modeOf = (key: string) => MEETING_MODES.find((m) => m.key === key)?.label ?? key;

function meetingLine(i: SalesTodayItem): { when: string; text: string } {
  const m = i.meeting!;
  const where = (m.mode === 'VISIT' || m.mode === 'EVENT') && m.address ? m.address : modeOf(m.mode).toLowerCase();
  return { when: fmtTime(m.startsAt), text: `${m.leadName}, ${modeOf(m.mode)}: ${where}` };
}

function itemLine(i: SalesTodayItem): string {
  const who = i.leadName ? `${i.leadName}${i.phoneMasked ? ` (${i.phoneMasked})` : ''}` : '';
  if (i.kind === 'task') return `${i.overdue ? 'Overdue: ' : ''}${i.title}${i.leadName && !i.title.includes(i.leadName) ? ` (${i.leadName})` : ''}`;
  if (i.kind === 'follow_up') return `${i.overdue ? 'Overdue: ' : ''}Follow up ${who}`;
  if (i.kind === 'accept') return `Accept ${who}`;
  return i.title;
}

interface Section { title: string; lines: Array<{ when?: string; text: string }>; empty?: string }

function ownSections(day: SalesToday): Section[] {
  const by = (k: SalesTodayItem['kind']) => day.items.filter((i) => i.kind === k);
  const sections: Section[] = [
    { title: "Today's meetings", lines: by('meeting').map(meetingLine), empty: 'No meetings today.' },
    { title: 'Tasks due today and overdue', lines: by('task').map((i) => ({ text: itemLine(i) })), empty: 'No tasks.' },
    { title: 'Follow-ups due', lines: by('follow_up').map((i) => ({ text: itemLine(i) })) },
    { title: 'Waiting for you to accept', lines: by('accept').map((i) => ({ text: itemLine(i) })) },
  ];
  if (day.counts.replies) {
    sections.push({ title: 'Replies', lines: [{ text: `${plural(day.counts.replies, 'customer')} wrote and no one has answered yet.` }] });
  }
  return sections.filter((s) => s.lines.length || s.empty);
}

function teamSections(t: TeamDay): Section[] {
  return [
    {
      title: `${t.numbersDay}'s numbers`,
      lines: [{
        text: `${plural(t.numbers.assigned, 'deal')} given, ${t.numbers.accepted} accepted, `
          + `${plural(t.numbers.meetingsHeld, 'meeting')} held, ${t.numbers.won} won`,
      }],
    },
    {
      title: "Today's meetings by person",
      lines: t.meetings.map((p) => ({ text: `${p.name}: ${plural(p.times.length, 'meeting')} (${p.times.join(', ')})` })),
      empty: 'No meetings booked for today.',
    },
    { title: 'Off today', lines: t.off.map((n) => ({ text: n })), empty: 'Everyone is in today.' },
    {
      title: 'What slipped',
      lines: [
        { text: `Not accepted: ${t.missed.notAccepted}` },
        { text: `Meeting forms missing: ${t.missed.formsMissing}` },
        { text: `Replies not answered: ${t.missed.unanswered}` },
        { text: `Deals with no one: ${t.missed.unassigned}` },
      ],
    },
  ];
}

function hasAnything(day: SalesToday): boolean {
  const c = day.counts;
  return c.meetings + c.tasks + c.followUps + c.replies + c.accept > 0;
}

/** Puts the email together. Pure: the tests preview it. */
export function renderMorningEmail(o: { person: MorningPerson; day: SalesToday; team?: TeamDay | null; now: Date; siteUrl: string }): MorningEmail {
  const { person, day, team, now } = o;
  const url = `${o.siteUrl.replace(/\/$/, '')}/sales`;
  const first = person.name.trim().split(/\s+/)[0] ?? person.name;
  const extra = day.counts.accept ? `, ${day.counts.accept} to accept` : '';
  const subject = `Your day, ${fmtDate(now)}: ${plural(day.counts.meetings, 'meeting')}, ${plural(day.counts.tasks, 'task')}${extra}`;
  const own = ownSections(day);
  const teamPart = team ? teamSections(team) : [];

  const textOf = (s: Section) => [
    s.title.toUpperCase(),
    ...(s.lines.length ? s.lines.map((l) => `- ${l.when ? `${l.when}  ` : ''}${scrubPhones(l.text)}`) : [s.empty ?? '']),
  ].join('\n');
  const body = [
    `Good morning ${scrubPhones(first)},`,
    '',
    `Here is your day, ${fmtDate(now)}.`,
    '',
    ...own.map(textOf).flatMap((t) => [t, '']),
    ...(team ? ['THE TEAM', '', ...teamPart.map(textOf).flatMap((t) => [t, ''])] : []),
    `Open DifAi Sales: ${url}`,
    '',
    'You get this email at 8:30 on working days. Turn it off on your page in DifAi Sales (Me).',
  ].join('\n');

  const sectionHtml = (s: Section) => `
    <tr><td style="padding:18px 0 6px;font-size:11px;font-weight:600;letter-spacing:0.08em;text-transform:uppercase;color:#6b6b6b;">${esc(s.title)}</td></tr>
    ${s.lines.length
      ? s.lines.map((l) => `<tr><td style="padding:7px 0;border-top:1px solid #ececec;font-size:14.5px;line-height:1.45;color:#111;">${l.when ? `<b style="display:inline-block;min-width:76px;">${esc(l.when)}</b>` : ''}${esc(l.text)}</td></tr>`).join('')
      : `<tr><td style="padding:7px 0;border-top:1px solid #ececec;font-size:14px;color:#6b6b6b;">${esc(s.empty ?? '')}</td></tr>`}`;
  const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(subject)}</title></head>
<body style="margin:0;padding:0;background:#f4f4f2;font-family:ui-sans-serif,system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f2;"><tr><td align="center" style="padding:20px 10px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid #e4e4e0;border-radius:12px;">
<tr><td style="padding:22px 20px 4px;">
  <div style="font-size:12px;font-weight:600;letter-spacing:0.1em;text-transform:uppercase;color:#6b6b6b;">DifAi Sales</div>
  <h1 style="margin:6px 0 0;font-size:22px;line-height:1.3;color:#111;font-weight:600;">Good morning ${esc(first)}</h1>
  <p style="margin:6px 0 0;font-size:14.5px;color:#3a3a3a;">Here is your day, ${esc(fmtDate(now))}.</p>
</td></tr>
<tr><td style="padding:0 20px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">
  ${own.map(sectionHtml).join('')}
  ${team ? `<tr><td style="padding:26px 0 0;font-size:17px;font-weight:600;color:#111;">The team</td></tr>${teamPart.map(sectionHtml).join('')}` : ''}
</table></td></tr>
<tr><td style="padding:22px 20px 8px;">
  <a href="${esc(url)}" style="display:inline-block;background:#111;color:#ffffff;text-decoration:none;font-weight:600;font-size:15px;padding:13px 22px;border-radius:8px;">Open DifAi Sales</a>
</td></tr>
<tr><td style="padding:10px 20px 20px;font-size:12px;line-height:1.5;color:#6b6b6b;">You get this email at 8:30 on working days. Turn it off on your page in DifAi Sales (Me).</td></tr>
</table></td></tr></table></body></html>`;
  return { to: person.email, subject, body, html };
}

// ---- reading the day -------------------------------------------------------

/** The day the team numbers are for: yesterday, or Saturday on a Monday. */
function lastWorkingDay(todayIst: string): { day: string; label: string } {
  const dow = new Date(`${todayIst}T00:00:00Z`).getUTCDay();
  if (dow === 1) { const d = addDays(todayIst, -2); return { day: d, label: weekdayFmt.format(new Date(`${d}T00:00:00Z`)) }; }
  return { day: addDays(todayIst, -1), label: 'Yesterday' };
}

export async function teamDay(manager: Viewer, now: Date): Promise<TeamDay> {
  const sql = sqlOrThrow();
  const todayIst = istDay(now);
  const last = lastWorkingDay(todayIst);
  const start = istStart(todayIst);
  const end = istStart(addDays(todayIst, 1));
  const [nums, slipped, meetings, off] = await Promise.all([
    salesNumbers(manager, { from: last.day, to: last.day }, now),
    missed(manager, now),
    sql<{ name: string; starts_at: Date }[]>`
      select coalesce(u.name, 'No one') as name, m.starts_at from crm_meetings m left join users u on u.id = m.assigned_to_id
      where m.status = 'SCHEDULED' and m.starts_at >= ${start} and m.starts_at < ${end}
      order by u.name nulls last, m.starts_at`,
    sql<{ name: string }[]>`
      select distinct u.name from sales_time_off o join users u on u.id = o.user_id
      left join sales_staff s on s.user_id = u.id
      where o.cancelled_at is null and o.starts_on <= ${todayIst}::date and o.ends_on >= ${todayIst}::date
        and (s.user_id is null or s.removed_at is null)
      order by u.name`,
  ]);
  const byPerson = new Map<string, string[]>();
  for (const m of meetings) byPerson.set(m.name, [...(byPerson.get(m.name) ?? []), fmtTime(m.starts_at)]);
  return {
    numbersDay: last.label,
    numbers: { assigned: nums.total.assigned, accepted: nums.total.accepted, meetingsHeld: nums.total.meetingsHeld, won: nums.total.won },
    meetings: [...byPerson].map(([name, times]) => ({ name, times })),
    off: off.map((r) => r.name),
    missed: {
      notAccepted: slipped.notAccepted.length, formsMissing: slipped.noOutcome.length,
      unanswered: slipped.unanswered.length, unassigned: slipped.unassigned.length,
    },
  };
}

/** The email for one person, or null when a rep has nothing today. Used by the job and by previews. */
export async function buildMorningEmail(person: MorningPerson, now = new Date()): Promise<MorningEmail | null> {
  const day = await today({ id: person.id, role: 'rep' }, now);
  const team = person.role === 'manager' ? await teamDay({ id: person.id, role: 'manager' }, now) : null;
  if (!team && !hasAnything(day)) return null;
  return renderMorningEmail({ person, day, team, now, siteUrl: env.webPublicBaseUrl });
}

/** Who gets it today. */
export async function morningRecipients(now = new Date()): Promise<MorningPerson[]> {
  const sql = sqlOrThrow();
  const todayIst = istDay(now);
  const weekday = istWeekday(now);
  const rows = await sql<Array<MorningPerson & { work_hours: unknown }>>`
    select u.id, u.name, u.email, u.sales_role as role, s.work_hours
    from users u join sales_staff s on s.user_id = u.id
    where u.sales_role is not null and u.status = 'active' and s.removed_at is null
      and s.password_set_at is not null and s.morning_email
      and not exists (
        select 1 from sales_time_off o
        where o.user_id = u.id and o.cancelled_at is null and o.starts_on <= ${todayIst}::date and o.ends_on >= ${todayIst}::date)
    order by u.name, u.id`;
  // Not their working day (their own hours, or the company's when they have none).
  return rows
    .filter((r) => hoursOrCompany(r.work_hours).days.includes(weekday))
    .map(({ id, name, email, role }) => ({ id, name, email, role }));
}

/** From this time (IST, minutes after midnight) a run sends nothing. */
export const MORNING_CUTOFF_MIN = 10 * 60;

export interface MorningRun {
  off: boolean;
  /** Run at or after 10:00 IST: nothing sent. */
  late: boolean;
  recipients: number;
  sent: number;
  /** A rep with nothing today. */
  nothingToday: number;
  /** Someone else (another run) had already claimed today. */
  alreadySent: number;
  failed: number;
}

export async function runMorningEmail(now = new Date()): Promise<MorningRun> {
  const out: MorningRun = { off: false, late: false, recipients: 0, sent: 0, nothingToday: 0, alreadySent: 0, failed: 0 };
  if (!(await readTeamSettings()).morningEmail) {
    logger.info({ ...out, off: true }, 'sales.morning: switched off');
    return { ...out, off: true };
  }
  if (istMinuteOfDay(now) >= MORNING_CUTOFF_MIN) {
    logger.warn({ ...out, late: true, at: now.toISOString() }, 'sales.morning: after 10:00 IST, not sending (the day has started)');
    return { ...out, late: true };
  }
  const sql = sqlOrThrow();
  const day = istDay(now);
  const people = await morningRecipients(now);
  out.recipients = people.length;
  for (const person of people) {
    try {
      const mail = await buildMorningEmail(person, now);
      if (!mail) { out.nothingToday++; continue; }
      const claimed = await sql`
        insert into sales_morning_sent (user_id, day) values (${person.id}::uuid, ${day}::date)
        on conflict do nothing returning user_id`;
      if (!claimed.length) { out.alreadySent++; continue; }
      let ok = false;
      try { ok = await emailService.send(mail); } catch (err) { logger.warn({ err, userId: person.id }, 'sales.morning: send threw'); }
      if (ok) { out.sent++; continue; }
      out.failed++;
      await sql`delete from sales_morning_sent where user_id = ${person.id}::uuid and day = ${day}::date`;
    } catch (err) {
      out.failed++;
      logger.error({ err, userId: person.id }, 'sales.morning: failed for one person');
    }
  }
  logger.info(out, 'sales.morning complete');
  return out;
}

export class MorningEmailFailed extends Error {
  constructor(readonly run: MorningRun) {
    super(`sales.morning: ${run.failed} email(s) failed; the job will retry`);
  }
}

/** The job: one run, then a throw when any send failed, so pg-boss retries it. */
export async function morningJob(now = new Date()): Promise<MorningRun> {
  const run = await runMorningEmail(now);
  if (run.failed > 0) throw new MorningEmailFailed(run);
  return run;
}
