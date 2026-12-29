/**
 * Case visibility (migration 0144) on the calendar side: hearings (lists,
 * calendar, by-id actions), the dashboards, limitation deadlines, the Court
 * Diary, coverage, reminders, the public calendar feed, and the jobs that tell
 * people about a case (hearing / diary reminders, the daily brief).
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hearingsRouter } from '../../routes/hearings.routes';
import { dashboardRouter } from '../../routes/dashboard.routes';
import { hearingsService } from '../hearings.service';
import { limitationsService } from '../limitations.service';
import { diaryService } from '../diary.service';
import { coverageService } from '../coverage.service';
import { remindersService } from '../reminders.service';
import { calendarFeedService } from '../calendar-feed.service';
import { sendDiaryReminders, sendUpcomingHearingReminders } from '../case-sync.service';
import { dailyBrief, istDay } from '../daily-brief.service';
import { getIntegrationSql } from '../../__tests__/integration-db';
import {
  addToCase, asUser, newCase, seedAccessFirm, setOwnCasesOnly, setPrivate, startApp,
  type AccessFirm, type TestApp,
} from '../../__tests__/access-harness';

const sql = () => getIntegrationSql();

let app: TestApp;
beforeAll(async () => {
  app = await startApp([['/hearings', hearingsRouter], ['/dashboard', dashboardRouter]]);
});
afterAll(() => app.close());

/** Local-calendar YYYY-MM-DD, as hearings.service reads "today". */
function localIso(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
const today = localIso();
const inDays = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return localIso(d); };
const now = new Date();

async function addHearing(f: AccessFirm, c: { id: string; title: string }, date = today): Promise<string> {
  const [h] = await sql()<{ id: string }[]>`
    insert into hearings (case_id, firm_id, case_label, hearing_time, court, purpose, status, hearing_date)
    values (${c.id}::uuid, ${f.firm.id}::uuid, ${c.title}, '10:30', 'City Civil Court', 'Arguments',
            ${date === today ? 'today' : 'upcoming'}::hearing_status, ${date}::date)
    returning id`;
  return h!.id;
}

const hIds = (r: { json: { items: Array<{ id: string }> } }) => r.json.items.map((h) => h.id).sort();

/** Every hearings read path, as one user: the ids each returns. */
async function hearingReads(u: AccessFirm['advA']) {
  const out: Record<string, string[]> = {};
  out.today = hIds(await app.call(u, 'GET', '/hearings/today'));
  out.list = hIds(await app.call(u, 'GET', '/hearings'));
  out.day = hIds(await app.call(u, 'GET', `/hearings/day/${today}`));
  out.range = hIds(await app.call(u, 'GET', `/hearings/range?from=${today}&to=${inDays(10)}`));
  const week = await app.call(u, 'GET', `/hearings/week?start=${today}`);
  out.week = week.json.hearings.map((h: { id: string }) => h.id).sort();
  const month = await app.call(u, 'GET', `/hearings/month?year=${now.getFullYear()}&month=${now.getMonth() + 1}`);
  out.month = month.json.hearings.map((h: { id: string }) => h.id).sort();
  return out;
}

function expectAllReads(reads: Record<string, string[]>, ids: string[]) {
  const want = [...ids].sort();
  for (const [k, v] of Object.entries(reads)) expect([k, v]).toEqual([k, want]);
}

const notes = (userId: string, like: string) =>
  sql()<{ title: string; body: string }[]>`
    select title, body from notifications where user_id = ${userId}::uuid and dedupe_key like ${like}`;

