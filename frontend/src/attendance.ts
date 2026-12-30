import {
  listAttendanceCorrectionHistories,
  listMyAttendanceCorrectionRequests,
  listMyAttendanceRecords,
  listMyShifts,
} from './api/generated/kinchan';
import type {
  AttendanceCorrectionHistory,
  AttendanceCorrectionRequest,
  AttendanceCorrectionRequestStatus,
  AttendanceRecord,
  ErrorCode,
  Shift,
} from './api/generated/model';
import {
  dateInJapan,
  datesInPeriod,
  formatDateTime,
  type Period,
} from './calendar';

export const REQUEST_STATUS_LABELS: Readonly<
  Record<AttendanceCorrectionRequestStatus, string>
> = {
  PENDING: '未処理',
  APPROVED: '承認済',
  REJECTED: '却下',
  WITHDRAWN: '取り下げ',
};

/** 1 日分の勤怠記録・公開済みのシフト・勤怠修正申請。 */
export interface AttendanceDay {
  date: string;
  /** 打刻が 1 つも無い日は null。 */
  record: AttendanceRecord | null;
  shifts: Shift[];
  requests: AttendanceCorrectionRequest[];
}

export type LoadResult<T> =
  { kind: 'loaded'; value: T } | { kind: 'failed'; message: string };

/** 勤怠修正申請の対象日にできるか。当日より後の日は対象日にできない。 */
export function canRequestCorrection(date: string, today: string): boolean {
  return date <= today;
}

/** 期間の誤りの説明を返す。誤りが無ければ null (UC-313 Alt-3)。 */
export function periodError(period: Period): string | null {
  if (!period.from || !period.to) {
    return '開始日と終了日を指定してください。';
  }
  return period.from > period.to
    ? '開始日には、終了日以前の日付を指定してください。'
    : null;
}

/**
 * 勤怠記録か公開済みのシフトがある日を、日付の順に返す。
 * どちらも無い日は、勤怠修正申請があっても含めない (UC-313 Alt-4)。
 */
export function buildAttendanceDays(
  records: AttendanceRecord[],
  shifts: Shift[],
  requests: AttendanceCorrectionRequest[],
): AttendanceDay[] {
  const dates = new Set([
    ...records.map((record) => record.target_date),
    ...shifts.map((shift) => shift.work_date),
  ]);
  return [...dates].sort().map((date) => ({
    date,
    record: records.find((record) => record.target_date === date) ?? null,
    shifts: shifts
      .filter((shift) => shift.work_date === date)
      .sort((a, b) => a.start_time.localeCompare(b.start_time)),
    requests: requests
      .filter((request) => request.target_date === date)
      .sort((a, b) => Date.parse(a.submitted_at) - Date.parse(b.submitted_at)),
  }));
}

function errorMessage(code: ErrorCode | undefined): string {
  switch (code) {
    case 'INVALID_INPUT':
      return '期間の指定に誤りがあります。';
    case 'ORGANIZATION_UNIT_NOT_SET':
      return '所属が設定されていないため、勤怠記録を表示できません。';
    case 'UNAUTHENTICATED':
      return 'ログインしていないため、勤怠記録を表示できません。';
    default:
      return '勤怠記録を取得できませんでした。';
  }
}

/** 期間の自分の勤怠記録を、公開済みのシフトと勤怠修正申請と合わせて取得する。 */
export async function fetchAttendanceDays(
  period: Period,
): Promise<LoadResult<AttendanceDay[]>> {
  const params = { period_start: period.from, period_end: period.to };
  try {
    const [records, shifts, requests] = await Promise.all([
      listMyAttendanceRecords(params),
      listMyShifts(params),
      listMyAttendanceCorrectionRequests(params),
    ]);
    if (records.status !== 200) {
      return { kind: 'failed', message: errorMessage(records.data.code) };
    }
    if (shifts.status !== 200) {
      return { kind: 'failed', message: errorMessage(shifts.data.code) };
    }
    if (requests.status !== 200) {
      return { kind: 'failed', message: errorMessage(requests.data.code) };
    }
    return {
      kind: 'loaded',
      value: buildAttendanceDays(records.data, shifts.data, requests.data),
    };
  } catch {
    return { kind: 'failed', message: errorMessage(undefined) };
  }
}

/** 勤怠記録の修正履歴を取得する。 */
export async function fetchCorrectionHistories(
  recordId: number,
): Promise<LoadResult<AttendanceCorrectionHistory[]>> {
  try {
    const response = await listAttendanceCorrectionHistories(recordId);
    if (response.status === 200) {
      return { kind: 'loaded', value: response.data };
    }
  } catch {
    // 応答が 200 以外の場合と同じ扱いにする
  }
  return { kind: 'failed', message: '修正履歴を取得できませんでした。' };
}

/** 分を「8時間5分」の形にする。 */
export function formatMinutes(minutes: number): string {
  return `${Math.floor(minutes / 60)}時間${minutes % 60}分`;
}

/** 打刻日時を秒まで返す。対象日の打刻は時刻だけ、翌日の打刻は「翌」を付ける。 */
export function formatPunchTime(punchedAt: string, targetDate: string): string {
  const at = new Date(punchedAt);
  const date = dateInJapan(at);
  const time = formatDateTime(at).slice(11);
  if (date === targetDate) return time;
  const isNextDay =
    date > targetDate &&
    datesInPeriod({ from: targetDate, to: date }).length === 2;
  return isNextDay ? `翌${time}` : formatDateTime(at);
}
