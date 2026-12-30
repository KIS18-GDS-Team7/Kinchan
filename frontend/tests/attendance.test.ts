import { afterEach, describe, expect, it, vi } from 'vitest';
import type {
  AttendanceCorrectionRequest,
  AttendanceRecord,
  Shift,
} from '../src/api/generated/model';
import {
  buildAttendanceDays,
  canRequestCorrection,
  fetchAttendanceDays,
  fetchCorrectionHistories,
  formatMinutes,
  formatPunchTime,
  periodError,
} from '../src/attendance';

const user = { id: 1, name: '従業員' };

function record(target_date: string): AttendanceRecord {
  return {
    id: 1,
    user,
    target_date,
    punches: [],
    break_minutes: 0,
    work_minutes: 0,
  };
}

function shift(id: number, work_date: string, start_time: string): Shift {
  return {
    id,
    user,
    work_date,
    start_time,
    end_time: '23:00',
    status: 'PUBLISHED',
    deleted_at: null,
    is_worked: false,
    is_in_progress: false,
  };
}

function request(
  id: number,
  target_date: string,
  submitted_at: string,
): AttendanceCorrectionRequest {
  return {
    id,
    user,
    target_date,
    corrected_punches: [],
    request_reason: '',
    submitted_at,
    status: 'PENDING',
    rejection_reason: '',
    attendance_record: null,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('buildAttendanceDays', () => {
  it('勤怠記録とシフトのどちらかがある日を、日付の順にまとめる', () => {
    const days = buildAttendanceDays(
      [record('2026-12-03')],
      [
        shift(1, '2026-12-03', '18:00'),
        shift(2, '2026-12-03', '09:00'),
        shift(3, '2026-12-01', '09:00'),
      ],
      [
        request(2, '2026-12-03', '2026-12-05T09:00:00+09:00'),
        request(1, '2026-12-03', '2026-12-04T09:00:00+09:00'),
      ],
    );
    expect(days.map((day) => day.date)).toEqual(['2026-12-01', '2026-12-03']);
    expect(days[0]?.record).toBeNull();
    expect(days[1]?.shifts.map(({ id }) => id)).toEqual([2, 1]);
    expect(days[1]?.requests.map(({ id }) => id)).toEqual([1, 2]);
  });

  it('勤怠修正申請だけがある日は含めない', () => {
    const requests = [request(1, '2026-12-03', '2026-12-04T09:00:00+09:00')];
    expect(buildAttendanceDays([], [], requests)).toEqual([]);
  });
});

describe('canRequestCorrection', () => {
  it('当日までを対象日にできる', () => {
    expect(canRequestCorrection('2026-12-30', '2026-12-30')).toBe(true);
    expect(canRequestCorrection('2026-12-31', '2026-12-30')).toBe(false);
  });
});

describe('periodError', () => {
  it('開始日と終了日が同じ日の期間を受け付ける', () => {
    expect(periodError({ from: '2026-12-30', to: '2026-12-30' })).toBeNull();
  });

  it.each([
    ['2026-12-31', '2026-12-30', '終了日以前'],
    ['', '2026-12-30', '開始日と終了日'],
    ['2026-12-30', '', '開始日と終了日'],
  ])('「%s」から「%s」までを誤りにする', (from, to, message) => {
    expect(periodError({ from, to })).toContain(message);
  });
});

describe('fetchAttendanceDays', () => {
  const period = { from: '2026-12-01', to: '2026-12-31' };

  it('同じ期間で 3 つの一覧を取得する', async () => {
    const fetchMock = vi.fn<typeof fetch>((url) =>
      Promise.resolve(
        Response.json(
          (url as string).includes('attendance-records')
            ? [record('2026-12-03')]
            : [],
        ),
      ),
    );
    vi.stubGlobal('fetch', fetchMock);
    const result = await fetchAttendanceDays(period);
    const query = '?period_start=2026-12-01&period_end=2026-12-31';
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      `/api/v1/me/attendance-records${query}`,
      `/api/v1/me/shifts${query}`,
      `/api/v1/me/attendance-correction-requests${query}`,
    ]);
    expect(result).toMatchObject({
      kind: 'loaded',
      value: [{ date: '2026-12-03' }],
    });
  });

  it.each(['attendance-records', 'shifts', 'attendance-correction-requests'])(
    '%s だけが失敗しても、一部だけの一覧にせず理由を返す',
    async (failing) => {
      vi.stubGlobal('fetch', (url: string) =>
        Promise.resolve(
          url.includes(`/me/${failing}?`)
            ? Response.json(
                { code: 'ORGANIZATION_UNIT_NOT_SET', message: '' },
                { status: 403 },
              )
            : Response.json([]),
        ),
      );
      expect(await fetchAttendanceDays(period)).toEqual({
        kind: 'failed',
        message: '所属が設定されていないため、勤怠記録を表示できません。',
      });
    },
  );

  it('通信に失敗した場合も理由を返す', async () => {
    vi.stubGlobal('fetch', () => Promise.reject(new Error('network')));
    expect(await fetchAttendanceDays(period)).toMatchObject({ kind: 'failed' });
  });
});

describe('fetchCorrectionHistories', () => {
  it('取得できない場合は、履歴なしにせず理由を返す', async () => {
    vi.stubGlobal('fetch', () =>
      Promise.resolve(
        Response.json({ code: 'NOT_FOUND', message: '' }, { status: 404 }),
      ),
    );
    expect(await fetchCorrectionHistories(1)).toMatchObject({ kind: 'failed' });
  });
});

describe('formatMinutes', () => {
  it.each([
    [0, '0時間0分'],
    [59, '0時間59分'],
    [485, '8時間5分'],
  ])('%i 分', (minutes, expected) => {
    expect(formatMinutes(minutes)).toBe(expected);
  });
});

describe('formatPunchTime', () => {
  it.each([
    ['対象日', '2026-12-31T22:00:05+09:00', '22:00:05'],
    ['年をまたぐ翌日', '2027-01-01T06:00:00+09:00', '翌06:00:00'],
    ['翌々日', '2027-01-02T06:00:00+09:00', '2027/01/02 06:00:00'],
    ['前日', '2026-12-30T23:00:00+09:00', '2026/12/30 23:00:00'],
  ])('%sの打刻', (_name, punchedAt, expected) => {
    expect(formatPunchTime(punchedAt, '2026-12-31')).toBe(expected);
  });
});
