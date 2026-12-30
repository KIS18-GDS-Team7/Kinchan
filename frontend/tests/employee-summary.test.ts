import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  fetchPendingCorrectionCount,
  fetchPendingPreferenceCount,
} from '../src/employee-summary';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe.each([
  [
    fetchPendingCorrectionCount,
    '/api/v1/me/attendance-correction-requests?statuses=PENDING',
  ],
  [
    fetchPendingPreferenceCount,
    '/api/v1/me/shift-preferences?statuses=PENDING',
  ],
])('未処理の件数の取得 (%#)', (fetchCount, expectedUrl) => {
  it('未処理だけを取得して数える', async () => {
    const urls: string[] = [];
    vi.stubGlobal('fetch', (url: string) => {
      urls.push(url);
      return Promise.resolve(Response.json([{}, {}]));
    });
    expect(await fetchCount()).toBe(2);
    expect(urls).toEqual([expectedUrl]);
  });

  it('取得できなければ null を返す', async () => {
    vi.stubGlobal('fetch', () =>
      Promise.resolve(Response.json({ code: 'X' }, { status: 500 })),
    );
    expect(await fetchCount()).toBeNull();
    vi.stubGlobal('fetch', () => Promise.reject(new Error('offline')));
    expect(await fetchCount()).toBeNull();
  });
});
