import type { SalesCalendar, SalesMeeting, SalesTimeOff, SalesWorkHours } from '@lexdraft/types';
import { dayKey } from '../format';

// Pure date and layout helpers for the team calendar. Every day is an India
// time (IST) date, YYYY-MM-DD, whatever the phone's clock says.

const IST_MS = 5.5 * 3_600_000;
const DAY_MS = 86_400_000;
const pad = (n: number) => String(n).padStart(2, '0');
const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const todayYmd = (now = new Date()) => dayKey(now);
export const addDays = (ymd: string, n: number) => new Date(Date.parse(`${ymd}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
export const weekdayOf = (ymd: string) => new Date(`${ymd}T00:00:00Z`).getUTCDay();
/** The Monday of the week holding this day. */
export const mondayOf = (ymd: string) => addDays(ymd, -((weekdayOf(ymd) + 6) % 7));

export interface StripDay { ymd: string; dow: string; date: number; today: boolean; selected: boolean; meetings: number }

/** Monday to Sunday of the selected day's week, with a count of meetings for the dot. */
export function weekStrip(selected: string, meetings: SalesMeeting[], now = new Date()): StripDay[] {
  const mon = mondayOf(selected);
  const today = todayYmd(now);
  const counts = new Map<string, number>();
  for (const m of meetings) counts.set(dayKey(m.startsAt), (counts.get(dayKey(m.startsAt)) ?? 0) + 1);
  return Array.from({ length: 7 }, (_, i) => {
    const ymd = addDays(mon, i);
    return { ymd, dow: DOW[weekdayOf(ymd)]!, date: Number(ymd.slice(8)), today: ymd === today, selected: ymd === selected, meetings: counts.get(ymd) ?? 0 };
  });
}

/** "30 Dec – 5 Jan", "5–11 Jan". */
export function weekLabel(monday: string): string {
  const sun = addDays(monday, 6);
  const [am, ad] = [Number(monday.slice(5, 7)), Number(monday.slice(8))];
  const [bm, bd] = [Number(sun.slice(5, 7)), Number(sun.slice(8))];
  return am === bm ? `${ad}–${bd} ${MONTHS[am - 1]}` : `${ad} ${MONTHS[am - 1]} – ${bd} ${MONTHS[bm - 1]}`;
}
/** "Wed 30 Dec". */
export const dayLabel = (ymd: string) => `${DOW[weekdayOf(ymd)]} ${Number(ymd.slice(8))} ${MONTHS[Number(ymd.slice(5, 7)) - 1]}`;

/** Cancelled and moved meetings stay off the calendar (their new time is its own meeting). */
export const onCalendar = (m: SalesMeeting) => m.status !== 'CANCELLED' && m.status !== 'RESCHEDULED';

export const meetingsOn = (meetings: SalesMeeting[], ymd: string) =>
  meetings.filter((m) => dayKey(m.startsAt) === ymd).sort((a, b) => a.startsAt.localeCompare(b.startsAt));
export const offOn = (timeOff: SalesTimeOff[], ymd: string) => timeOff.filter((t) => t.startsOn <= ymd && ymd <= t.endsOn);

/** "Priya is off today", "You are off on this day". */
export function offBanner(t: SalesTimeOff, ymd: string, meId: string | undefined, now = new Date()): string {
  const when = ymd === todayYmd(now) ? 'today' : 'on this day';
  return t.userId === meId ? `You are off ${when}` : `${t.userName} is off ${when}`;
}

// ---- colours: one per person, by their place in SalesCalendar.people --------

export const PALETTE_SIZE = 8;
/** 0-7, or 'none' for an unassigned meeting or someone not in the list. */
export function colourOf(people: SalesCalendar['people'], userId: string | null): number | 'none' {
  const i = userId ? people.findIndex((p) => p.id === userId) : -1;
  return i < 0 ? 'none' : i % PALETTE_SIZE;
}

// ---- the week grid --------------------------------------------------------------

/** IST minutes since midnight. */
export const istMinutes = (iso: string) => {
  const t = new Date(new Date(iso).getTime() + IST_MS);
  return t.getUTCHours() * 60 + t.getUTCMinutes();
};

/** Hours shown: 09:00-20:00, wider when a meeting or the hours need it (whole hours). */
export function gridHours(meetings: SalesMeeting[], hours?: SalesWorkHours | null): { start: number; end: number } {
  let start = 9 * 60;
  let end = 20 * 60;
  if (hours) {
    start = Math.min(start, Number(hours.from.slice(0, 2)) * 60);
    end = Math.max(end, Math.ceil((Number(hours.to.slice(0, 2)) * 60 + Number(hours.to.slice(3))) / 60) * 60);
  }
  for (const m of meetings) {
    const s = istMinutes(m.startsAt);
    start = Math.min(start, Math.floor(s / 60) * 60);
    // Room for the block's smallest height, so a late meeting stays inside the grid.
    end = Math.max(end, Math.min(24 * 60, Math.ceil((s + Math.max(m.durationMin, MIN_BLOCK_MIN)) / 60) * 60));
  }
  return { start, end };
}

/** A block is never shorter than this many minutes (two lines, a 44 px tap target at 52 px an hour); the CSS min-height matches. */
export const MIN_BLOCK_MIN = 51;

/**
 * At most this many meetings side by side in a day column; the rest go behind a "+N more" chip.
 * Two: a day column is about 130 px on a laptop, and a third of that is too narrow for a name.
 */
export const MAX_LANES = 2;

/** A name for a grid block: without "Adv." and the like, which take the little room there is (the label keeps the full name). */
export const gridName = (name: string) => name.replace(/^(?:adv(?:ocate)?|dr|mr|mrs|ms|smt|shri|sri)\.?\s+(?=\S)/i, '') || name;

export interface Placed {
  meeting: SalesMeeting;
  /** 0 = Monday ... 6 = Sunday. */
  col: number;
  /** Percent of the column height. */
  top: number;
  height: number;
  /** Side by side when meetings overlap: lane of lanes (never more than MAX_LANES). */
  lane: number;
  lanes: number;
  /** A "+N more" chip in place of a block: the meetings it stands for (meeting is the first). */
  more?: SalesMeeting[];
}

/**
 * Lines a block has room for at 52 px an hour (the CSS --sl-cal-hour): time and
 * name always; the third (how, who) only from 70 minutes and when it has the full width.
 */
export const blockLines = (p: Pick<Placed, 'meeting' | 'lanes'>): 2 | 3 => (p.meeting.durationMin >= 70 && p.lanes === 1 ? 3 : 2);

interface Slot { m: SalesMeeting; s: number; e: number; lane: number }

/**
 * Where each meeting of the week goes in the grid. Overlapping meetings share
 * the width, up to MAX_LANES. When more overlap than that, the first lane
 * keeps its meetings and the last shows one "+N more" chip per run of the
 * meetings that did not fit, at their time.
 */
export function placeWeek(meetings: SalesMeeting[], monday: string, range: { start: number; end: number }): Placed[] {
  const span = range.end - range.start;
  const out: Placed[] = [];
  const pct = (s: number, e: number) => ({
    top: Math.max(0, ((s - range.start) / span) * 100),
    height: Math.max((Math.min(e, range.end) - Math.max(s, range.start)) / span * 100, 2),
  });
  const block = (x: Slot, col: number, lane: number, lanes: number) => out.push({ meeting: x.m, col, ...pct(x.s, x.e), lane, lanes });
  for (let col = 0; col < 7; col++) {
    const day = meetingsOn(meetings, addDays(monday, col));
    // Clusters of meetings that overlap one another; each gets lanes.
    let cluster: Slot[] = [];
    let clusterEnd = -1;
    const laneEnds: number[] = [];
    const close = () => {
      const lanes = laneEnds.length;
      if (lanes <= MAX_LANES) {
        for (const x of cluster) block(x, col, x.lane, lanes);
      } else {
        const last = MAX_LANES - 1;
        const over: Slot[] = [];
        for (const x of cluster) (x.lane < last ? block(x, col, x.lane, MAX_LANES) : over.push(x));
        // Runs of the meetings that did not fit (in start order): one chip each; a run of one is just a block.
        let run: Slot[] = [];
        let runEnd = -1;
        const flush = () => {
          if (run.length === 1) block(run[0]!, col, last, MAX_LANES);
          else if (run.length > 1) {
            out.push({ meeting: run[0]!.m, col, ...pct(run[0]!.s, runEnd), lane: last, lanes: MAX_LANES, more: run.map((x) => x.m) });
          }
          run = [];
        };
        for (const x of over) {
          if (run.length && x.s >= runEnd) flush();
          run.push(x);
          runEnd = run.length === 1 ? x.e : Math.max(runEnd, x.e);
        }
        flush();
      }
      cluster = [];
      laneEnds.length = 0;
    };
    for (const m of day) {
      const s = istMinutes(m.startsAt);
      // Blocks are drawn at least MIN_BLOCK_MIN tall, so lanes use that too (no drawn overlap).
      const e = s + Math.max(m.durationMin, MIN_BLOCK_MIN);
      if (cluster.length && s >= clusterEnd) close();
      let lane = laneEnds.findIndex((end) => end <= s);
      if (lane < 0) { lane = laneEnds.length; laneEnds.push(e); } else laneEnds[lane] = e;
      cluster.push({ m, s, e, lane });
      clusterEnd = Math.max(clusterEnd, e);
    }
    close();
  }
  return out;
}
