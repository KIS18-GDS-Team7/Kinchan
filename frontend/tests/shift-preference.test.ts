import { afterEach, describe, expect, it, vi } from 'vitest';
import type {
  ShiftPreference,
  ShiftPreferencePeriod,
  ShiftPreferenceStatus,
} from '../src/api/generated/model';
import {
  applyBatch,
  batchError,
  defaultPeriod,
  fetchPreferences,
  initialInputs,
  mergeInputs,
  planSave,
  preferenceDays,
  savePreferences,
  withdrawPreference,
  type SaveMode,
  type TimeInput,
} from '../src/shift-preference';

const PERIOD = { from: '2026-12-01', to: '2026-12-03' };
const DAY = '2026-12-01';
const preference = (
  status: ShiftPreferenceStatus,
  change: Partial<ShiftPreference> = {},
): ShiftPreference => ({
  id: 1,
  user: { id: 7, name: '従業員7' },
  preferred_date: DAY,
  preferred_start_time: '09:00:00',
  preferred_end_time: '18:00:00',
  submitted_at: null,
  status,
  rejection_reason: '',
  shift: null,
  ...change,
});
const time = (start: string, end: string): TimeInput => ({ start, end });

afterEach(() => {
  vi.unstubAllGlobals();
});

function stubFetch(respond: () => Response) {
  const fetchMock = vi.fn<typeof fetch>(() => Promise.resolve(respond()));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

describe('defaultPeriod', () => {
  const period = (id: number, is_accepting: boolean) =>
    ({
      id,
      is_accepting,
      target_start_date: `2026-12-0${id}`,
    }) as ShiftPreferencePeriod;

  it('受付期間中のもの、無ければ今日までに始まった最後のものを返す', () => {
    const closed = [1, 3, 5].map((id) => period(id, false));
    expect(defaultPeriod([...closed, period(7, true)], '2026-12-04')?.id).toBe(
      7,
    );
    expect(defaultPeriod(closed, '2026-12-04')?.id).toBe(3);
    expect(defaultPeriod(closed, '2026-11-30')?.id).toBe(1);
    expect(defaultPeriod([], '2026-12-04')).toBeUndefined();
  });
});

describe('preferenceDays', () => {
  it('「取り下げ」だけの日は、シフト希望が無い日と同じに扱う', () => {
    const days = preferenceDays(PERIOD, [
      preference('WITHDRAWN'),
      preference('WITHDRAWN', { id: 2, preferred_date: '2026-12-02' }),
      preference('PENDING', { id: 3, preferred_date: '2026-12-02' }),
    ]);
    expect(days.map(({ existing }) => existing?.id)).toEqual([
      undefined,
      3,
      undefined,
    ]);
  });
});

describe('planSave', () => {
  const plan = (
    status: ShiftPreferenceStatus | null,
    input: TimeInput,
    mode: SaveMode,
  ) => {
    const days = preferenceDays(PERIOD, status ? [preference(status)] : []);
    return planSave(days, { ...initialInputs(days), [DAY]: input }, mode);
  };
  const SAME = time('09:00', '18:00');
  const OTHER = time('22:00', '06:00');
  const NONE = time('', '');

  it.each<[string, ShiftPreferenceStatus | null, TimeInput, SaveMode]>([
    ['新しい日の送信', null, OTHER, 'PENDING'],
    ['新しい日の下書き', null, OTHER, 'DRAFT'],
    ['未処理の変更の送信', 'PENDING', OTHER, 'PENDING'],
    ['変えていない下書きの送信', 'DRAFT', SAME, 'PENDING'],
    ['下書きの変更の保存', 'DRAFT', OTHER, 'DRAFT'],
    ['取り下げた日の再送信', 'WITHDRAWN', SAME, 'PENDING'],
  ])('%s では、その日を保存する', (_name, status, input, mode) => {
    expect(plan(status, input, mode)).toEqual({
      kind: 'ready',
      changes: [{ date: DAY, ...input }],
      clearedDrafts: [],
    });
  });

  it.each<[string, ShiftPreferenceStatus | null, TimeInput, SaveMode, string]>([
    ['入力が無い', null, NONE, 'PENDING', '1日以上'],
    ['変えていない未処理だけ', 'PENDING', SAME, 'PENDING', '1日以上'],
    ['変えていない下書きの保存', 'DRAFT', SAME, 'DRAFT', '1日以上'],
    ['承認済の日', 'APPROVED', OTHER, 'PENDING', '1日以上'],
    ['却下の日', 'REJECTED', OTHER, 'PENDING', '1日以上'],
    ['開始だけ', null, time('09:00', ''), 'PENDING', '両方'],
    ['終了だけ', null, time('', '09:00'), 'DRAFT', '両方'],
    ['開始と終了が同じ', null, time('09:00', '09:00'), 'PENDING', '異なる'],
    ['未処理の時刻を消す', 'PENDING', NONE, 'PENDING', '消せません'],
    ['未処理を変えて下書き', 'PENDING', OTHER, 'DRAFT', '下書きとして'],
  ])('%s 場合は、誤りを返す', (_name, status, input, mode, expected) => {
    const result = plan(status, input, mode);
    expect(result.kind === 'invalid' && result.message).toContain(expected);
  });

  it('変えていない未処理の日があっても、他の日を下書きにできる', () => {
    const days = preferenceDays(PERIOD, [preference('PENDING')]);
    const inputs = { ...initialInputs(days), '2026-12-02': OTHER };
    expect(planSave(days, inputs, 'DRAFT')).toMatchObject({
      kind: 'ready',
      changes: [{ date: '2026-12-02' }],
    });
  });

  it('時刻を消した下書きの日は、保存せずに返す', () => {
    const days = preferenceDays(PERIOD, [preference('DRAFT')]);
    const inputs = { [DAY]: NONE, '2026-12-02': OTHER };
    expect(planSave(days, inputs, 'PENDING')).toMatchObject({
      changes: [{ date: '2026-12-02' }],
      clearedDrafts: [DAY],
    });
  });
});

describe('mergeInputs', () => {
  it('変更できる日の、変更した入力だけを引き継ぐ', () => {
    const before = preferenceDays(PERIOD, [preference('PENDING')]);
    const inputs = {
      [DAY]: time('10:00', '19:00'),
      '2026-12-02': time('10:00', '19:00'),
      '2026-12-03': time('', ''),
    };
    const after = preferenceDays(PERIOD, [
      preference('APPROVED'),
      preference('DRAFT', { id: 2, preferred_date: '2026-12-03' }),
    ]);
    expect(mergeInputs(before, inputs, after)).toEqual({
      [DAY]: time('09:00', '18:00'),
      '2026-12-02': time('10:00', '19:00'),
      '2026-12-03': time('09:00', '18:00'),
    });
  });
});

describe('まとめて入力', () => {
  it('選んだ日だけに設定する', () => {
    const inputs = { a: time('', ''), b: time('', '') };
    const batch = time('09:00', '18:00');
    expect(applyBatch(inputs, new Set(['b']), batch)).toEqual({
      a: time('', ''),
      b: batch,
    });
  });

  it.each([
    [time('09:00', ''), [DAY], '時刻を指定'],
    [time('09:00', '09:00'), [DAY], '異なる'],
    [time('09:00', '18:00'), [], '日を選択'],
  ])('%o と %o の誤りを返す', (batch, dates, expected) => {
    expect(batchError(batch, new Set(dates))).toContain(expected);
  });

  it('誤りが無ければ null を返す', () => {
    expect(batchError(time('09:00', '18:00'), new Set([DAY]))).toBeNull();
  });
});

describe('fetchPreferences', () => {
  it('対象期間で絞り、希望日の順に返す', async () => {
    const fetchMock = stubFetch(() =>
      Response.json([
        preference('DRAFT', { id: 1, preferred_date: '2026-12-03' }),
        preference('DRAFT', { id: 2 }),
      ]),
    );
    const result = await fetchPreferences(PERIOD);
    expect(
      result.kind === 'loaded' && result.value.map(({ id }) => id),
    ).toEqual([2, 1]);
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      '/api/v1/me/shift-preferences?period_start=2026-12-01&period_end=2026-12-03',
    );
  });
});