describe('both controls off (the default)', () => {
  it('every member sees every hearing, count and deadline, exactly as before', async () => {
    const f = await seedAccessFirm('CalDefault');
    const a = await newCase(f, 'CalDefault A v B', f.advA);
    const b = await newCase(f, 'CalDefault C v D', f.advB);
    const n = await newCase(f, 'CalDefault Nobody v E', null);
    const hs = [await addHearing(f, a), await addHearing(f, b), await addHearing(f, n)];
    await sql()`insert into limitations (firm_id, case_label, filing_type, deadline)
      values (${f.firm.id}::uuid, ${a.title}, 'Appeal', ${inDays(3)}::date)`;

    for (const u of [f.admin, f.admin2, f.advA, f.advB]) {
      expectAllReads(await hearingReads(u), hs);
      const d = await app.call(u, 'GET', '/dashboard/today');
      expect(d.status).toBe(200);
      expect(d.json.hearingsToday.map((h: { id: string }) => h.id).sort()).toEqual([...hs].sort());
      expect(d.json.practice.totalMatters).toBe(3);
      const s = await app.call(u, 'GET', '/dashboard');
      expect(s.json.hearings).toHaveLength(3);
      expect((await asUser(u.id, () => limitationsService.list(f.firm.id))).map((l) => l.caseLabel)).toEqual([a.title]);
    }
    // No request (a job) is not filtered either.
    expect(await hearingsService.listForDay(f.firm.id, today)).toHaveLength(3);
  });

  it('hearing reminders and diary reminders reach the same people as before', async () => {
    const f = await seedAccessFirm('CalRemDefault');
    const owned = await newCase(f, 'RemDefault Owned v X', f.advA);
    const nobody = await newCase(f, 'RemDefault Nobody v Y', null);
    await sql()`update cases set next_hearing = current_date + 2 where id in (${owned.id}::uuid, ${nobody.id}::uuid)`;
    await sendUpcomingHearingReminders({ caseId: owned.id });
    await sendUpcomingHearingReminders({ caseId: nobody.id });
    // Owned: the lead only. Owner-less: the firm's people.
    expect(await notes(f.advA.id, `hearing-reminder:${owned.id}:%`)).toHaveLength(1);
    expect(await notes(f.advB.id, `hearing-reminder:${owned.id}:%`)).toHaveLength(0);
    for (const u of [f.admin, f.admin2, f.advA, f.advB]) {
      expect(await notes(u.id, `hearing-reminder:${nobody.id}:%`)).toHaveLength(1);
    }

    const [e] = await sql()<{ id: string }[]>`
      insert into diary_entries (firm_id, entry_date, kind, case_label, next_hearing_date, reminder_offset_days)
      values (${f.firm.id}::uuid, current_date, 'hearing', ${nobody.title},
              (now() at time zone 'Asia/Kolkata')::date + 1, 1)
      returning id`;
    await sendDiaryReminders();
    for (const u of [f.admin, f.admin2, f.advA, f.advB]) {
      expect(await notes(u.id, `diary-reminder:${e!.id}:%`)).toHaveLength(1);
    }
  });
});

