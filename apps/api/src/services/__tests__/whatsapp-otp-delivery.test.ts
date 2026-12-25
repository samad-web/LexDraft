import { afterEach, describe, expect, it, vi } from 'vitest';

// A number that is not on WhatsApp must not reach the code screen (owner
// 2026-12-25). Wasi accepts every send (201); WhatsApp then marks it failed.
vi.hoisted(() => { process.env['OTP_DELIVERY_WAIT_MS'] = '2500'; });
vi.mock('../../env', async (orig) => {
  const m = await orig<typeof import('../../env')>();
  return { ...m, env: { ...m.env, WHATSAPP_PROVIDER: 'wasi', WASI_API_KEY: 'k', WASI_CLIENT_ID: 'c', WASI_API_BASE_URL: 'https://wasi.test' } };
});

import { whatsappService, NOT_ON_WHATSAPP } from '../whatsapp.service';

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

function wasi(statuses: string[], metaErrorCode: number | null = null) {
  const seen: string[] = [];
  let i = 0;
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    seen.push(String(url));
    if (String(url).endsWith('/api/v1/messages')) return json(201, { id: 'm-1', status: 'sent' });
    const s = statuses[Math.min(i++, statuses.length - 1)];
    return json(200, { id: 'm-1', status: s, meta_error_code: s === 'failed' ? metaErrorCode : null });
  }));
  return seen;
}

afterEach(() => { vi.unstubAllGlobals(); });

describe('WhatsApp code: is the number on WhatsApp?', () => {
  it('WhatsApp says failed (131026) -> 400 not_on_whatsapp, so no code screen', async () => {
    wasi(['sent', 'failed'], 131026);
    await expect(whatsappService.sendOtp('+918222222222', '123456')).rejects.toMatchObject({ status: 400, code: 'not_on_whatsapp', message: NOT_ON_WHATSAPP });
  });
  it('delivered -> goes on at once with the message id', async () => {
    const seen = wasi(['delivered']);
    await expect(whatsappService.sendOtp('+919876543210', '123456')).resolves.toBe('m-1');
    expect(seen.filter((u) => u.endsWith('/status'))).toHaveLength(1);
  });
  it('still only "sent" (phone offline) -> lets the user through after the wait', async () => {
    wasi(['sent']);
    await expect(whatsappService.sendOtp('+919876543210', '123456')).resolves.toBe('m-1');
  });
  it('status lookup errors never block a sign-up', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => String(url).endsWith('/api/v1/messages') ? json(201, { id: 'm-1' }) : json(500, {})));
    await expect(whatsappService.sendOtp('+919876543210', '123456')).resolves.toBe('m-1');
  });
  it('the code screen can ask later: failed / delivered / pending', async () => {
    wasi(['failed'], 131026);
    expect(await whatsappService.otpDelivery('m-1')).toBe('failed');
    wasi(['read']);
    expect(await whatsappService.otpDelivery('m-1')).toBe('delivered');
    wasi(['pending']);
    expect(await whatsappService.otpDelivery('m-1')).toBe('pending');
  });
});