describe('savePreferences', () => {
  const CHANGES = [{ date: DAY, start: '09:00', end: '18:00' }];

  it('対象期間、処理状態、希望を送る', async () => {
    const fetchMock = stubFetch(() => new Response(null, { status: 204 }));
    expect(await savePreferences(3, 'DRAFT', CHANGES)).toEqual({
      kind: 'saved',
    });
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe('/api/v1/me/shift-preferences');
    expect(JSON.parse(init?.body as string)).toEqual({
      shift_preference_period: 3,
      status: 'DRAFT',
      shift_preferences: [
        {
          preferred_date: DAY,
          preferred_start_time: '09:00',
          preferred_end_time: '18:00',
        },
      ],
    });
  });

  it.each([
    [400, 'INVALID_INPUT', 'invalid'],
    [409, 'OUTSIDE_SHIFT_PREFERENCE_PERIOD', 'invalid'],
    [409, 'SHIFT_PREFERENCE_NOT_EDITABLE', 'stale'],
    [409, 'OUTSIDE_ACCEPTANCE_PERIOD', 'rejected'],
    [404, 'NOT_FOUND', 'rejected'],
    [403, 'ORGANIZATION_UNIT_NOT_SET', 'rejected'],
    [401, 'UNAUTHENTICATED', 'rejected'],
    [500, 'INTERNAL_ERROR', 'failed'],
  ])('%i %s を %s として返す', async (status, code, kind) => {
    stubFetch(() => Response.json({ code, message: '' }, { status }));
    expect(await savePreferences(3, 'PENDING', CHANGES)).toMatchObject({
      kind,
    });
  });

  it('通信に失敗したら、保存済みの場合があることを返す', async () => {
    vi.stubGlobal('fetch', () => Promise.reject(new Error('network')));
    expect(await savePreferences(3, 'PENDING', CHANGES)).toMatchObject({
      kind: 'failed',
      message: expect.stringContaining('保存されている場合') as string,
    });
  });
});

describe('withdrawPreference', () => {
  it('シフト希望の取り下げを要求する', async () => {
    const fetchMock = stubFetch(() => new Response(null, { status: 204 }));
    expect(await withdrawPreference(5)).toEqual({ kind: 'withdrawn' });
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      '/api/v1/shift-preferences/5/withdraw',
    );
  });
});
