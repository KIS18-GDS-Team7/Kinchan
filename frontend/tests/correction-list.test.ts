import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  fetchRequestDetail,
  fetchRequests,
  filterError,
  withdrawRequest,
  type RequestFilter,
} from '../src/correction-list';

const NO_FILTER: RequestFilter = { from: '', to: '', status: '' };

afterEach(() => {
  vi.unstubAllGlobals();
});

function stubFetch(respond: (url: string) => Response) {
  const fetchMock = vi.fn<typeof fetch>((url) =>
    Promise.resolve(respond(url as string)),
  );
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

describe('filterError', () => {
  it.each([
    ['', '', false],
    ['2026-12-02', '', false],
    ['', '2026-12-01', false],
    ['2026-12-01', '2026-12-01', false],
    ['2026-12-02', '2026-12-01', true],
  ])('開始日「%s」終了日「%s」', (from, to, hasError) => {
    expect(filterError({ ...NO_FILTER, from, to }) !== null).toBe(hasError);
  });
});

describe('fetchRequests', () => {
  it('条件が無ければ絞らず、送信日時の新しい順に返す', async () => {
    const fetchMock = stubFetch(() =>
      Response.json([
        { id: 1, submitted_at: '2026-12-01T10:00:00+09:00' },
        { id: 2, submitted_at: '2026-12-01T02:00:00Z' },
      ]),
    );
    expect(await fetchRequests(NO_FILTER)).toMatchObject({
      kind: 'loaded',
      value: [{ id: 2 }, { id: 1 }],
    });
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      '/api/v1/me/attendance-correction-requests',
    );
  });

  it('指定した条件だけを渡す', async () => {
    const fetchMock = stubFetch(() => Response.json([]));
    await fetchRequests({ from: '2026-12-01', to: '', status: 'REJECTED' });
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      '/api/v1/me/attendance-correction-requests?period_start=2026-12-01&statuses=REJECTED',
    );
  });

  it('取得できない場合は、0 件にせず理由を返す', async () => {
    vi.stubGlobal('fetch', () => Promise.reject(new Error('network')));
    expect(await fetchRequests(NO_FILTER)).toMatchObject({ kind: 'failed' });
  });
});

describe('fetchRequestDetail', () => {
  it('勤怠修正申請と、対象日の現在の打刻を返す', async () => {
    const fetchMock = stubFetch((url) =>
      Response.json(url.includes('/me/') ? [] : { id: 5 }),
    );
    expect(await fetchRequestDetail(5, '2026-12-10')).toEqual({
      kind: 'loaded',
      value: { request: { id: 5 }, punches: [] },
    });
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      '/api/v1/attendance-correction-requests/5',
      '/api/v1/me/attendance-records?period_start=2026-12-10&period_end=2026-12-10',
    ]);
  });

  it('どちらかを取得できない場合は失敗にする', async () => {
    stubFetch((url) =>
      url.includes('/me/')
        ? Response.json([])
        : Response.json({ code: 'NOT_FOUND', message: '' }, { status: 404 }),
    );
    expect(await fetchRequestDetail(5, '2026-12-10')).toMatchObject({
      kind: 'failed',
    });
  });
});

describe('withdrawRequest', () => {
  it('取り下げを要求する', async () => {
    const fetchMock = stubFetch(() => new Response(null, { status: 204 }));
    expect(await withdrawRequest(5)).toEqual({ kind: 'withdrawn' });
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe('/api/v1/attendance-correction-requests/5/withdraw');
    expect(init?.method).toBe('POST');
  });

  it.each([
    [409, 'NOT_PENDING', 'rejected'],
    [404, 'NOT_FOUND', 'rejected'],
    [403, 'ORGANIZATION_UNIT_NOT_SET', 'rejected'],
    [401, 'UNAUTHENTICATED', 'rejected'],
    [500, 'INTERNAL_ERROR', 'failed'],
  ])('%i %s を %s として返す', async (status, code, kind) => {
    stubFetch(() => Response.json({ code, message: '' }, { status }));
    expect(await withdrawRequest(5)).toMatchObject({ kind });
  });

  it('応答を受け取れない場合は、完了済みの場合があることを返す', async () => {
    vi.stubGlobal('fetch', () => Promise.reject(new Error('network')));
    const outcome = await withdrawRequest(5);
    expect(outcome.kind === 'failed' && outcome.message).toContain(
      '完了している場合があります',
    );
  });
});
