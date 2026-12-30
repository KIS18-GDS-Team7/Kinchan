import { afterEach, describe, expect, it, vi } from 'vitest';
import type {
  AttendanceRecord,
  AttendanceSummary,
  AttendanceSummaryDay,
  ManagedUser,
  Shift,
} from '../src/api/generated/model';
import {
  buildUserWorks,
  fetchWorks,
  initialWorkFilter,
  judgementLabels,
  workFilterError,
  worksCsv,
} from '../src/work';

const FILTER = initialWorkFilter(new Date('2026-12-10T00:00:00+09:00'));
const DAY: AttendanceSummaryDay = {
  target_date: '2026-12-02',
  late_count: 0,
  early_leave_count: 0,
  absence_count: 0,
  has_missing_punch: false,
};
const SUMMARY: AttendanceSummary = {
  user: { id: 1, name: '従業員' },
  work_minutes: 485,
  overtime_minutes: 5,
  late_count: 1,
  early_leave_count: 2,
  absence_count: 3,
  current_month_overtime_minutes: 2160,
  overtime_warning: 'CAUTION',
  days: [DAY],
};
const USER: ManagedUser = {
  id: 1,
  name: '従業員',
  attendance_status: 'OFF_DUTY',
  deleted_at: null,
  organization_unit: { id: 1, name: '単位' },
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('initialWorkFilter', () => {
  it('日本時間の当月を期間にする', () => {
    expect(initialWorkFilter(new Date('2026-11-30T15:00:00Z'))).toEqual({
      from: '2026-12-01',
      to: '2026-12-31',
      unit: null,
      user: null,
      includeDeleted: false,
    });
  });
});

describe('workFilterError', () => {
  it('期間が無いか、開始日が終了日より後なら誤り', () => {
    expect(workFilterError(FILTER)).toBeNull();
    expect(workFilterError({ ...FILTER, from: '' })).toContain('指定');
    expect(workFilterError({ ...FILTER, to: '2026-11-30' })).toContain(
      '終了日以前',
    );
  });
});

describe('judgementLabels', () => {
  it('当たる判定だけを返し、2 件以上なら件数を付ける', () => {
    expect(judgementLabels(null)).toEqual([]);
    expect(judgementLabels(DAY)).toEqual([]);
    expect(
      judgementLabels({
        ...DAY,
        late_count: 1,
        absence_count: 2,
        has_missing_punch: true,
      }),
    ).toEqual(['遅刻', '欠勤 2 件', '打刻漏れ']);
  });
});

describe('buildUserWorks', () => {
  it('従業員ごとに、記録かシフトがある日を日付の順にまとめる', () => {
    const record = {
      user: { id: 1 },
      target_date: '2026-12-03',
    } as AttendanceRecord;
    const shift = (id: number, user: number, start_time: string) =>
      ({
        id,
        user: { id: user },
        work_date: '2026-12-02',
        start_time,
      }) as Shift;
    const works = buildUserWorks(
      [SUMMARY, { ...SUMMARY, user: { id: 2, name: '別の従業員' } }],
      [record],
      [shift(1, 1, '18:00'), shift(2, 1, '09:00')],
      [USER, { ...USER, id: 2 }],
    );
    expect(works[0]?.days).toMatchObject([
      {
        date: '2026-12-02',
        record: null,
        shifts: [{ id: 2 }, { id: 1 }],
        judgement: DAY,
      },
      { date: '2026-12-03', record, shifts: [], judgement: null },
    ]);
    expect(works[1]?.days).toEqual([]);
  });
});

describe('fetchWorks', () => {
  function stub(status: number) {
    const urls: string[] = [];
    vi.stubGlobal('fetch', (url: string) => {
      urls.push(decodeURIComponent(url));
      return Promise.resolve(
        Response.json(
          status === 200 ? [] : { code: 'INVALID_INPUT', message: '' },
          { status },
        ),
      );
    });
    return urls;
  }

  it('条件を API に渡し、シフトは公開済みだけを取得する', async () => {
    const urls = stub(200);
    expect(
      await fetchWorks({ ...FILTER, unit: 2, user: 5, includeDeleted: true }),
    ).toEqual({ kind: 'loaded', value: [] });
    expect(urls).toHaveLength(4);
    expect(urls.every((url) => url.includes('organization_unit=2'))).toBe(true);
    expect(urls.every((url) => url.includes('include_deleted=true'))).toBe(
      true,
    );
    expect(urls.filter((url) => url.includes('users=5'))).toHaveLength(3);
    expect(urls.find((url) => url.includes('/managed/shifts'))).toContain(
      'status=PUBLISHED',
    );
  });

  it('誤りの応答なら、条件の誤りを返す', async () => {
    stub(400);
    expect(await fetchWorks(FILTER)).toEqual({
      kind: 'failed',
      message: '条件の指定に誤りがあります。',
    });
  });
});

describe('worksCsv', () => {
  it('集計を 1 行ずつ出力し、数式になる文字と引用符を無効にする', () => {
    const work = { user: USER, summary: SUMMARY, days: [] };
    const lines = worksCsv([
      work,
      { ...work, user: { ...USER, name: '=1+"2"' } },
    ]).split('\r\n');
    expect(lines).toHaveLength(3);
    expect(lines[0]?.startsWith('\uFEFF"従業員","所属単位"')).toBe(true);
    expect(lines[1]).toBe(
      '"従業員","単位","8時間5分","0時間5分","1","2","3","36時間0分","注意"',
    );
    expect(lines[2]?.startsWith('"\'=1+""2"""')).toBe(true);
  });
});
