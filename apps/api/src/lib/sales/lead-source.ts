/**
 * Where a sign-up came from, fixed on the lead at sign-up (whatsapp-nurture-v2.md):
 * the channel (lib/traffic-channel.ts) and the topic of the first page. Pure.
 */
import type { CameFrom, TrafficChannel } from '@lexdraft/types';
import { cleanCameFrom } from '../came-from';
import { channelOfCameFrom } from '../traffic-channel';

/**
 * users.came_from as stored: jsonb, but often a jsonb STRING holding the JSON
 * (double-encoded). Anything unreadable is null, never an error.
 */
export function parseCameFrom(raw: unknown): CameFrom | null {
  let v = raw;
  for (let i = 0; i < 2 && typeof v === 'string'; i++) {
    try { v = JSON.parse(v); } catch { return null; }
  }
  return cleanCameFrom(v);
}

export type LeadTopic = 's138';

/** The first page's topic: Section 138 / cheque bounce pages -> 's138'. */
export function topicOf(cf: Pick<CameFrom, 'landing'> | null | undefined): LeadTopic | null {
  const path = (cf?.landing ?? '').toLowerCase();
  return /section-138|cheque-bounce/.test(path) ? 's138' : null;
}

export function sourceSnapshot(raw: unknown): { channel: TrafficChannel | null; topic: LeadTopic | null } {
  const cf = parseCameFrom(raw);
  return { channel: channelOfCameFrom(cf), topic: topicOf(cf) };
}
