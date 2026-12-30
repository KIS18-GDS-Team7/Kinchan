import {
  correctAttendanceRecord,
  listManagedAttendanceCorrectionRequests,
  listManagedAttendanceRecords,
} from './api/generated/kinchan';
import type {
  AttendanceCorrectionHistory,
  AttendanceCorrectionRequest,
  AttendanceRecord,
  ErrorResponse,
  ManagedUser,
} from './api/generated/model';
import { fetchCorrectionHistories, type LoadResult } from './attendance';
import { isValidDate } from './calendar';
import { toPunch, type PunchInput, type SubmitOutcome } from './correction';

/** 修正する従業員の対象日の勤怠記録と、入力の前に表示する内容。 */
export interface ManagedAttendance {
  /** 対象日の勤怠記録。無ければ null。 */
  record: AttendanceRecord | null;
  histories: LoadResult<AttendanceCorrectionHistory[]>;
  /** 対象日の「未処理」の勤怠修正申請。無ければ null。 */
  pendingRequest: AttendanceCorrectionRequest | null;
}

/** 勤怠修正画面を開いた画面。修正またはキャンセルの後に、この画面に戻る。 */
export type AttendanceOrigin = 'corrections' | 'work';

/** 勤怠修正画面の URL を返す。 */
export function attendancePath(
  userId: number,
  date: string,
  from: AttendanceOrigin,
): string {
  return `/mgr/attendance?user=${userId}&date=${date}&from=${from}`;
}

/** URL の指定から、勤怠修正画面を開いた画面を返す。指定が無ければ勤怠修正申請画面とする。 */
export function attendanceOrigin(from: string | null): AttendanceOrigin {
  return from === 'work' ? 'work' : 'corrections';
}

/**
 * 従業員と対象日の指定の誤りを返す。誤りが無ければ null。
 * 当日より後の日と削除済みユーザーの扱いは TBD (UC-210 備考11・備考13)。決まるまでは指定できないようにする。
 */
export function targetError(
  userId: number | null,
  date: string,
  users: ManagedUser[],
  today: string,
): string | null {
  if (userId === null) return '従業員を選択してください。';
  const user = users.find(({ id }) => id === userId);
  if (!user) return '管理先の従業員でないため、勤怠を修正できません。';
  if (user.deleted_at !== null) {
    return '削除済みユーザーの勤怠は修正できません。';
  }
  if (!isValidDate(date)) return '対象日を入力してください。';
  return date > today ? '対象日には、当日以前の日付を入力してください。' : null;
}

/** 従業員の対象日の勤怠記録を、修正履歴と「未処理」の勤怠修正申請と合わせて取得する。 */
export async function fetchManagedAttendance(
  userId: number,
  date: string,
): Promise<LoadResult<ManagedAttendance>> {
  const params = { users: [userId], period_start: date, period_end: date };
  try {
    const [records, requests] = await Promise.all([
      listManagedAttendanceRecords(params),
      listManagedAttendanceCorrectionRequests({
        ...params,
        statuses: ['PENDING'],
      }),
    ]);
    if (records.status === 200 && requests.status === 200) {
      const record = records.data[0] ?? null;
      return {
        kind: 'loaded',
        value: {
          record,
          histories: record
            ? await fetchCorrectionHistories(record.id)
            : { kind: 'loaded', value: [] },
          pendingRequest: requests.data[0] ?? null,
        },
      };
    }
  } catch {
    // 応答が 200 以外の場合と同じ扱いにする
  }
  return {
    kind: 'failed',
    message: '対象日の勤怠記録を取得できませんでした。',
  };
}

function failure({ code }: Partial<ErrorResponse>): SubmitOutcome {
  switch (code) {
    case 'INVALID_INPUT':
      return {
        kind: 'invalid',
        message: '修正後の打刻または修正理由に誤りがあります。',
      };
    case 'NOT_FOUND':
      return {
        kind: 'rejected',
        message: '管理先の従業員でないため、勤怠を修正できません。',
      };
    case 'FORBIDDEN':
      return {
        kind: 'rejected',
        message: '勤怠管理者権限が無いため、勤怠を修正できません。',
      };
    case 'UNAUTHENTICATED':
      return {
        kind: 'rejected',
        message: 'ログインしていないため、勤怠を修正できません。',
      };
    default:
      return { kind: 'failed', message: '勤怠記録の保存に失敗しました。' };
  }
}

/** 従業員の対象日の打刻の一覧を、修正後の打刻の一覧に入れ替える。 */
export async function correctAttendance(
  userId: number,
  date: string,
  inputs: PunchInput[],
  reason: string,
): Promise<SubmitOutcome> {
  try {
    const response = await correctAttendanceRecord(userId, date, {
      punches: inputs.map(toPunch),
      correction_reason: reason.trim(),
    });
    return response.status === 204
      ? { kind: 'submitted' }
      : failure(response.data);
  } catch {
    // 応答を受け取れなかっただけで、backend では保存済みの場合がある
    return {
      kind: 'failed',
      message:
        '通信に失敗し、修正の結果を受け取れませんでした。勤怠記録が修正されている場合があります。',
    };
  }
}
