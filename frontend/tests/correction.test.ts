import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PunchType } from '../src/api/generated/model';
import {
  correctionError,
  fetchCorrectionTarget,
  nextPunchInput,
  punchesError,
  submitCorrection,
  targetDateError,
  toPunch,
  toPunchInput,
  withSeconds,
  type PunchInput,
} from '../src/correction';

const DATE = '2026-12-10';
const punch = (type: PunchType, time: string, date = DATE): PunchInput => ({
  type,
  at: time && `${date}T${time}`,
});
const WORK = [punch('CLOCK_IN', '09:00:00'), punch('CLOCK_OUT', '18:00:00')];

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('targetDateError', () => {
  it.each([
    ['当日', '2027-01-15', '2027-01-15', null],
    ['当日より後', '2027-01-16', '2027-01-15', '当日より後'],
    ['前月の初日', '2026-12-01', '2027-01-15', null],
    ['前々月の末日', '2026-11-30', '2027-01-15', '期限'],
    ['指定なし', '', '2027-01-15', '指定されていません'],
    ['実在しない日', '2026-02-30', '2027-01-15', '指定されていません'],
  ])('%s', (_name, date, today, expected) => {
    const error = targetDateError(date, today);
    if (expected === null) expect(error).toBeNull();
    else expect(error).toContain(expected);
  });
});

describe('punchesError', () => {
  it.each<[string, PunchInput[]]>([
    ['休憩なし', WORK],
    [
      '休憩 2 回',
      [
        punch('CLOCK_IN', '09:00:00'),
        punch('BREAK_START', '12:00:00'),
        punch('BREAK_END', '13:00:00'),
        punch('BREAK_START', '15:00:00'),
        punch('BREAK_END', '15:10:00'),
        punch('CLOCK_OUT', '18:00:00'),
      ],
    ],
    [
      '1 日に 2 回の勤務',
      [...WORK, punch('CLOCK_IN', '20:00:00'), punch('CLOCK_OUT', '21:00:00')],
    ],
    [
      '日をまたぐ勤務',
      [
        punch('CLOCK_IN', '22:00:00'),
        punch('CLOCK_OUT', '06:00:00', '2026-12-11'),
      ],
    ],
  ])('%sを受け付ける', (_name, inputs) => {
    expect(punchesError(inputs, DATE)).toBeNull();
  });

  it.each<[string, PunchInput[], string]>([
    ['日時が未入力', [punch('CLOCK_IN', '')], '1番目の打刻：打刻日時'],
    [
      '出勤で始まらない',
      [punch('CLOCK_OUT', '18:00:00')],
      '1番目の打刻：出勤、',
    ],
    [
      '休憩終了が無い',
      [
        punch('CLOCK_IN', '09:00:00'),
        punch('BREAK_START', '12:00:00'),
        punch('CLOCK_OUT', '18:00:00'),
      ],
      '3番目の打刻：出勤、',
    ],
    [
      '出勤が対象日でない',
      [
        punch('CLOCK_IN', '09:00:00', '2026-12-09'),
        punch('CLOCK_OUT', '18:00:00'),
      ],
      '対象日の日時',
    ],
    [
      '同じ日時が続く',
      [punch('CLOCK_IN', '09:00:00'), punch('CLOCK_OUT', '09:00:00')],
      '2番目の打刻：打刻日時には、1つ前',
    ],
    ['退勤で終わらない', [punch('CLOCK_IN', '09:00:00')], '最後の打刻は退勤'],
  ])('%s場合は誤りにする', (_name, inputs, message) => {
    expect(punchesError(inputs, DATE)).toContain(message);
  });
});

describe('correctionError', () => {
  it('変更と申請理由があれば受け付ける', () => {
    expect(correctionError(WORK, '打刻忘れ', DATE, [], '申請理由')).toBeNull();
  });

  it('現在の打刻と同じ内容は誤りにする', () => {
    expect(
      correctionError(WORK, '打刻忘れ', DATE, [...WORK], '申請理由'),
    ).toContain('同じ内容');
  });

  it('空白だけの理由は、渡した項目名で誤りにする', () => {
    expect(correctionError(WORK, ' 　\n', DATE, [], '修正理由')).toContain(
      '修正理由',
    );
  });
});

