// court-mode-connectivity: the API client notices lag (a read still waiting
// after 5 s) and dropped connections, and checks the signal. AI calls never count.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { InternalAxiosRequestConfig } from 'axios';

const h = vi.hoisted(() => ({ trouble: vi.fn() }));
vi.mock('../connectivity', () => ({ noteNetworkTrouble: h.trouble, SLOW_REQUEST_MS: 5000 }));
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => false } }));
vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined, removeItem: () => undefined });

import { apiClient } from '../api';

describe('court-mode-connectivity: API client', () => {
  beforeEach(() => { h.trouble.mockReset(); vi.useFakeTimers(); });
  afterEach(() => vi.useRealTimers());

  it('a read still waiting after 5 s triggers a signal check (lag)', async () => {
    apiClient.defaults.adapter = () => new Promise(() => undefined);
    void apiClient.get('/api/cases');
    await vi.advanceTimersByTimeAsync(5000);
    expect(h.trouble).toHaveBeenCalledTimes(1);
  });

  it('a quick answer does not', async () => {
    apiClient.defaults.adapter = async (config: InternalAxiosRequestConfig) => ({ data: {}, status: 200, statusText: 'OK', headers: {}, config });
    await apiClient.get('/api/cases');
    await vi.advanceTimersByTimeAsync(6000);
    expect(h.trouble).not.toHaveBeenCalled();
  });

  it('slow AI calls never count as lag', async () => {
    apiClient.defaults.adapter = () => new Promise(() => undefined);
    void apiClient.get('/api/drafting/status');
    await vi.advanceTimersByTimeAsync(6000);
    expect(h.trouble).not.toHaveBeenCalled();
  });

  it('a request with no answer at all triggers a signal check', async () => {
    apiClient.defaults.adapter = async () => { throw Object.assign(new Error('Network Error'), { isAxiosError: true, config: {} }); };
    await apiClient.post('/api/case-notes', {}).catch(() => undefined);
    expect(h.trouble).toHaveBeenCalledTimes(1);
  });
});
