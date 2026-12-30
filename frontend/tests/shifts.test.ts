import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Shift } from '../src/api/generated/model';
import {
  canRequestReschedule,
  fetchPeriods,
  fetchShift,
  fetchUnitShifts,
  groupByUser,
} from '../src/shifts';

const shift = (id: number, userId: number, change: Partial<Shift> = {}) => ({
  id,
  user: { id: userId, name: `従業員${userId}` },
  work_date: '2026-12-10',
  start_time: '09:00',
  end_time: '18:00',
  status: 'PUBLISHED' as const,
  deleted_at: null,
  is_worked: false,
  is_in_progress: false,
  ...change,
});

const PERIOD = { from: '2026-12-01', to: '2026-12-31' };

afterEach(() => {
  vi.unstubAllGlobals();
});

function stubFetch(body: unknown, status = 200) {
  const fetchMock = vi.fn<typeof fetch>(() =>
    Promise.resolve(Response.json(body, { status })),
  );
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

describe('groupByUser', () => {
  it('同じ従業員の複数のシフトを 1 つにまとめる', () => {
    const groups = groupByUser([shift(1, 7), shift(2, 8), shift(3, 7)]);
    expect(
      groups.map(({ user, shifts }) => [user.id, shifts.map(({ id }) => id)]),
    ).toEqual([
      [7, [1, 3]],
      [8, [2]],
    ]);
  });
});

describe('canRequestReschedule', () => {
  it.each<[string, Shift, boolean]>([
    ['自分の翌日のシフト', shift(1, 7, { work_date: '2026-12-11' }), true],
    ['自分の当日のシフト', shift(1, 7), false],
    ['他の従業員のシフト', shift(1, 8, { work_date: '2026-12-11' }), false],
    [
      '下書きのシフト',
      shift(1, 7, { work_date: '2026-12-11', status: 'DRAFT' }),
      false,
    ],
    [
      '削除済みのシフト',
      shift(1, 7, {
        work_date: '2026-12-11',
        deleted_at: '2026-12-10T09:00:00+09:00',
      }),
      false,
    ],
  ])('%s', (_name, target, expected) => {
    expect(canRequestReschedule(target, 7, '2026-12-10')).toBe(expected);
  });
});

describe('fetchPeriods', () => {
  it('対象期間を開始日の順に返す', async () => {
    stubFetch([
      { id: 2, target_start_date: '2027-01-01' },
      { id: 1, target_start_date: '2026-12-01' },
    ]);
    expect(await fetchPeriods()).toMatchObject({
      kind: 'loaded',
      value: [{ id: 1 }, { id: 2 }],
    });
  });

  it('取得できない場合は、登録なしにせず理由を返す', async () => {
    vi.stubGlobal('fetch', () => Promise.reject(new Error('network')));
    expect(await fetchPeriods()).toMatchObject({ kind: 'failed' });
  });
});

describe('fetchUnitShifts', () => {
  it('対象期間を渡し、勤務日・開始時刻の順に返す', async () => {
    const fetchMock = stubFetch([
      shift(1, 7, { work_date: '2026-12-11' }),
      shift(2, 7, { start_time: '13:00' }),
      shift(3, 8),
    ]);
    expect(await fetchUnitShifts(PERIOD)).toMatchObject({
      kind: 'loaded',
      value: [{ id: 3 }, { id: 2 }, { id: 1 }],
    });
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      '/api/v1/me/organization-unit/shifts?period_start=2026-12-01&period_end=2026-12-31',
    );
  });

  it('所属が無い場合は理由を返す', async () => {
    stubFetch({ code: 'ORGANIZATION_UNIT_NOT_SET', message: '' }, 403);
    const result = await fetchUnitShifts(PERIOD);
    expect(result.kind === 'failed' && result.message).toContain('所属');
  });
});

describe('fetchShift', () => {
  it('シフトを 1 件取得する', async () => {
    const fetchMock = stubFetch(shift(5, 7));
    expect(await fetchShift(5)).toMatchObject({
      kind: 'loaded',
      value: { id: 5 },
    });
    expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/v1/shifts/5');
  });

  it('削除された場合などは失敗にする', async () => {
    stubFetch({ code: 'NOT_FOUND', message: '' }, 404);
    expect(await fetchShift(5)).toMatchObject({ kind: 'failed' });
  });
});