describe('打刻の入力値', () => {
  it('API の日時と、日本時間の入力値を変換する', () => {
    const input = toPunchInput({
      type: 'CLOCK_IN',
      punched_at: '2026-12-10T00:00:05Z',
    });
    expect(input).toEqual(punch('CLOCK_IN', '09:00:05'));
    expect(toPunch(input).punched_at).toBe('2026-12-10T09:00:05+09:00');
  });

  it('秒が省かれた値に秒を補う', () => {
    expect(withSeconds('2026-12-10T09:00')).toBe('2026-12-10T09:00:00');
    expect(withSeconds('2026-12-10T09:00:05')).toBe('2026-12-10T09:00:05');
    expect(withSeconds('')).toBe('');
  });

  it('追加する行は、そのまま送信できない値にする', () => {
    expect(punchesError([nextPunchInput([])], DATE)).not.toBeNull();
    const open = [punch('CLOCK_IN', '09:00:00')];
    expect(nextPunchInput(open).type).toBe('CLOCK_OUT');
    expect(punchesError([...open, nextPunchInput(open)], DATE)).toContain(
      '1つ前',
    );
  });
});

describe('fetchCorrectionTarget', () => {
  it('対象日の打刻と、未処理の申請だけを取得する', async () => {
    const punches = WORK.map(toPunch);
    const fetchMock = vi.fn<typeof fetch>((url) =>
      Promise.resolve(
        Response.json(
          (url as string).includes('attendance-records')
            ? [{ punches }]
            : [{ id: 1 }],
        ),
      ),
    );
    vi.stubGlobal('fetch', fetchMock);
    expect(await fetchCorrectionTarget(DATE)).toEqual({
      kind: 'loaded',
      value: { punches, pendingRequest: { id: 1 } },
    });
    const query = `period_start=${DATE}&period_end=${DATE}`;
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      `/api/v1/me/attendance-records?${query}`,
      `/api/v1/me/attendance-correction-requests?${query}&statuses=PENDING`,
    ]);
  });

  it('取得できない場合は、打刻なしにせず理由を返す', async () => {
    vi.stubGlobal('fetch', () => Promise.reject(new Error('network')));
    expect(await fetchCorrectionTarget(DATE)).toMatchObject({ kind: 'failed' });
  });
});

describe('submitCorrection', () => {
  it('日本時間のオフセットを付け、申請理由の前後の空白を除いて送る', async () => {
    const fetchMock = vi.fn<typeof fetch>(() =>
      Promise.resolve(new Response(null, { status: 201 })),
    );
    vi.stubGlobal('fetch', fetchMock);
    expect(await submitCorrection(DATE, WORK, ' 打刻忘れ\n', null)).toEqual({
      kind: 'submitted',
    });
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe('/api/v1/me/attendance-correction-requests');
    expect(init?.method).toBe('POST');
    expect(JSON.parse(init?.body as string)).toEqual({
      target_date: DATE,
      corrected_punches: [
        { type: 'CLOCK_IN', punched_at: '2026-12-10T09:00:00+09:00' },
        { type: 'CLOCK_OUT', punched_at: '2026-12-10T18:00:00+09:00' },
      ],
      request_reason: '打刻忘れ',
    });
  });

  it('勤怠修正申請を指定すると、対象日を送らずに変更する', async () => {
    const fetchMock = vi.fn<typeof fetch>(() =>
      Promise.resolve(new Response(null, { status: 204 })),
    );
    vi.stubGlobal('fetch', fetchMock);
    expect(await submitCorrection(DATE, WORK, '理由', 5)).toEqual({
      kind: 'submitted',
    });
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe('/api/v1/attendance-correction-requests/5');
    expect(init?.method).toBe('PUT');
    expect(Object.keys(JSON.parse(init?.body as string) as object)).toEqual([
      'corrected_punches',
      'request_reason',
    ]);
  });

  it.each([
    [400, 'INVALID_INPUT', 'invalid'],
    [409, 'TARGET_DATE_IN_FUTURE', 'rejected'],
    [409, 'CORRECTION_DEADLINE_PASSED', 'rejected'],
    [409, 'PENDING_REQUEST_EXISTS', 'rejected'],
    [409, 'NOT_PENDING', 'rejected'],
    [404, 'NOT_FOUND', 'rejected'],
    [403, 'ORGANIZATION_UNIT_NOT_SET', 'rejected'],
    [401, 'UNAUTHENTICATED', 'rejected'],
    [500, 'INTERNAL_ERROR', 'failed'],
  ])('%i %s を %s として返す', async (status, code, kind) => {
    vi.stubGlobal('fetch', () =>
      Promise.resolve(Response.json({ code, message: '' }, { status })),
    );
    expect(await submitCorrection(DATE, WORK, '理由', null)).toMatchObject({
      kind,
    });
  });

  it('応答を受け取れない場合は、登録済みの場合があることを返す', async () => {
    vi.stubGlobal('fetch', () => Promise.reject(new Error('network')));
    const outcome = await submitCorrection(DATE, WORK, '理由', null);
    expect(outcome.kind === 'failed' && outcome.message).toContain(
      '変更されている場合があります',
    );
  });
});
