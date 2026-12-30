// A 403 terms_required / onboarding_required means the saved user is older
// than the server's rule (e.g. a new Terms version): the app reloads /me so
// the Terms or setup screen shows and Court Mode stops sending (validation
// review of the court outbox fix, 2026-12-30).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AxiosError, type InternalAxiosRequestConfig } from 'axios';

vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => false, isPluginAvailable: () => false } }));
vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined, removeItem: () => undefined });

import { apiClient } from '../api';
import { queryClient } from '../queryClient';

function answer(status: number, code: string) {
  apiClient.defaults.adapter = async (config: InternalAxiosRequestConfig) => {
    const response = { data: { error: 'x', code }, status, statusText: 'Forbidden', headers: {}, config };
    throw new AxiosError(String(status), 'ERR_BAD_REQUEST', config, null, response as never);
  };
}

describe('403 terms_required / onboarding_required reloads the user', () => {
  afterEach(() => vi.restoreAllMocks());

  for (const code of ['terms_required', 'onboarding_required']) {
    it(code, async () => {
      const spy = vi.spyOn(queryClient, 'invalidateQueries').mockResolvedValue(undefined);
      answer(403, code);
      await expect(apiClient.get('/case-notes')).rejects.toMatchObject({ response: { status: 403 } });
      expect(spy).toHaveBeenCalledWith({ queryKey: ['me'], exact: true });
    });
  }

  it('other 403s do not', async () => {
    const spy = vi.spyOn(queryClient, 'invalidateQueries').mockResolvedValue(undefined);
    answer(403, 'forbidden');
    await expect(apiClient.get('/case-notes')).rejects.toBeTruthy();
    expect(spy).not.toHaveBeenCalledWith({ queryKey: ['me'], exact: true });
  });
});
