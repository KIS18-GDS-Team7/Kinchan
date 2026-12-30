import { createPunch, listMyShifts } from './api/generated/kinchan';
import type {
  AttendanceStatus,
  ErrorResponse,
  PunchResult,
  PunchType,
  Shift,
} from './api/generated/model';

export const PUNCH_LABELS: Readonly<Record<PunchType, string>> = {
  CLOCK_IN: '出勤',
  CLOCK_OUT: '退勤',
  BREAK_START: '休憩開始',
  BREAK_END: '休憩終了',
};

export const ATTENDANCE_STATUS_LABELS: Readonly<
  Record<AttendanceStatus, string>
> = {
  ON_DUTY: '出勤中',
  OFF_DUTY: '退勤中',
  ON_BREAK: '休憩中',
};

/** 勤務ステータスと整合する打刻の種類 (UC-304 備考5、UC-312 備考2)。 */
export const AVAILABLE_PUNCHES: Readonly<
  Record<AttendanceStatus, PunchType[]>
> = {
  OFF_DUTY: ['CLOCK_IN'],
  ON_DUTY: ['BREAK_START', 'CLOCK_OUT'],
  ON_BREAK: ['BREAK_END'],
};

export type PunchOutcome =
  | { kind: 'recorded'; result: PunchResult }
  | { kind: 'noShift' }
  | { kind: 'failed'; message: string };

function errorMessage(type: PunchType, error: Partial<ErrorResponse>): string {
  switch (error.code) {
    case 'PUNCH_TYPE_NOT_ALLOWED':
      return `現在の勤務ステータスでは、${PUNCH_LABELS[type]}を打刻できません。`;
    case 'ORGANIZATION_UNIT_NOT_SET':
      return '所属が設定されていないため、打刻できません。';
    case 'UNAUTHENTICATED':
      return 'ログインしていないため、打刻できません。';
    default:
      return '打刻の保存に失敗しました。';
  }
}

/** 指定した日を勤務日とする、自分の公開済みのシフトを取得する。 */
export async function fetchShiftsOn(date: string): Promise<Shift[]> {
  const response = await listMyShifts({ period_start: date, period_end: date });
  if (response.status !== 200) {
    throw new Error(`シフトの取得に失敗しました (${response.status})。`);
  }
  return response.data;
}

/** 打刻を記録する。シフトの有無は判定しない。 */
export async function recordPunch(type: PunchType): Promise<PunchOutcome> {
  try {
    const response = await createPunch({ type });
    return response.status === 201
      ? { kind: 'recorded', result: response.data }
      : { kind: 'failed', message: errorMessage(type, response.data) };
  } catch {
    // 応答を受け取れなかっただけで、backend では記録済みの場合がある
    return {
      kind: 'failed',
      message:
        '通信に失敗し、打刻の結果を受け取れませんでした。打刻が記録されている場合があります。',
    };
  }
}

/**
 * 打刻を要求する。出勤で当日の公開済みのシフトが無い場合は、記録せずに
 * `noShift` を返す。確認の後に `recordPunch` で記録する (UC-304 Alt-2)。
 */
export async function requestPunch(
  type: PunchType,
  today: string,
): Promise<PunchOutcome> {
  if (type === 'CLOCK_IN') {
    try {
      if ((await fetchShiftsOn(today)).length === 0) return { kind: 'noShift' };
    } catch {
      return {
        kind: 'failed',
        message: '本日のシフトを取得できなかったため、打刻を中断しました。',
      };
    }
  }
  return recordPunch(type);
}

/** シフトの時刻を提示する文字列にする。終了が翌日なら「翌」を付ける (ADR-0014)。 */
export function formatShiftTime(
  shift: Pick<Shift, 'start_time' | 'end_time'>,
): string {
  // API の時刻の書式は TBD なので、秒が付いていても分までにする
  const start = shift.start_time.slice(0, 5);
  const end = shift.end_time.slice(0, 5);
  return `${start}–${end < start ? '翌' : ''}${end}`;
}
