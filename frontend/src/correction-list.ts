import {
  getAttendanceCorrectionRequest,
  listMyAttendanceCorrectionRequests,
  listMyAttendanceRecords,
  withdrawAttendanceCorrectionRequest,
} from './api/generated/kinchan';
import type {
  AttendanceCorrectionRequest,
  AttendanceCorrectionRequestStatus,
  ErrorCode,
  Punch,
} from './api/generated/model';
import type { LoadResult } from './attendance';

/** 一覧の条件。指定しない項目は空にする。期間は対象日で絞る。 */
export interface RequestFilter {
  from: string;
  to: string;
  status: AttendanceCorrectionRequestStatus | '';
}

/** 勤怠修正申請と、対象日の現在の打刻。 */
export interface RequestDetail {
  request: AttendanceCorrectionRequest;
  punches: Punch[];
}

export type WithdrawOutcome =
  | { kind: 'withdrawn' }
  /** この勤怠修正申請は取り下げできない (UC-314 Alt-1)。 */
  | { kind: 'rejected'; message: string }
  /** 保存に失敗した。確認に戻る (UC-314 Ex-2)。 */
  | { kind: 'failed'; message: string };

/** 条件の誤りの説明を返す。誤りが無ければ null (UC-310 Alt-3)。 */
export function filterError({ from, to }: RequestFilter): string | null {
  return from && to && from > to
    ? '開始日には、終了日以前の日付を指定してください。'
    : null;
}

function listErrorMessage(code: ErrorCode | undefined): string {
  switch (code) {
    case 'INVALID_INPUT':
      return '条件の指定に誤りがあります。';
    case 'ORGANIZATION_UNIT_NOT_SET':
      return '所属が設定されていないため、勤怠修正申請を表示できません。';
    case 'UNAUTHENTICATED':
      return 'ログインしていないため、勤怠修正申請を表示できません。';
    default:
      return '勤怠修正申請を取得できませんでした。';
  }
}

/** 条件に合う自分の勤怠修正申請を、送信日時の新しい順に取得する。 */
export async function fetchRequests(
  filter: RequestFilter,
): Promise<LoadResult<AttendanceCorrectionRequest[]>> {
  try {
    const response = await listMyAttendanceCorrectionRequests({
      period_start: filter.from || undefined,
      period_end: filter.to || undefined,
      statuses: filter.status ? [filter.status] : undefined,
    });
    if (response.status !== 200) {
      return { kind: 'failed', message: listErrorMessage(response.data.code) };
    }
    return {
      kind: 'loaded',
      value: [...response.data].sort(
        (a, b) => Date.parse(b.submitted_at) - Date.parse(a.submitted_at),
      ),
    };
  } catch {
    return { kind: 'failed', message: listErrorMessage(undefined) };
  }
}

/** 勤怠修正申請の現在の内容と、対象日の現在の打刻を取得する。 */
export async function fetchRequestDetail(
  id: number,
  date: string,
): Promise<LoadResult<RequestDetail>> {
  try {
    const [request, records] = await Promise.all([
      getAttendanceCorrectionRequest(id),
      listMyAttendanceRecords({ period_start: date, period_end: date }),
    ]);
    if (request.status === 200 && records.status === 200) {
      return {
        kind: 'loaded',
        value: {
          request: request.data,
          punches: records.data[0]?.punches ?? [],
        },
      };
    }
  } catch {
    // 応答が 200 以外の場合と同じ扱いにする
  }
  return { kind: 'failed', message: '勤怠修正申請を取得できませんでした。' };
}

/** 勤怠修正申請を取り下げる。 */
export async function withdrawRequest(id: number): Promise<WithdrawOutcome> {
  try {
    const response = await withdrawAttendanceCorrectionRequest(id);
    if (response.status === 204) return { kind: 'withdrawn' };
    switch (response.data.code) {
      case 'NOT_PENDING':
        return {
          kind: 'rejected',
          message:
            '処理状態が「未処理」でないため、勤怠修正申請を取り下げできません。',
        };
      case 'NOT_FOUND':
        return {
          kind: 'rejected',
          message: '取り下げる勤怠修正申請が見つかりません。',
        };
      case 'ORGANIZATION_UNIT_NOT_SET':
        return {
          kind: 'rejected',
          message:
            '所属が設定されていないため、勤怠修正申請を取り下げできません。',
        };
      case 'UNAUTHENTICATED':
        return {
          kind: 'rejected',
          message: 'ログインしていないため、勤怠修正申請を取り下げできません。',
        };
      default:
        return { kind: 'failed', message: '取り下げの保存に失敗しました。' };
    }
  } catch {
    // 応答を受け取れなかっただけで、backend では取り下げ済みの場合がある
    return {
      kind: 'failed',
      message:
        '通信に失敗し、取り下げの結果を受け取れませんでした。取り下げが完了している場合があります。',
    };
  }
}
