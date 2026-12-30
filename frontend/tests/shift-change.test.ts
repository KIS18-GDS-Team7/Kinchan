import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Shift } from '../src/api/generated/model';
import { NO_FILTER } from '../src/request-filter';
import {
  fetchOverlappingShifts,
  fetchShiftChanges,
  fetchShiftChangeTarget,
  isOverlapping,
  shiftChangeError,
  submitShiftChange,
  targetShiftError,
  withdrawShiftChange,
  type ShiftTimes,
} from '../src/shift-change';

const TODAY = '2026-12-10';
const times = (
  work_date: string,
  start_time: string,
  end_time: string,
): ShiftTimes => ({ work_date, start_time, end_time });
const shift = (change: Partial<Shift> = {}): Shift => ({
  id: 1,
  user: { id: 7, name: '従業員7' },
  ...times('2026-12-11', '09:00', '18:00'),
  status: 'PUBLISHED',
  deleted_at: null,
  is_worked: false,
  is_in_progress: false,
  ...change,
});
const TARGET = {
  shift: shift(),
  periods: [{ from: '2026-12-01', to: '2026-12-31' }],
};
const AFTER = times('2026-12-12', '10:00', '19:00');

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

describe('isOverlapping', () => {
  const base = times('2026-12-11', '09:00', '18:00');
  it.each<[string, ShiftTimes, boolean]>([
    ['一部が重なる', times('2026-12-11', '17:00', '20:00'), true],
    ['終了と開始が同じ', times('2026-12-11', '18:00', '20:00'), false],
    ['前日からの日またぎが重なる', times('2026-12-10', '22:00', '09:30'), true],
    [
      '前日からの日またぎが接する',
      times('2026-12-10', '22:00', '09:00'),
      false,
    ],
    ['別の日の同じ時刻', times('2026-12-12', '09:00', '18:00'), false],
    ['秒が付いた時刻', times('2026-12-11', '18:00:00', '20:00:00'), false],
  ])('%s', (_name, other, expected) => {
    expect(isOverlapping(base, other)).toBe(expected);
    expect(isOverlapping(other, base)).toBe(expected);
  });
});

describe('targetShiftError', () => {
  it.each<[string, Partial<Shift>, string | null]>([
    ['翌日の自分のシフト', {}, null],
    ['当日のシフト', { work_date: TODAY }, '翌日以降'],
    ['他の従業員のシフト', { user: { id: 8, name: '' } }, '自分の'],
    ['下書きのシフト', { status: 'DRAFT' }, '自分の'],
    ['削除済みのシフト', { deleted_at: '2026-12-09T00:00:00+09:00' }, '自分の'],
  ])('%s', (_name, change, expected) => {
    const error = targetShiftError(shift(change), 7, TODAY);
    if (expected === null) expect(error).toBeNull();
    else expect(error).toContain(expected);
  });
});

describe('shiftChangeError', () => {
  it.each<[string, ShiftTimes, string, string | null]>([
    ['変更がある', AFTER, '通院', null],
    ['当日への変更', { ...AFTER, work_date: TODAY }, '通院', null],
    ['日をまたぐ変更', times('2026-12-12', '22:00', '06:00'), '通院', null],
    ['未入力', { ...AFTER, start_time: '' }, '通院', '入力してください'],
    ['開始と終了が同じ', times('2026-12-12', '9:00', '9:00'), '通院', '異なる'],
    ['変更前と同じ', times('2026-12-11', '09:00', '18:00'), '通院', '同じ日時'],
    ['当日より前', { ...AFTER, work_date: '2026-12-09' }, '通院', '当日以降'],
    ['対象期間の外', { ...AFTER, work_date: '2027-01-01' }, '通院', '対象期間'],
    ['申請理由が空白', AFTER, ' 　', '申請理由'],
  ])('%s', (_name, after, reason, expected) => {
    const error = shiftChangeError(after, reason, TARGET, TODAY);
    if (expected === null) expect(error).toBeNull();
    else expect(error).toContain(expected);
  });

  it('変更前の時刻に秒が付いていても、同じ日時と判定する', () => {
    const target = {
      ...TARGET,
      shift: shift({ start_time: '09:00:00', end_time: '18:00:00' }),
    };
    expect(
      shiftChangeError(
        times('2026-12-11', '09:00', '18:00'),
        '通院',
        target,
        TODAY,
      ),
    ).toContain('同じ日時');
  });
});

