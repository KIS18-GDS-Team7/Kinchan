import {
  getAttendanceCorrectionRequest,
  listMyAttendanceCorrectionRequests,
  listMyAttendanceRecords,
  withdrawAttendanceCorrectionRequest,
} from './api/generated/kinchan';
import type {
  AttendanceCorrectionRequest,
  ErrorCode,
  Punch,
} from './api/generated/model';
import type { LoadResult } from './attendance';
import { filterParams, type RequestFilter } from './request-filter';
import { withdraw, type WithdrawOutcome } from './withdraw';

/** 勤怠修正申請と、対象日の現在の打刻。 */
export interface RequestDetail {
  request: AttendanceCorrectionRequest;
  punches: Punch[];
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
    const response = await listMyAttendanceCorrectionRequests(
      filterParams(filter),
    );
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
export function withdrawRequest(id: number): Promise<WithdrawOutcome> {
  return withdraw('勤怠修正申請', () =>
    withdrawAttendanceCorrectionRequest(id),
  );
}
