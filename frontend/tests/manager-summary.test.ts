import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  fetchOvertimeWarnings,
  fetchPendingCounts,
  fetchTodayWorks,
} from '../src/manager-summary';

/** 200 の JSON を返す。無いものは 500 で返す。 */
function stubApi(api: Record<string, unknown>) {
  const urls: string[] = [];
  vi.stubGlobal('fetch', (url: string) => {
    urls.push(url);
    const path = (url.split('?')[0] ?? '').replace('/api/v1/managed/', '');
    return Promise.resolve(
      path in api
        ? Response.json(api[path])
        : Response.json(
            { code: 'INTERNAL_ERROR', message: '' },
            { status: 500 },
          ),
    );
  });
  return urls;
}

beforeEach(() => {
  // 日本時間では 2027-01-01
  vi.useFakeTimers({ now: new Date('2026-12-31T15:00:00Z'), toFake: ['Date'] });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('fetchPendingCounts', () => {
  const lists = {
    'shift-preferences': [1],
    'attendance-correction-requests': [1, 2],
    'shift-reschedule-requests': [],
  };

  it('未処理だけを取得し、種類ごとの件数を返す', async () => {
    const urls = stubApi(lists);
    expect(await fetchPendingCounts()).toEqual({
      kind: 'loaded',
      value: { preferences: 1, corrections: 2, shiftChanges: 0 },
    });
    expect(urls.every((url) => url.includes('statuses=PENDING'))).toBe(true);
  });

  it('1 つでも取得できなければ失敗にする', async () => {
    stubApi({ ...lists, 'shift-preferences': undefined });
    vi.stubGlobal('fetch', () => Promise.reject(new Error('offline')));
    expect((await fetchPendingCounts()).kind).toBe('failed');
  });
});

describe('fetchOvertimeWarnings', () => {
  it('当月を指定し、警告に当たる従業員だけを返す', async () => {
    const caution = { user: { id: 1 }, overtime_warning: 'CAUTION' };
    const urls = stubApi({
      'attendance-summaries': [
        caution,
        { user: { id: 2 }, overtime_warning: null },
      ],
    });
    expect(await fetchOvertimeWarnings()).toEqual({
      kind: 'loaded',
      value: [caution],
    });
    expect(urls[0]).toContain('period_start=2027-01-01');
    expect(urls[0]).toContain('period_end=2027-01-31');
  });
});

describe('fetchTodayWorks', () => {
  it('従業員ごとに、当日の公開済みのシフトを開始時刻の順に返す', async () => {
    const urls = stubApi({
      users: [{ id: 1 }, { id: 2 }],
      shifts: [
        { id: 1, user: { id: 1 }, start_time: '18:00' },
        { id: 2, user: { id: 1 }, start_time: '09:00' },
      ],
    });
    expect(await fetchTodayWorks()).toMatchObject({
      kind: 'loaded',
      value: [
        { user: { id: 1 }, shifts: [{ id: 2 }, { id: 1 }] },
        { user: { id: 2 }, shifts: [] },
      ],
    });
    expect(urls.find((url) => url.includes('/shifts'))).toContain(
      'period_start=2027-01-01&period_end=2027-01-01&status=PUBLISHED',
    );
  });

  it('取得できなければ失敗にする', async () => {
    stubApi({ users: [] });
    expect((await fetchTodayWorks()).kind).toBe('failed');
  });
});
