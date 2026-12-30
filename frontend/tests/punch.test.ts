import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AttendanceStatus, PunchType } from '../src/api/generated/model';
import {
  AVAILABLE_PUNCHES,
  formatShiftTime,
  recordPunch,
  requestPunch,
} from '../src/punch';

const TODAY = '2026-12-30';
const SHIFT = { id: 1, start_time: '09:00', end_time: '18:00' };
const RESULT = {
  type: 'CLOCK_IN',
  punched_at: '2026-12-30T09:00:05+09:00',
  attendance_status: 'ON_DUTY',
};

function stubFetch(...responses: Array<Response | Error>) {
  const fetchMock = vi.fn<typeof fetch>();
  for (const response of responses) {
    if (response instanceof Error) fetchMock.mockRejectedValueOnce(response);
    else fetchMock.mockResolvedValueOnce(response);
  }
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function calls(fetchMock: ReturnType<typeof stubFetch>) {
  return fetchMock.mock.calls.map(([url, init]) => [
    init?.method,
    url,
    init?.body,
  ]);
}

const LIST_SHIFTS = [
  'GET',
  `/api/v1/me/shifts?period_start=${TODAY}&period_end=${TODAY}`,
  undefined,
];
const punchCall = (type: PunchType) => [
  'POST',
  '/api/v1/me/punches',
  JSON.stringify({ type }),
];

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('AVAILABLE_PUNCHES', () => {
  it.each<[AttendanceStatus, PunchType[]]>([
    ['OFF_DUTY', ['CLOCK_IN']],
    ['ON_DUTY', ['BREAK_START', 'CLOCK_OUT']],
    ['ON_BREAK', ['BREAK_END']],
  ])('%s で打刻できる種類', (status, types) => {
    expect(AVAILABLE_PUNCHES[status]).toEqual(types);
  });
});

describe('requestPunch', () => {
  it('当日の公開済みのシフトがあれば、出勤を記録する', async () => {
    const fetchMock = stubFetch(
      Response.json([SHIFT]),
      Response.json(RESULT, { status: 201 }),
    );
    expect(await requestPunch('CLOCK_IN', TODAY)).toEqual({
      kind: 'recorded',
      result: RESULT,
    });
    expect(calls(fetchMock)).toEqual([LIST_SHIFTS, punchCall('CLOCK_IN')]);
  });

  it('当日の公開済みのシフトが無ければ、出勤を記録せずに確認を求める', async () => {
    const fetchMock = stubFetch(Response.json([]));
    expect(await requestPunch('CLOCK_IN', TODAY)).toEqual({ kind: 'noShift' });
    expect(calls(fetchMock)).toEqual([LIST_SHIFTS]);
  });

  it.each([
    ['通信の失敗', new Error('network')],
    ['エラーの応答', Response.json({ code: 'INVALID_INPUT' }, { status: 400 })],
  ])(
    'シフトの取得が%sになった場合は、出勤を記録しない',
    async (_name, response) => {
      const fetchMock = stubFetch(response);
      expect(await requestPunch('CLOCK_IN', TODAY)).toMatchObject({
        kind: 'failed',
      });
      expect(fetchMock).toHaveBeenCalledTimes(1);
    },
  );

  it.each<PunchType>(['CLOCK_OUT', 'BREAK_START', 'BREAK_END'])(
    '%s はシフトを調べずに記録する',
    async (type) => {
      const fetchMock = stubFetch(Response.json(RESULT, { status: 201 }));
      await requestPunch(type, TODAY);
      expect(calls(fetchMock)).toEqual([punchCall(type)]);
    },
  );
});

describe('recordPunch', () => {
  it.each([
    [409, 'PUNCH_TYPE_NOT_ALLOWED', '勤務ステータスでは、退勤を打刻できません'],
    [403, 'ORGANIZATION_UNIT_NOT_SET', '所属が設定されていない'],
    [401, 'UNAUTHENTICATED', 'ログインしていない'],
    [500, 'INTERNAL_ERROR', '保存に失敗しました'],
  ])('%i %s の理由を返す', async (status, code, message) => {
    stubFetch(Response.json({ code, message: '開発者向け' }, { status }));
    const outcome = await recordPunch('CLOCK_OUT');
    expect(outcome.kind === 'failed' && outcome.message).toContain(message);
  });

  it('応答を受け取れない場合は、記録済みの場合があることを返す', async () => {
    stubFetch(new Error('network'));
    const outcome = await recordPunch('CLOCK_IN');
    expect(outcome.kind === 'failed' && outcome.message).toContain(
      '記録されている場合があります',
    );
  });
});

describe('formatShiftTime', () => {
  it('分まで表示し、翌日に終わるシフトに「翌」を付ける', () => {
    expect(
      formatShiftTime({ start_time: '09:00:00', end_time: '18:00:00' }),
    ).toBe('09:00–18:00');
    expect(formatShiftTime({ start_time: '22:00', end_time: '06:00' })).toBe(
      '22:00–翌06:00',
    );
  });
});
