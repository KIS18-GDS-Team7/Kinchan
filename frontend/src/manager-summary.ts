import {
  listManagedAttendanceCorrectionRequests,
  listManagedAttendanceSummaries,
  listManagedShiftPreferences,
  listManagedShiftRescheduleRequests,
  listManagedShifts,
  listManagedUsers,
} from './api/generated/kinchan';
import type {
  AttendanceSummary,
  ManagedUser,
  Shift,
} from './api/generated/model';
import type { LoadResult } from './attendance';
import { dateInJapan, monthPeriod } from './calendar';

/** 種類ごとの未処理の申請の件数。 */
export interface PendingCounts {
  preferences: number;
  corrections: number;
  shiftChanges: number;
}

/** 従業員の本日の勤務状況。 */
export interface TodayWork {
  user: ManagedUser;
  /** 本日の公開済みのシフト。 */
  shifts: Shift[];
}

/** 管理先の従業員の、未処理の申請の件数を取得する。 */
export async function fetchPendingCounts(): Promise<LoadResult<PendingCounts>> {
  try {
    const [preferences, corrections, shiftChanges] = await Promise.all([
      listManagedShiftPreferences({ statuses: ['PENDING'] }),
      listManagedAttendanceCorrectionRequests({ statuses: ['PENDING'] }),
      listManagedShiftRescheduleRequests({ statuses: ['PENDING'] }),
    ]);
    if (
      preferences.status === 200 &&
      corrections.status === 200 &&
      shiftChanges.status === 200
    ) {
      return {
        kind: 'loaded',
        value: {
          preferences: preferences.data.length,
          corrections: corrections.data.length,
          shiftChanges: shiftChanges.data.length,
        },
      };
    }
  } catch {
    // 応答が 200 以外の場合と同じ扱いにする
  }
  return {
    kind: 'failed',
    message: '未処理の申請の件数を取得できませんでした。',
  };
}

/** 当月の残業時間が36協定の警告に当たる従業員の集計を取得する。 */
export async function fetchOvertimeWarnings(): Promise<
  LoadResult<AttendanceSummary[]>
> {
  const { from, to } = monthPeriod(dateInJapan(new Date()).slice(0, 7));
  try {
    const response = await listManagedAttendanceSummaries({
      period_start: from,
      period_end: to,
    });
    if (response.status === 200) {
      return {
        kind: 'loaded',
        value: response.data.filter(
          (summary) => summary.overtime_warning !== null,
        ),
      };
    }
  } catch {
    // 応答が 200 以外の場合と同じ扱いにする
  }
  return {
    kind: 'failed',
    message: '36協定の警告を取得できませんでした。',
  };
}

/** 管理先の従業員の、本日の公開済みのシフトと勤務ステータスを取得する。 */
export async function fetchTodayWorks(): Promise<LoadResult<TodayWork[]>> {
  const today = dateInJapan(new Date());
  try {
    const [users, shifts] = await Promise.all([
      listManagedUsers(),
      listManagedShifts({
        period_start: today,
        period_end: today,
        status: 'PUBLISHED',
      }),
    ]);
    if (users.status === 200 && shifts.status === 200) {
      return {
        kind: 'loaded',
        value: users.data.map((user) => ({
          user,
          shifts: shifts.data
            .filter((shift) => shift.user.id === user.id)
            .sort((a, b) => a.start_time.localeCompare(b.start_time)),
        })),
      };
    }
  } catch {
    // 応答が 200 以外の場合と同じ扱いにする
  }
  return {
    kind: 'failed',
    message: '本日の勤務状況を取得できませんでした。',
  };
}
