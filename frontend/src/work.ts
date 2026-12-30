import {
  listManagedAttendanceRecords,
  listManagedAttendanceSummaries,
  listManagedShifts,
  listManagedUsers,
} from './api/generated/kinchan';
import type {
  AttendanceRecord,
  AttendanceSummary,
  AttendanceSummaryDay,
  ManagedUser,
  OvertimeWarning,
  Shift,
} from './api/generated/model';
import { formatMinutes, periodError, type LoadResult } from './attendance';
import { dateInJapan, monthPeriod } from './calendar';
import type { UserFilter } from './managed';

/** 勤務実態の条件。期間は必ず指定する。 */
export interface WorkFilter extends UserFilter {
  from: string;
  to: string;
}

/** 従業員の 1 日分の勤務と、その判定。 */
export interface WorkDay {
  date: string;
  /** 打刻が 1 つも無い日は null。 */
  record: AttendanceRecord | null;
  /** 公開済みのシフト。 */
  shifts: Shift[];
  judgement: AttendanceSummaryDay | null;
}

/** 従業員 1 人の勤務実態。 */
export interface UserWork {
  user: ManagedUser;
  summary: AttendanceSummary;
  days: WorkDay[];
}

export const OVERTIME_WARNING_LABELS: Readonly<
  Record<OvertimeWarning, string>
> = {
  CAUTION: '注意',
  EXCEEDED: '超過',
};

/** 最初の条件を返す。期間は当月で、すべての管理先の全従業員を対象とする。 */
export function initialWorkFilter(now: Date): WorkFilter {
  return {
    ...monthPeriod(dateInJapan(now).slice(0, 7)),
    unit: null,
    user: null,
    includeDeleted: false,
  };
}

/** 条件の誤りを返す。誤りが無ければ null (UC-211 Alt-2)。 */
export function workFilterError(filter: WorkFilter): string | null {
  return periodError(filter);
}

/** 1 日の判定を表示する文言にする。当たるものが無ければ空。 */
export function judgementLabels(day: AttendanceSummaryDay | null): string[] {
  if (!day) return [];
  const counted = (label: string, count: number) =>
    count === 0 ? [] : [count === 1 ? label : `${label} ${count} 件`];
  return [
    ...counted('遅刻', day.late_count),
    ...counted('早退', day.early_leave_count),
    ...counted('欠勤', day.absence_count),
    ...(day.has_missing_punch ? ['打刻漏れ'] : []),
  ];
}

/** 従業員ごとに、勤怠記録か公開済みのシフトがある日を日付の順にまとめる。 */
export function buildUserWorks(
  summaries: AttendanceSummary[],
  records: AttendanceRecord[],
  shifts: Shift[],
  users: ManagedUser[],
): UserWork[] {
  return summaries.flatMap((summary) => {
    const { id } = summary.user;
    const user = users.find((candidate) => candidate.id === id);
    if (!user) return [];
    const ownRecords = records.filter((record) => record.user.id === id);
    const ownShifts = shifts.filter((shift) => shift.user.id === id);
    const dates = new Set([
      ...ownRecords.map((record) => record.target_date),
      ...ownShifts.map((shift) => shift.work_date),
    ]);
    return [
      {
        user,
        summary,
        days: [...dates].sort().map((date) => ({
          date,
          record:
            ownRecords.find((record) => record.target_date === date) ?? null,
          shifts: ownShifts
            .filter((shift) => shift.work_date === date)
            .sort((a, b) => a.start_time.localeCompare(b.start_time)),
          judgement:
            summary.days.find((day) => day.target_date === date) ?? null,
        })),
      },
    ];
  });
}

/** 条件に合う従業員の勤務実態を取得する。 */
export async function fetchWorks(
  filter: WorkFilter,
): Promise<LoadResult<UserWork[]>> {
  const target = {
    organization_unit: filter.unit ?? undefined,
    include_deleted: filter.includeDeleted || undefined,
  };
  const params = {
    ...target,
    users: filter.user === null ? undefined : [filter.user],
    period_start: filter.from,
    period_end: filter.to,
  };
  try {
    const [summaries, records, shifts, users] = await Promise.all([
      listManagedAttendanceSummaries(params),
      listManagedAttendanceRecords(params),
      listManagedShifts({ ...params, status: 'PUBLISHED' }),
      // 勤務ステータスは変わるので、条件の選択肢とは別に取得し直す
      listManagedUsers(target),
    ]);
    if (
      summaries.status === 200 &&
      records.status === 200 &&
      shifts.status === 200 &&
      users.status === 200
    ) {
      return {
        kind: 'loaded',
        value: buildUserWorks(
          summaries.data,
          records.data,
          shifts.data,
          users.data,
        ),
      };
    }
    if (summaries.status === 400) {
      return { kind: 'failed', message: '条件の指定に誤りがあります。' };
    }
  } catch {
    // 応答が 200 以外の場合と同じ扱いにする
  }
  return { kind: 'failed', message: '勤務実態を取得できませんでした。' };
}

function csvCell(value: string | number): string {
  const text = String(value);
  // 表計算ソフトが数式として実行しないよう、数式の始まりになる文字の前に ' を付ける
  const safe = /^\s*[=+@-]/.test(text) ? `'${text}` : text;
  return `"${safe.replaceAll('"', '""')}"`;
}

/** 従業員ごとの集計を CSV にする (UC-211 備考8)。 */
export function worksCsv(works: UserWork[]): string {
  const rows = [
    [
      '従業員',
      '所属単位',
      '勤務時間',
      '残業時間',
      '遅刻回数',
      '早退回数',
      '欠勤回数',
      '当月の残業時間',
      '36協定',
    ],
    ...works.map(({ user, summary }) => [
      user.name,
      user.organization_unit.name,
      formatMinutes(summary.work_minutes),
      formatMinutes(summary.overtime_minutes),
      summary.late_count,
      summary.early_leave_count,
      summary.absence_count,
      formatMinutes(summary.current_month_overtime_minutes),
      summary.overtime_warning
        ? OVERTIME_WARNING_LABELS[summary.overtime_warning]
        : '',
    ]),
  ];
  // 先頭の BOM が無いと、Excel が文字コードを誤って読む
  return `\uFEFF${rows.map((row) => row.map(csvCell).join(',')).join('\r\n')}`;
}