describe('a private case', () => {
  async function setup(label: string) {
    const f = await seedAccessFirm(label);
    const secret = await newCase(f, `${label} Secret v State`, f.advA);
    const open = await newCase(f, `${label} Open v X`, f.advB);
    await setPrivate(secret.id);
    await addToCase(secret.id, f.admin.id, 'observer'); // a member on the case
    return { f, secret, open };
  }

  it('its hearings are seen only by the people on it, on every calendar read', async () => {
    const { f, secret, open } = await setup('CalPriv');
    const hs = await addHearing(f, secret);
    const ho = await addHearing(f, open);
    for (const u of [f.advA, f.admin]) expectAllReads(await hearingReads(u), [hs, ho]);
    for (const u of [f.advB, f.admin2]) expectAllReads(await hearingReads(u), [ho]);
    // Service level, as each user.
    expect((await asUser(f.advB.id, () => hearingsService.listRange(f.firm.id, today, today))).map((h) => h.id)).toEqual([ho]);
    expect((await asUser(f.advA.id, () => hearingsService.listRange(f.firm.id, today, today))).map((h) => h.id).sort())
      .toEqual([hs, ho].sort());
  });

  it('a hearing on it is 404 by id for everyone else (assignee, edit, adjourn, delete, next date)', async () => {
    const { f, secret } = await setup('CalPrivId');
    const hs = await addHearing(f, secret, inDays(3));
    const body = { case: secret.title, time: '11:00', court: 'Hacked', purpose: 'P', status: 'upcoming', date: inDays(4) };

    expect((await app.call(f.advA, 'GET', `/hearings/${hs}/assignee`)).status).toBe(200);
    expect((await app.call(f.advB, 'GET', `/hearings/${hs}/assignee`)).status).toBe(404);
    // admin2 has matter.create, so these reach the case check.
    for (const [m, p, b] of [
      ['GET', `/hearings/${hs}/assignee`, undefined],
      ['PATCH', `/hearings/${hs}`, body],
      ['POST', `/hearings/${hs}/adjourn`, { to: inDays(9) }],
      ['PUT', `/hearings/${hs}/assignee`, { userId: f.admin2.id }],
      ['DELETE', `/hearings/${hs}`, undefined],
      ['POST', '/hearings', { ...body, caseId: secret.id }],
      ['POST', '/hearings/next-date', { caseId: secret.id, to: inDays(9), heardOn: inDays(3) }],
    ] as const) {
      const r = await app.call(f.admin2, m, p, b);
      expect([m, p, r.status]).toEqual([m, p, 404]);
    }
    // Service level for advB too.
    await expect(asUser(f.advB.id, () => hearingsService.update(hs, body as never, f.firm.id))).rejects.toMatchObject({ status: 404 });
    await expect(asUser(f.advB.id, () => hearingsService.remove(hs, f.firm.id))).rejects.toMatchObject({ status: 404 });

    // Nothing changed, nothing was added to the case.
    const rows = await sql()<{ id: string; court: string; outcome: string | null }[]>`
      select id, court, outcome from hearings where case_id = ${secret.id}::uuid`;
    expect(rows).toEqual([{ id: hs, court: 'City Civil Court', outcome: null }]);
    // A typed name that matches the hidden case makes a new matter instead.
    const made = await asUser(f.admin2.id, () => hearingsService.create(
      { case: secret.title, time: '10:00', court: 'C', purpose: 'P', status: 'upcoming', date: inDays(5) }, f.firm.id));
    const [madeRow] = await sql()<{ case_id: string }[]>`select case_id from hearings where id = ${String(made.id)}::uuid`;
    expect(madeRow?.case_id).toBeTruthy();
    expect(madeRow?.case_id).not.toBe(secret.id);
    // The lead can still do all of it.
    expect((await app.call(f.admin, 'PATCH', `/hearings/${hs}`, body)).status).toBe(200);
  });

  it('dashboards leave out its hearings, matter counts and deadlines', async () => {
    const { f, secret, open } = await setup('CalDash');
    const hs = await addHearing(f, secret);
    const ho = await addHearing(f, open);
    await sql()`insert into limitations (firm_id, case_label, filing_type, deadline)
      values (${f.firm.id}::uuid, ${secret.title}, 'Appeal', ${inDays(3)}::date),
             (${f.firm.id}::uuid, ${open.title}, 'Revision', ${inDays(4)}::date)`;

    const lim = (j: { attention: Array<{ key: string; count: number; items: Array<{ label: string }> }> }) =>
      j.attention.find((g) => g.key === 'limitations');
    const seen = await app.call(f.advA, 'GET', '/dashboard/today');
    expect(seen.json.hearingsToday.map((h: { id: string }) => h.id).sort()).toEqual([hs, ho].sort());
    expect(seen.json.practice.totalMatters).toBe(2);
    expect(lim(seen.json)?.count).toBe(2);
    for (const u of [f.advB, f.admin2]) {
      const d = await app.call(u, 'GET', '/dashboard/today');
      expect(d.json.hearingsToday.map((h: { id: string }) => h.id)).toEqual([ho]);
      expect(d.json.practice.totalMatters).toBe(1);
      expect(d.json.practice.activeMatters).toBe(1);
      const g = lim(d.json);
      if (g) {
        expect(g.count).toBe(1);
        expect(g.items.map((i) => i.label)).toEqual([open.title]);
      }
      const s = await app.call(u, 'GET', '/dashboard');
      expect(s.json.hearings.map((h: { id: string }) => h.id)).toEqual([ho]);
    }
  });

  it('limitation deadlines and diary entries on it are hidden and 404 by id', async () => {
    const { f, secret, open } = await setup('CalLim');
    const [ls] = await sql()<{ id: string }[]>`insert into limitations (firm_id, case_label, filing_type, deadline)
      values (${f.firm.id}::uuid, ${secret.title}, 'Appeal', ${inDays(30)}::date) returning id`;
    await sql()`insert into limitations (firm_id, case_label, filing_type, deadline)
      values (${f.firm.id}::uuid, ${open.title}, 'Revision', ${inDays(31)}::date),
             (${f.firm.id}::uuid, 'Not yet a matter', 'Suit', ${inDays(32)}::date)`;
    const labels = async (uid: string) => (await asUser(uid, () => limitationsService.list(f.firm.id))).map((l) => l.caseLabel);
    expect(await labels(f.advA.id)).toEqual([secret.title, open.title, 'Not yet a matter']);
    for (const u of [f.advB, f.admin2]) {
      expect(await labels(u.id)).toEqual([open.title, 'Not yet a matter']);
      expect(await asUser(u.id, () => limitationsService.update(ls!.id, { forum: 'X' }, f.firm.id))).toBeUndefined();
      expect(await asUser(u.id, () => limitationsService.remove(ls!.id, f.firm.id))).toBe(false);
    }

    // Diary: filed under the case (by id) and named only by title.
    const byId = await asUser(f.advA.id, () => diaryService.create({
      date: today, time: '', kind: 'hearing', caseLabel: secret.title, caseId: secret.id, cnr: '', detail: 'Heard', forum: '', bench: '',
      nextHearingDate: null, reminderOffsetDays: null,
    } as never, f.firm.id));
    const [byLabel] = await sql()<{ id: string }[]>`insert into diary_entries (firm_id, entry_date, kind, case_label)
      values (${f.firm.id}::uuid, current_date, 'filing', ${secret.title}) returning id`;
    await sql()`insert into diary_entries (firm_id, entry_date, kind, case_label)
      values (${f.firm.id}::uuid, current_date, 'filing', ${open.title})`;
    const entries = async (uid: string) => (await asUser(uid, () => diaryService.list(f.firm.id))).map((e) => e.id);
    expect(await entries(f.advA.id)).toEqual(expect.arrayContaining([byId.id, byLabel!.id]));
    for (const u of [f.advB, f.admin2]) {
      const mine = await entries(u.id);
      expect(mine).toHaveLength(1);
      expect(mine).not.toContain(byId.id);
      expect(mine).not.toContain(byLabel!.id);
      for (const id of [byId.id, byLabel!.id]) {
        expect(await asUser(u.id, () => diaryService.getWithAttachment(id, f.firm.id))).toBeNull();
        expect(await asUser(u.id, () => diaryService.update(id, { detail: 'Hacked' }, f.firm.id))).toBeUndefined();
        expect(await asUser(u.id, () => diaryService.remove(id, f.firm.id))).toBe(false);
      }
      // Filing a new entry under the hidden case: not found.
      await expect(asUser(u.id, () => diaryService.create({
        date: today, time: '', kind: 'hearing', caseLabel: 'x', caseId: secret.id, cnr: '', detail: '', forum: '', bench: '',
      } as never, f.firm.id))).rejects.toMatchObject({ status: 404 });
    }
    expect((await asUser(f.advA.id, () => diaryService.getWithAttachment(byId.id, f.firm.id)))?.detail).toBe('Heard');
  });

  it('coverage requests and reminders on it are hidden; new ones are refused', async () => {
    const { f, secret } = await setup('CalCov');
    const cov = await asUser(f.advA.id, () => coverageService.create({
      firmId: f.firm.id, requestedBy: f.advA.id, caseId: secret.id, caseLabel: secret.title,
      court: 'City Civil Court', hearingDate: inDays(2), hearingTime: '10:30', purpose: 'Arguments',
    } as never));
    expect((await asUser(f.admin.id, () => coverageService.list({ firmId: f.firm.id } as never))).map((c) => c.id)).toContain(cov.id);
    for (const u of [f.advB, f.admin2]) {
      expect((await asUser(u.id, () => coverageService.list({ firmId: f.firm.id } as never))).map((c) => c.id)).not.toContain(cov.id);
      await expect(asUser(u.id, () => coverageService.get(cov.id, f.firm.id))).rejects.toMatchObject({ status: 404 });
      await expect(asUser(u.id, () => coverageService.claim(cov.id, u.id, f.firm.id))).rejects.toMatchObject({ status: 404 });
      await expect(asUser(u.id, () => remindersService.create(u.id, f.firm.id, {
        caseId: secret.id, title: 'Peek', remindAt: new Date(Date.now() + 3600_000).toISOString(),
      }))).rejects.toMatchObject({ status: 404 });
    }
  });

  it('the calendar feed (fetched with a token, no login) lists only what its owner may see', async () => {
    const { f, secret, open } = await setup('CalFeed');
    await addHearing(f, secret, inDays(2));
    await addHearing(f, open, inDays(2));
    const tokA = await calendarFeedService.enable(f.advA.id, false);
    const tokB = await calendarFeedService.enable(f.advB.id, false);
    // Called with no viewer, exactly like the public route.
    const feedA = await calendarFeedService.feed(f.advA.id, tokA);
    const feedB = await calendarFeedService.feed(f.advB.id, tokB);
    expect(feedA).toContain(secret.title);
    expect(feedA).toContain(open.title);
    expect(feedB).toContain(open.title);
    expect(feedB).not.toContain(secret.title);
  });

  it('reminders about it go only to people who may see it', async () => {
    const { f, secret } = await setup('CalRem');
    // An owner-less private case: the firm's people are the fallback, and
    // only admin (on it as observer) may see it.
    const lone = await newCase(f, 'CalRem Lone v Z', null);
    await setPrivate(lone.id);
    await addToCase(lone.id, f.admin.id, 'observer');
    await sql()`update cases set next_hearing = current_date + 2 where id in (${secret.id}::uuid, ${lone.id}::uuid)`;
    await sendUpcomingHearingReminders({ caseId: secret.id });
    await sendUpcomingHearingReminders({ caseId: lone.id });
    expect(await notes(f.advA.id, `hearing-reminder:${secret.id}:%`)).toHaveLength(1);
    expect(await notes(f.admin.id, `hearing-reminder:${lone.id}:%`)).toHaveLength(1);
    for (const u of [f.admin2, f.advA, f.advB]) {
      expect(await notes(u.id, `hearing-reminder:${lone.id}:%`)).toHaveLength(0);
    }
    for (const u of [f.admin2, f.advB]) {
      expect(await notes(u.id, `hearing-reminder:${secret.id}:%`)).toHaveLength(0);
    }

    // Court Diary "remind N days before" on an entry naming the private case.
    const [e] = await sql()<{ id: string }[]>`
      insert into diary_entries (firm_id, entry_date, kind, case_label, next_hearing_date, reminder_offset_days)
      values (${f.firm.id}::uuid, current_date, 'hearing', ${secret.title},
              (now() at time zone 'Asia/Kolkata')::date + 1, 1)
      returning id`;
    await sendDiaryReminders();
    for (const u of [f.advA, f.admin]) expect(await notes(u.id, `diary-reminder:${e!.id}:%`)).toHaveLength(1);
    for (const u of [f.advB, f.admin2]) expect(await notes(u.id, `diary-reminder:${e!.id}:%`)).toHaveLength(0);
  });

  it('the daily brief never names it to someone who may not see it', async () => {
    const f = await seedAccessFirm('CalBrief');
    const day = istDay(new Date());
    const secret = await newCase(f, 'CalBrief Secret v X', null);
    const open = await newCase(f, 'CalBrief Open v Y', null);
    await setPrivate(secret.id);
    await addToCase(secret.id, f.admin.id, 'observer');
    await sql()`update cases set next_hearing = ${day}::date where id in (${secret.id}::uuid, ${open.id}::uuid)`;
    await sql()`update users set status = 'active' where firm_id = ${f.firm.id}::uuid`;
    await dailyBrief.sendMorning();
    const brief = async (uid: string) => (await notes(uid, `brief:morning:${day}`))[0]?.body ?? '';
    const adminBrief = await brief(f.admin.id);
    expect(adminBrief).toContain(open.title);
    expect(adminBrief).toContain(secret.title);
    for (const u of [f.admin2, f.advA, f.advB]) {
      const b = await brief(u.id);
      expect(b).toContain(open.title);
      expect(b).not.toContain(secret.title);
    }
  });
});