describe('fetchShiftChanges', () => {
  it('変更前の値を、承認済は変更履歴から、それ以外はシフトから読む', async () => {
    const fetchMock = stubFetch((url) =>
      Response.json(
        url.includes('/shifts/')
          ? shift()
          : [
              {
                id: 1,
                shift: 1,
                submitted_at: '2026-12-02T09:00:00+09:00',
                shift_change_history: null,
              },
              {
                id: 2,
                shift: 2,
                submitted_at: '2026-12-01T09:00:00+09:00',
                shift_change_history: {
                  previous_work_date: '2026-12-05',
                  previous_start_time: '08:00',
                  previous_end_time: '12:00',
                },
              },
            ],
      ),
    );
    expect(await fetchShiftChanges(NO_FILTER)).toMatchObject({
      kind: 'loaded',
      value: [
        { request: { id: 1 }, before: { work_date: '2026-12-11' } },
        { request: { id: 2 }, before: { work_date: '2026-12-05' } },
      ],
    });
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      '/api/v1/me/shift-reschedule-requests',
      '/api/v1/shifts/1',
    ]);
  });

  it('変更前のシフトだけを取得できない場合も、一覧は返す', async () => {
    stubFetch((url) =>
      url.includes('/shifts/')
        ? Response.json({ code: 'NOT_FOUND', message: '' }, { status: 404 })
        : Response.json([
            {
              id: 1,
              shift: 1,
              submitted_at: '2026-12-02T09:00:00+09:00',
              shift_change_history: null,
            },
          ]),
    );
    expect(await fetchShiftChanges(NO_FILTER)).toMatchObject({
      kind: 'loaded',
      value: [{ request: { id: 1 }, before: null }],
    });
  });
});

describe('fetchShiftChangeTarget', () => {
  const respond = (pendingShift: number) => (url: string) =>
    Response.json(
      url.includes('/shifts/')
        ? shift()
        : url.includes('reschedule')
          ? [{ id: 5, shift: pendingShift }]
          : [
              {
                target_start_date: '2026-12-01',
                target_end_date: '2026-12-31',
              },
            ],
    );

  it('対象のシフトと対象期間を返す', async () => {
    stubFetch(respond(99));
    expect(await fetchShiftChangeTarget(1, 7, TODAY)).toEqual({
      kind: 'loaded',
      value: TARGET,
    });
  });

  it('対象のシフトに未処理の申請があれば、理由を返す', async () => {
    stubFetch(respond(1));
    const result = await fetchShiftChangeTarget(1, 7, TODAY);
    expect(result.kind === 'failed' && result.message).toContain('未処理');
  });
});

describe('fetchOverlappingShifts', () => {
  it('前日から翌日までを調べ、対象のシフト自身を除く', async () => {
    const other = shift({ id: 2, ...times('2026-12-12', '18:00', '22:00') });
    const fetchMock = stubFetch(() =>
      Response.json([
        shift({ ...times('2026-12-12', '09:00', '18:00') }),
        other,
        shift({ id: 3, ...times('2026-12-13', '09:00', '18:00') }),
      ]),
    );
    expect(await fetchOverlappingShifts(AFTER, 1)).toEqual({
      kind: 'loaded',
      value: [other],
    });
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      '/api/v1/me/shifts?period_start=2026-12-11&period_end=2026-12-13',
    );
  });

  it('取得できない場合は、重複なしにせず理由を返す', async () => {
    vi.stubGlobal('fetch', () => Promise.reject(new Error('network')));
    expect(await fetchOverlappingShifts(AFTER, 1)).toMatchObject({
      kind: 'failed',
    });
  });
});

describe('submitShiftChange', () => {
  it('変更後の日時と、前後の空白を除いた申請理由を送る', async () => {
    const fetchMock = vi.fn<typeof fetch>(() =>
      Promise.resolve(new Response(null, { status: 201 })),
    );
    vi.stubGlobal('fetch', fetchMock);
    expect(await submitShiftChange(1, AFTER, ' 通院\n')).toEqual({
      kind: 'submitted',
    });
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe('/api/v1/me/shift-reschedule-requests');
    expect(JSON.parse(init?.body as string)).toEqual({
      shift: 1,
      new_work_date: '2026-12-12',
      new_start_time: '10:00',
      new_end_time: '19:00',
      request_reason: '通院',
    });
  });

  it.each([
    [400, 'INVALID_INPUT', 'invalid'],
    [409, 'SHIFT_UNCHANGED', 'invalid'],
    [409, 'WORK_DATE_IN_PAST', 'invalid'],
    [409, 'OUTSIDE_SHIFT_PREFERENCE_PERIOD', 'invalid'],
    [404, 'NOT_FOUND', 'rejected'],
    [409, 'SHIFT_WORK_DATE_NOT_AFTER_TODAY', 'rejected'],
    [409, 'PENDING_REQUEST_EXISTS', 'rejected'],
    [403, 'ORGANIZATION_UNIT_NOT_SET', 'rejected'],
    [401, 'UNAUTHENTICATED', 'rejected'],
    [500, 'INTERNAL_ERROR', 'failed'],
  ])('%i %s を %s として返す', async (status, code, kind) => {
    stubFetch(() => Response.json({ code, message: '' }, { status }));
    expect(await submitShiftChange(1, AFTER, '通院')).toMatchObject({ kind });
  });
});

describe('withdrawShiftChange', () => {
  it('シフト日時変更申請の取り下げを要求する', async () => {
    const fetchMock = stubFetch(() => new Response(null, { status: 204 }));
    expect(await withdrawShiftChange(5)).toEqual({ kind: 'withdrawn' });
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      '/api/v1/shift-reschedule-requests/5/withdraw',
    );
  });
});
