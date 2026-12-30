import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Shift, ShiftPreferencePeriod } from '../src/api/generated/model';
import {
  draftShifts,
  formatAcceptance,
  periodInputError,
  periodOverlapError,
  publishPeriod,
  registerPeriod,
  type PeriodInput,
} from '../src/shift-periods';

const INPUT: PeriodInput = {
  target: { from: '2027-01-01', to: '2027-01-15' },
  acceptanceStart: '2026-12-01T09:00',
  acceptanceEnd: '2026-12-20T18:00',
};

function stub(status: number, body: unknown = null) {
  const calls: Array<{ url: string; body?: unknown }> = [];
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
    calls.push({
      url,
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

describe('periodInputError', () => {
  const target = (from: string, to: string) => ({ target: { from, to } });

  it.each([
    [{}, null],
    [target('2027-01-01', '2027-01-01'), null],
    [target('', '2027-01-15'), '開始日と終了日を入力'],
    [target('2027-01-16', '2027-01-15'), '開始日以降'],
    [{ acceptanceStart: '' }, '受付開始日時と受付終了日時を入力'],
    [{ acceptanceEnd: INPUT.acceptanceStart }, '受付開始日時より後'],
  ])('%o を検査する', (change, expected) => {
    const error = periodInputError({ ...INPUT, ...change });
    if (expected === null) expect(error).toBeNull();
    else expect(error).toContain(expected);
  });
});

describe('periodOverlapError', () => {
  const registered = (from: string, to: string) =>
    [
      { target_start_date: from, target_end_date: to },
    ] as ShiftPreferencePeriod[];

  it('1 日でも重なれば、重なっている対象期間を返す', () => {
    expect(
      periodOverlapError(INPUT.target, registered('2027-01-15', '2027-01-31')),
    ).toContain('2027/01/15–2027/01/31');
    expect(
      periodOverlapError(INPUT.target, registered('2027-01-16', '2027-01-31')),
    ).toBeNull();
  });
});

describe('formatAcceptance', () => {
  it('受付期間を表示する形にする', () => {
    expect(formatAcceptance(INPUT)).toBe('2026/12/01 09:00–2026/12/20 18:00');
  });
});

describe('registerPeriod', () => {
  it('日時を日本時間として渡す', async () => {
    const calls = stub(201, {});
    expect(await registerPeriod(2, INPUT)).toEqual({ kind: 'submitted' });
    expect(calls[0]?.body).toEqual({
      organization_unit: 2,
      target_start_date: '2027-01-01',
      target_end_date: '2027-01-15',
      acceptance_start_at: '2026-12-01T09:00:00+09:00',
      acceptance_end_at: '2026-12-20T18:00:00+09:00',
    });
  });

  it.each([
    ['INVALID_INPUT', 'invalid'],
    ['SHIFT_PREFERENCE_PERIOD_OVERLAPPING', 'invalid'],
    ['NOT_FOUND', 'rejected'],
    ['FORBIDDEN', 'rejected'],
    ['INTERNAL_ERROR', 'failed'],
  ])('%s は %s にする', async (code, kind) => {
    stub(409, { code, message: '' });
    expect((await registerPeriod(2, INPUT)).kind).toBe(kind);
  });
});

describe('publishPeriod', () => {
  it('対象期間を指定して公開する', async () => {
    const calls = stub(204);
    expect(await publishPeriod(7)).toEqual({ kind: 'submitted' });
    expect(calls[0]?.url).toContain(
      '/shift-preference-periods/7/publish-shifts',
    );
  });

  it.each([
    ['NO_DRAFT_SHIFTS', 'rejected'],
    ['NOT_FOUND', 'rejected'],
    ['UNAUTHENTICATED', 'rejected'],
    ['INTERNAL_ERROR', 'failed'],
  ])('%s は %s にする', async (code, kind) => {
    stub(409, { code, message: '' });
    expect((await publishPeriod(7)).kind).toBe(kind);
  });

  it('応答を受け取れなければ、完了している場合があることを返す', async () => {
    vi.stubGlobal('fetch', () => Promise.reject(new Error('offline')));
    const outcome = await publishPeriod(7);
    expect('message' in outcome && outcome.message).toContain(
      '完了している場合があります',
    );
  });
});

describe('draftShifts', () => {
  it('下書きだけを返す', () => {
    const shifts = [
      { id: 1, status: 'DRAFT' },
      { id: 2, status: 'PUBLISHED' },
    ] as Shift[];
    expect(draftShifts(shifts).map(({ id }) => id)).toEqual([1]);
  });
});
