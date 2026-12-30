import { afterEach, describe, expect, it, vi } from 'vitest';
import type {
  ManagedUser,
  Shift,
  ShiftPreferencePeriod,
} from '../src/api/generated/model';
import {
  buildRoster,
  fetchOverlapMessage,
  initialPeriod,
  removeShift,
  saveShift,
  shiftInputError,
} from '../src/roster';

const TODAY = '2026-12-10';
const PERIODS = [{ from: '2026-12-01', to: '2026-12-31' }];
const INPUT = {
  work_date: '2026-12-11',
  start_time: '09:00',
  end_time: '18:00',
};
const SHIFT = {
  id: 5,
  ...INPUT,
  user: { id: 1, name: '従業員' },
  status: 'DRAFT',
} as Shift;

function stub(status: number, body: unknown = null) {
  const calls: Array<{ url: string; method?: string; body?: unknown }> = [];
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
    calls.push({
      url,
      method: init?.method,
      body: init?.body ? JSON.parse(init.body as string) : undefined,
    });
    return Promise.resolve(
      status === 204
        ? new Response(null, { status })
        : Response.json(body, { status }),
    );
  });
  return calls;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('initialPeriod', () => {
  const period = (id: number, from: string, to: string) =>
    ({
      id,
      target_start_date: from,
      target_end_date: to,
    }) as ShiftPreferencePeriod;
  const periods = [
    period(1, '2026-12-01', '2026-12-09'),
    period(2, '2026-12-15', '2026-12-31'),
  ];

  it.each([
    ['2026-12-05', 1],
    ['2026-12-10', 2],
    ['2027-01-10', 2],
  ])('%s では対象期間 %i を選ぶ', (today, id) => {
    expect(initialPeriod(periods, today)?.id).toBe(id);
  });

  it('対象期間が無ければ null', () => {
    expect(initialPeriod([], TODAY)).toBeNull();
  });
});

describe('buildRoster', () => {
  it('管理先の従業員だけを並べ、削除済みユーザーはシフトがある場合だけ含める', () => {
    const user = (id: number, unit: number, deleted_at: string | null = null) =>
      ({ id, organization_unit: { id: unit }, deleted_at }) as ManagedUser;
    const users = [
      user(1, 1),
      user(2, 2),
      user(3, 1, 'x'),
      user(4, 1, 'x'),
      user(5, 1),
    ];
    const shifts = [
      { id: 1, user: { id: 1 } },
      { id: 2, user: { id: 4 } },
    ] as Shift[];
    expect(
      buildRoster(users, 1, shifts).map((row) => [
        row.user.id,
        row.shifts.length,
      ]),
    ).toEqual([
      [1, 1],
      [4, 1],
      [5, 0],
    ]);
  });
});

describe('shiftInputError', () => {
  it.each([
    [{}, null],
    [{ work_date: TODAY }, null],
    [{ start_time: '22:00', end_time: '06:00' }, null],
    [{ work_date: '' }, '入力してください'],
    [{ start_time: '' }, '入力してください'],
    [{ end_time: '09:00' }, '異なる時刻'],
    [{ work_date: '2026-12-09' }, '当日以降'],
    [{ work_date: '2027-01-01' }, '対象期間に含まれていません'],
  ])('%o を検査する', (change, expected) => {
    const error = shiftInputError(
      { ...INPUT, ...change },
      null,
      PERIODS,
      TODAY,
    );
    if (expected === null) expect(error).toBeNull();
    else expect(error).toContain(expected);
  });

  it('変更前と同じ内容は誤り。API の時刻に秒が付いていても比べられる', () => {
    const before = { ...INPUT, start_time: '09:00:00', end_time: '18:00:00' };
    expect(shiftInputError(INPUT, before, PERIODS, TODAY)).toContain(
      '変更前と同じ',
    );
  });
});

describe('fetchOverlapMessage', () => {
  it('前後の日も含めて取得し、重複しているシフトを返す', async () => {
    const night = {
      ...SHIFT,
      work_date: '2026-12-10',
      start_time: '22:00',
      end_time: '10:00',
    };
    const calls = stub(200, [night]);
    const result = await fetchOverlapMessage(1, INPUT, null);
    expect(result).toMatchObject({ kind: 'loaded' });
    expect(result.kind === 'loaded' && result.value).toContain(
      '2026/12/10（木） 22:00–翌10:00（下書き）',
    );
    expect(calls[0]?.url).toContain('period_start=2026-12-10');
    expect(calls[0]?.url).toContain('period_end=2026-12-12');
  });

  it('変更するシフト自身とは比べない', async () => {
    stub(200, [SHIFT]);
    expect(await fetchOverlapMessage(1, INPUT, 5)).toEqual({
      kind: 'loaded',
      value: null,
    });
  });

  it('取得できなければ、判定できないことを返す', async () => {
    stub(500, {});
    expect(await fetchOverlapMessage(1, INPUT, null)).toMatchObject({
      kind: 'failed',
    });
  });
});

describe('saveShift', () => {
  it('登録では従業員を渡し、変更では渡さない', async () => {
    const created = stub(201, SHIFT);
    expect(await saveShift(1, INPUT, null)).toEqual({ kind: 'submitted' });
    expect(created[0]).toMatchObject({
      method: 'POST',
      body: { user: 1, ...INPUT },
    });
    const changed = stub(204);
    expect(await saveShift(1, INPUT, 5)).toEqual({ kind: 'submitted' });
    expect(changed[0]).toMatchObject({ method: 'PUT', body: INPUT });
    expect(changed[0]?.url).toContain('/shifts/5');
  });

  it.each([
    ['INVALID_INPUT', 'invalid', '誤り'],
    ['WORK_DATE_IN_PAST', 'invalid', '当日以降'],
    ['OUTSIDE_SHIFT_PREFERENCE_PERIOD', 'invalid', '対象期間'],
    ['SHIFT_OVERLAPPING', 'invalid', '重複'],
    ['SHIFT_UNCHANGED', 'invalid', '変更前と同じ'],
    ['SHIFT_WORKED', 'rejected', '勤務済み'],
    ['NOT_FOUND', 'rejected', '変更できません'],
    ['FORBIDDEN', 'rejected', '権限'],
    ['INTERNAL_ERROR', 'failed', '保存に失敗'],
  ])('%s は %s にする', async (code, kind, message) => {
    stub(409, { code, message: '' });
    const outcome = await saveShift(1, INPUT, 5);
    expect(outcome.kind).toBe(kind);
    expect('message' in outcome && outcome.message).toContain(message);
  });
});

describe('removeShift', () => {
  it('削除できない理由を返す', async () => {
    stub(204);
    expect(await removeShift(5)).toEqual({ kind: 'submitted' });
    stub(409, { code: 'SHIFT_IN_PROGRESS', message: '' });
    expect(await removeShift(5)).toEqual({
      kind: 'rejected',
      message: '勤務中であるため、シフトを削除できません。',
    });
  });

  it('応答を受け取れなければ、削除されている場合があることを返す', async () => {
    vi.stubGlobal('fetch', () => Promise.reject(new Error('offline')));
    const outcome = await removeShift(5);
    expect(outcome.kind).toBe('failed');
    expect('message' in outcome && outcome.message).toContain(
      '削除されている場合があります',
    );
  });
});