describe('"Advocates see only their own cases"', () => {
  it('advocates see hearings and counts of their own cases; admins see every non-private one', async () => {
    const f = await seedAccessFirm('CalOwn');
    const a = await newCase(f, 'CalOwn A v B', f.advA);
    const b = await newCase(f, 'CalOwn C v D', f.advB);
    const n = await newCase(f, 'CalOwn Nobody v E', null);
    const p = await newCase(f, 'CalOwn Private v F', f.admin);
    await setPrivate(p.id);
    const [ha, hb, hn, hp] = [await addHearing(f, a), await addHearing(f, b), await addHearing(f, n), await addHearing(f, p)];
    await setOwnCasesOnly(f.firm.id);

    expectAllReads(await hearingReads(f.advA), [ha]);
    expectAllReads(await hearingReads(f.advB), [hb]);
    expectAllReads(await hearingReads(f.admin), [ha, hb, hn, hp]);
    expectAllReads(await hearingReads(f.admin2), [ha, hb, hn]);
    expect((await app.call(f.advB, 'GET', `/hearings/${ha}/assignee`)).status).toBe(404);
    expect((await app.call(f.advB, 'GET', '/dashboard/today')).json.practice.totalMatters).toBe(1);
    expect((await app.call(f.admin2, 'GET', '/dashboard/today')).json.practice.totalMatters).toBe(3);
    expect((await app.call(f.admin, 'GET', '/dashboard/today')).json.practice.totalMatters).toBe(4);

    // Put on a case (observer): its hearings appear.
    await addToCase(n.id, f.advB.id, 'observer');
    expectAllReads(await hearingReads(f.advB), [hb, hn]);

    // The feed follows the same rule for its owner.
    const tok = await calendarFeedService.enable(f.advA.id, false);
    const feed = await calendarFeedService.feed(f.advA.id, tok);
    expect(feed).toContain(a.title);
    expect(feed).not.toContain(b.title);
  });
});
