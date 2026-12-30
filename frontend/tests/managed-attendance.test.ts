import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ManagedUser } from '../src/api/generated/model';
import {
  correctAttendance,
  fetchManagedAttendance,
  targetError,
} from '../src/managed-attendance';

const TODAY = '2026-12-10';
const USERS = [
  { id: 1, deleted_at: null },
  { id: 2, deleted_at: '2026-12-01T00:00:00+09:00' },
] as ManagedUser[];
const RECORDS = '/managed/attendance-records';
const REQUESTS = '/managed/attendance-correction-requests';
const HISTORIES = '/attendance-records/7/correction-histories';

/** 200 の JSON を返す。無いものは 404 で返す。 */
function stubApi(api: Record<string, unknown>) {
  const urls: string[] = [];
  vi.stubGlobal('fetch', (url: string) => {
    urls.push(url);
    const path = (url.split('?')[0] ?? '').replace('/api/v1', '');
    return Promise.resolve(
      path in api
        ? Response.json(api[path])
        : Response.json({ code: 'NOT_FOUND', message: '' }, { status: 404 }),
    );
  });
  return urls;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('targetError', () => {
  it.each([
    [1, TODAY, null],
    [1, '2020-01-01', null],
    [null, TODAY, '従業員を選択'],
    [9, TODAY, '管理先の従業員でない'],
    [2, TODAY, '削除済みユーザー'],
    [1, '', '対象日を入力'],
    [1, '2026-12-11', '当日以前'],
  ])('従業員 %s、対象日「%s」を検査する', (userId, date, expected) => {
    const error = targetError(userId, date, USERS, TODAY);
    if (expected === null) expect(error).toBeNull();
    else expect(error).toContain(expected);
  });
});

describe('fetchManagedAttendance', () => {
  it('勤怠記録を、修正履歴と未処理の申請と合わせて返す', async () => {
    const urls = stubApi({
      [RECORDS]: [{ id: 7 }],
      [REQUESTS]: [{ id: 5 }],
      [HISTORIES]: [{ id: 3 }],
    });
    expect(await fetchManagedAttendance(1, TODAY)).toEqual({
      kind: 'loaded',
      value: {
        record: { id: 7 },
        histories: { kind: 'loaded', value: [{ id: 3 }] },
        pendingRequest: { id: 5 },
      },
    });
    for (const url of urls.slice(0, 2)) {
      expect(url).toContain('users=1');
      expect(url).toContain(`period_start=${TODAY}&period_end=${TODAY}`);
    }
    expect(urls[1]).toContain('statuses=PENDING');
  });

  it('勤怠記録が無ければ、修正履歴を取得しない', async () => {
    const urls = stubApi({ [RECORDS]: [], [REQUESTS]: [] });
    expect(await fetchManagedAttendance(1, TODAY)).toEqual({
      kind: 'loaded',
      value: {
        record: null,
        histories: { kind: 'loaded', value: [] },
        pendingRequest: null,
      },
    });
    expect(urls).toHaveLength(2);
  });

  it('未処理の申請を取得できない場合は、無いことにせず理由を返す', async () => {
    stubApi({ [RECORDS]: [{ id: 7 }], [HISTORIES]: [] });
    expect(await fetchManagedAttendance(1, TODAY)).toMatchObject({
      kind: 'failed',
    });
  });
});

describe('correctAttendance', () => {
  const INPUTS = [
    { type: 'CLOCK_IN', at: '2026-12-10T09:00:00' },
    { type: 'CLOCK_OUT', at: '2026-12-10T18:00:01' },
  ] as const;

  it('修正後の打刻と修正理由を送る', async () => {
    const fetchMock = vi.fn<typeof fetch>(() =>
      Promise.resolve(new Response(null, { status: 204 })),
    );
    vi.stubGlobal('fetch', fetchMock);
    expect(await correctAttendance(1, TODAY, [...INPUTS], ' 理由 ')).toEqual({
      kind: 'submitted',
    });
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe('/api/v1/managed/users/1/attendance-records/2026-12-10');
    expect(init?.method).toBe('PUT');
    expect(JSON.parse(init?.body as string)).toEqual({
      punches: [
        { type: 'CLOCK_IN', punched_at: '2026-12-10T09:00:00+09:00' },
        { type: 'CLOCK_OUT', punched_at: '2026-12-10T18:00:01+09:00' },
      ],
      correction_reason: '理由',
    });
  });

  it.each([
    [400, 'INVALID_INPUT', 'invalid'],
    [404, 'NOT_FOUND', 'rejected'],
    [403, 'FORBIDDEN', 'rejected'],
    [401, 'UNAUTHENTICATED', 'rejected'],
    [500, 'INTERNAL_ERROR', 'failed'],
  ])('%i %s を %s として返す', async (status, code, kind) => {
    vi.stubGlobal('fetch', () =>
      Promise.resolve(Response.json({ code, message: '' }, { status })),
    );
    expect(
      await correctAttendance(1, TODAY, [...INPUTS], '理由'),
    ).toMatchObject({ kind });
  });

  it('通信に失敗したら、修正されている場合があることを返す', async () => {
    vi.stubGlobal('fetch', () => Promise.reject(new Error('network')));
    expect(await correctAttendance(1, TODAY, [...INPUTS], '理由')).toEqual({
      kind: 'failed',
      message: expect.stringContaining('修正されている場合') as string,
    });
  });
});
