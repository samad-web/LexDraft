import type { SalesMe, SalesMeeting, SalesTeamLeadDetail, SalesVisitMessageResult, SalesVisitMessages } from '@lexdraft/types';
import { fmtTime } from '../format';

// Which meeting buttons show when, the state lines, and the words for a
// message that did not go. Pure, so the tests can call them.

const MIN = 60_000;
const HOUR = 60 * MIN;
/** Same as the server (visits.ts FAR_M): over this from the map pin, managers are told. */
export const FAR_M = 1000;

export interface VisitButtons {
  confirm: boolean;
  remind: boolean;
  onMyWay: boolean;
  checkIn: boolean;
  checkOut: boolean;
}

/** The meeting is theirs: given to them, or unowned on a lead of theirs (the server only shows a rep those). */
export const isAssignee = (m: SalesMeeting, me: SalesMe | undefined) =>
  !!me && (m.assignedToId === me.id || (m.assignedToId === null && me.role === 'rep'));
const canAct = (m: SalesMeeting, me: SalesMe | undefined) => isAssignee(m, me) || me?.role === 'manager' || me?.role === 'owner';

export function visitButtons(m: SalesMeeting, me: SalesMe | undefined, now = new Date()): VisitButtons {
  const t = now.getTime();
  const start = new Date(m.startsAt).getTime();
  const end = start + m.durationMin * MIN;
  const booked = m.status === 'SCHEDULED';
  const visit = m.mode === 'VISIT';
  const mine = isAssignee(m, me);
  const act = canAct(m, me);
  // Once checked in, the visit is on: no more "before the meeting" buttons.
  const before = booked && act && !m.checkIn;
  return {
    // Visits only (it says "will come to your office"), right after booking until it starts.
    confirm: before && visit && t < start,
    // It says "starts in about 15 minutes": from 20 minutes before the start to 5 minutes after (the server checks too).
    remind: before && t >= start - 20 * MIN && t <= start + 5 * MIN,
    // Visits: from 3 hours before the start, until you check in (or it ends).
    onMyWay: booked && visit && act && !m.checkIn && t >= start - 3 * HOUR && t < end,
    // The server allows 2 hours before the start until 4 hours after the end.
    checkIn: booked && visit && mine && !m.checkIn && t >= start - 2 * HOUR && t <= end + 4 * HOUR,
    checkOut: visit && mine && !!m.checkIn && !m.checkOutAt,
  };
}

/** "120 m", "3.2 km". */
export function fmtDistance(m: number): string {
  if (m < 1000) return `${Math.round(m)} m`;
  const km = m / 1000;
  return `${km < 10 ? km.toFixed(1).replace(/\.0$/, '') : Math.round(km)} km`;
}

export interface VisitStateLine { text: string; /** Over 1 km from the map pin: shown as a warning. */ far?: boolean }

/** "On the way since 10:40 am", "Checked in 10:58 am · 120 m from the map pin", "Checked out 11:50 am". */
export function visitStateLines(m: SalesMeeting): VisitStateLine[] {
  const out: VisitStateLine[] = [];
  if (m.onWayAt && !m.checkIn) out.push({ text: `On the way since ${fmtTime(m.onWayAt)}` });
  if (m.checkIn) {
    const d = m.checkIn.distanceM;
    const far = d != null && d > FAR_M;
    const where = d == null ? 'no map pin to compare' : `${fmtDistance(d)} from the map pin${far ? ', far from the meeting place' : ''}`;
    out.push({ text: `Checked in ${fmtTime(m.checkIn.at)} · ${where}`, far });
  }
  if (m.checkOutAt) out.push({ text: `Checked out ${fmtTime(m.checkOutAt)}` });
  return out;
}

/**
 * False = the send would be refused for this lead (not approved by WhatsApp
 * yet, or switched off). Same choice as the server's pickTemplate: a Tamil
 * lead gets the Tamil copy when it can go, else the English one. Unknown
 * (still loading) counts as ready.
 */
export function templateReady(ready: SalesVisitMessages | undefined, key: keyof SalesVisitMessages['ready'], language: string | null | undefined): boolean {
  const r = ready?.ready[key];
  if (!r) return true;
  return language === 'ta' ? r.ta || r.en : r.en;
}

export const WAITING_APPROVAL = 'Waiting for WhatsApp approval';

