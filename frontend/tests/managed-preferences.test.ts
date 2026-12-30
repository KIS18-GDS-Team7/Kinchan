import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ManagedUser } from '../src/api/generated/model';
import { PENDING_FILTER, type ManagedDirectory } from '../src/managed';
import {
  approvePreference,
  fetchManagedPreference,
  fetchManagedPreferences,
  rejectPreference,
} from '../src/managed-preferences';

const PREFERENCE = '/shift-preferences/5';
const LIST = '/managed/shift-preferences';
const PERIODS = '/managed/shift-preference-periods';
const SHIFTS = '/managed/shifts';

const unit = { id: 1, name: '所属1' };
const directory: ManagedDirectory = {
  units: [unit],
  users: [
    { id: 2, name: '従業員2', deleted_at: null, organization_unit: unit },
  ] as ManagedUser[],
};
const preference = {
  id: 5,
  user: { id: 2, name: '従業員2' },
  preferred_date: '2026-12-10',
  preferred_start_time: '09:00',
  preferred_end_time: '18:00',
  submitted_at: '2026-11-20T09:00:00+09:00',
};
const shift = {
  id: 8,
  user: { id: 2, name: '従業員2' },
  work_date: '2026-12-10',
  start_time: '17:00',
  end_time: '22:00',
  status: 'PUBLISHED',
};

/** 応答を返す。Response はそのまま、それ以外は 200 の JSON で返す。 */
function stubApi(api: Record<string, unknown>) {
  const calls: { url: string; body: unknown }[] = [];
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
    calls.push({ url, body: init?.body });
    const path = (url.split('?')[0] ?? '').replace('/api/v1', '');
    const found = api[path];
    if (found instanceof Response) return Promise.resolve(found);
    return Promise.resolve(
      found === undefined
        ? Response.json({ code: 'NOT_FOUND', message: '' }, { status: 404 })
        : Response.json(found),
    );
  });
  return calls;
}

const conflict = (code: string) =>
  Response.json({ code, message: '' }, { status: 409 });

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('fetchManagedPreferences', () => {
  it('送信日時の新しい順、同じなら希望日の順に返す', async () => {
    const calls = stubApi({
      [LIST]: [
        { ...preference, id: 1, preferred_date: '2026-12-12' },
        { ...preference, id: 2, preferred_date: '2026-12-11' },
        { ...preference, id: 3, submitted_at: '2026-11-21T09:00:00+09:00' },
      ],
    });
    const result = await fetchManagedPreferences(PENDING_FILTER);
    expect(
      result.kind === 'loaded' && result.value.map(({ id }) => id),
    ).toEqual([3, 2, 1]);
    expect(calls[0]?.url).toContain('statuses=PENDING');
  });
});

describe('fetchManagedPreference', () => {
  it('希望日を含む対象期間と、同じ所属単位の希望日のシフトを合わせて返す', async () => {
    const calls = stubApi({
      [PREFERENCE]: preference,
      [PERIODS]: [
        {
          id: 1,
          target_start_date: '2026-12-01',
          target_end_date: '2026-12-09',
        },
        {
          id: 2,
          target_start_date: '2026-12-10',
          target_end_date: '2026-12-20',
        },
      ],
      [SHIFTS]: [shift, { ...shift, id: 9, start_time: '08:00' }],
    });
    expect(await fetchManagedPreference(5, directory)).toMatchObject({
      kind: 'loaded',
      value: { unit, period: { id: 2 }, shifts: [{ id: 9 }, { id: 8 }] },
    });
    const query = calls.find(({ url }) => url.includes(SHIFTS))?.url;
    expect(query).toContain('organization_unit=1');
    expect(query).toContain('period_start=2026-12-10&period_end=2026-12-10');
  });

  it('対象期間が無い場合と、取得できない場合を区別する', async () => {
    stubApi({ [PREFERENCE]: preference, [PERIODS]: [], [SHIFTS]: [] });
    expect(await fetchManagedPreference(5, directory)).toEqual({
      kind: 'loaded',
      value: { preference, unit, period: undefined, shifts: [] },
    });
    stubApi({ [PREFERENCE]: preference });
    expect(await fetchManagedPreference(5, directory)).toEqual({
      kind: 'loaded',
      value: { preference, unit, period: null, shifts: null },
    });
  });

  it('シフト希望を取得できない場合は、詳細を返さない', async () => {
    stubApi({});
    expect(await fetchManagedPreference(5, directory)).toMatchObject({
      kind: 'failed',
    });
  });
});

describe('シフト希望の承認・却下', () => {
  it('承認と却下を送る', async () => {
    const calls = stubApi({
      [`${PREFERENCE}/approve`]: new Response(null, { status: 204 }),
      [`${PREFERENCE}/reject`]: new Response(null, { status: 204 }),
    });
    expect(await approvePreference(5)).toEqual({ kind: 'done' });
    expect(await rejectPreference(5, ' 理由 ')).toEqual({ kind: 'done' });
    expect(JSON.parse(calls[1]?.body as string)).toEqual({
      rejection_reason: '理由',
    });
  });

  it.each([
    ['USER_DELETED', '対象の従業員が削除済みユーザーであるため'],
    ['WORK_DATE_IN_PAST', '希望日が当日より前であるため'],
    [
      'OUTSIDE_SHIFT_PREFERENCE_PERIOD',
      '希望日が、登録された対象期間に含まれていないため',
    ],
  ])('%s で承認できない理由を返す', async (code, reason) => {
    stubApi({ [`${PREFERENCE}/approve`]: conflict(code) });
    expect(await approvePreference(5)).toMatchObject({
      kind: 'rejected',
      message: `${reason}、シフト希望を承認できません。`,
    });
  });

  it('重複で承認できない場合は、重複するシフトだけを付けて返す', async () => {
    const calls = stubApi({
      [`${PREFERENCE}/approve`]: conflict('SHIFT_OVERLAPPING'),
      [PREFERENCE]: preference,
      [SHIFTS]: [shift, { ...shift, id: 9, start_time: '18:00' }],
    });
    expect(await approvePreference(5)).toMatchObject({
      kind: 'rejected',
      message:
        '希望日時が、登録済みのシフトと重複しているため、シフト希望を承認できません。重複しているシフト：2026/12/10（木） 17:00–22:00',
    });
    const query = calls.find(({ url }) => url.includes(SHIFTS))?.url;
    expect(query).toContain('users=2');
    expect(query).toContain('period_start=2026-12-09&period_end=2026-12-11');
  });
});