/**
 * Runs a meeting button's call. The meeting is refreshed whether it worked or
 * not: part of an action may be saved before a later step fails (e.g. "On the
 * way" before its message), and the screen must show what the server has.
 */
export async function runVisitAction<T>(fn: () => Promise<T>, h: { onError: (err: unknown) => void; refresh: () => void }): Promise<T | null> {
  try {
    return await fn();
  } catch (err) {
    h.onError(err);
    return null;
  } finally {
    h.refresh();
  }
}

/** A toast for what happened to the WhatsApp message. */
export function messageText(r: SalesVisitMessageResult | null | undefined, what: string): { ok: boolean; text: string } | null {
  if (!r) return null;
  if (r.sent) return { ok: true, text: `${what} sent on WhatsApp.` };
  switch (r.reason) {
    case 'simulated': return { ok: true, text: `${what} saved. Test mode is on, so nothing went to WhatsApp.` };
    case 'opted_out': return { ok: false, text: `Not sent: this client said STOP to WhatsApp messages.` };
    case 'template_not_approved': return { ok: false, text: 'Not sent: waiting for WhatsApp approval.' };
    case 'already_sent': return { ok: false, text: 'Not sent again: it went to them a few minutes ago.' };
    case 'template_missing': return { ok: false, text: 'Not sent: this message is switched off. Ask your manager.' };
    default: return { ok: false, text: `Not sent: ${r.reason ?? 'unknown reason'}` };
  }
}

// ---- location ------------------------------------------------------------------

export type GeoProblem = 'denied' | 'unavailable' | 'timeout' | 'unsupported';

/** GeolocationPositionError code -> what went wrong. */
export function geoProblem(err: { code?: number } | null | undefined): GeoProblem {
  if (err?.code === 1) return 'denied';
  if (err?.code === 3) return 'timeout';
  return 'unavailable';
}

export const LOCATION_NOTE = 'Your location is saved once, for this visit only. It is not tracked.';

/** How to allow location, in plain words, for the phones the team uses. */
export function geoHelp(p: GeoProblem): { title: string; steps: string[] } {
  if (p === 'denied') {
    return {
      title: 'Location is blocked for this site. Check in needs your location.',
      steps: [
        'Android (Chrome): tap the icon to the left of the web address, then Permissions, then Location, and choose Allow. Also turn on Location in your phone’s quick settings.',
        'iPhone (Safari): open Settings, then Apps, then Safari (on older iPhones: Settings, then Safari), then Location, and choose Ask or Allow. Also check Settings, then Privacy & Security, then Location Services is on.',
        'Then come back to this page and press Check in again.',
      ],
    };
  }
  if (p === 'unsupported') {
    return { title: 'This browser cannot share your location.', steps: ['Open this page in Chrome (Android) or Safari (iPhone) and press Check in again.'] };
  }
  return {
    title: p === 'timeout' ? 'Finding your location took too long.' : 'Your phone could not find your location.',
    steps: [
      'Turn on Location (GPS) on your phone. Step outside or near a window if you can.',
      'Then press Check in again.',
    ],
  };
}

/** Reads the phone's location once (never watches it). */
export function readLocation(geo: Geolocation | undefined = typeof navigator !== 'undefined' ? navigator.geolocation : undefined):
  Promise<{ lat: number; lng: number; accuracyM: number | null }> {
  return new Promise((resolve, reject) => {
    if (!geo) { reject(Object.assign(new Error('unsupported'), { problem: 'unsupported' as GeoProblem })); return; }
    geo.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, accuracyM: Number.isFinite(p.coords.accuracy) ? Math.round(p.coords.accuracy) : null }),
      (e) => reject(Object.assign(new Error(e.message || 'location'), { problem: geoProblem(e) })),
      { enableHighAccuracy: true, timeout: 20_000, maximumAge: 0 },
    );
  });
}

// ---- Introduce yourself ------------------------------------------------------

/** The viewer is the deal's person, took it in the last 3 days, and someone else had it before. */
export function showIntroduce(lead: SalesTeamLeadDetail, me: SalesMe | undefined, now = new Date()): boolean {
  if (!me || lead.assignedToId !== me.id || !lead.acceptedAt) return false;
  if (now.getTime() - new Date(lead.acceptedAt).getTime() > 3 * 24 * HOUR) return false;
  return lead.assignments.some((a) => (a.fromName && a.fromName !== me.name) || (a.toName && a.toName !== me.name));
}
