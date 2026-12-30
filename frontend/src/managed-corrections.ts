import {
  approveAttendanceCorrectionRequest,
  getAttendanceCorrectionRequest,
  getAttendanceCorrectionRequestShiftComparison,
  getShift,
  listManagedAttendanceCorrectionRequests,
  listManagedAttendanceRecords,
  rejectAttendanceCorrectionRequest,
} from './api/generated/kinchan';
import type {
  AttendanceCorrectionRequest,
  ErrorCode,
  Punch,
  Shift,
  ShiftComparison,
} from './api/generated/model';
import type { LoadResult } from './attendance';
import { decide, type DecisionOutcome } from './decision';
import { managedFilterParams, type ManagedFilter } from './managed';

const LABEL = '勤怠修正申請';

/** 管理先の従業員の勤怠修正申請と、承認・却下の判断に使う内容。 */
export interface ManagedCorrection {
  request: AttendanceCorrectionRequest;
  /** 対象日の現在の打刻。 */
  punches: Punch[];
  comparison: ShiftComparison;
  /** 差を求めたシフト。取得できなかったものは含めない。 */
  shifts: Shift[];
}

function errorMessage(code: ErrorCode | undefined): string {
  switch (code) {
    case 'INVALID_INPUT':
      return '条件の指定に誤りがあります。';
    case 'FORBIDDEN':
      return '勤怠管理者権限が無いため、勤怠修正申請を表示できません。';
    case 'UNAUTHENTICATED':
      return 'ログインしていないため、勤怠修正申請を表示できません。';
    default:
      return '勤怠修正申請を取得できませんでした。';
  }
}

/** 条件に合う管理先の従業員の勤怠修正申請を、送信日時の新しい順に取得する。 */
export async function fetchManagedCorrections(
  filter: ManagedFilter,
): Promise<LoadResult<AttendanceCorrectionRequest[]>> {
  try {
    const response = await listManagedAttendanceCorrectionRequests(
      managedFilterParams(filter),
    );
    return response.status === 200
      ? {
          kind: 'loaded',
          value: [...response.data].sort(
            (a, b) => Date.parse(b.submitted_at) - Date.parse(a.submitted_at),
          ),
        }
      : { kind: 'failed', message: errorMessage(response.data.code) };
  } catch {
    return { kind: 'failed', message: errorMessage(undefined) };
  }
}

async function fetchShifts(ids: number[]): Promise<Shift[]> {
  const responses = await Promise.all(ids.map((id) => getShift(id)));
  return responses.flatMap((response) =>
    response.status === 200 ? [response.data] : [],
  );
}

/** 勤怠修正申請の現在の内容を、現在の打刻とシフトとの差と合わせて取得する。 */
export async function fetchManagedCorrection(
  id: number,
): Promise<LoadResult<ManagedCorrection>> {
  try {
    const [request, comparison] = await Promise.all([
      getAttendanceCorrectionRequest(id),
      getAttendanceCorrectionRequestShiftComparison(id),
    ]);
    if (request.status !== 200) {
      return { kind: 'failed', message: errorMessage(request.data.code) };
    }
    if (comparison.status !== 200) {
      return { kind: 'failed', message: errorMessage(comparison.data.code) };
    }
    const { user, target_date: date } = request.data;
    const [records, shifts] = await Promise.all([
      listManagedAttendanceRecords({
        users: [user.id],
        include_deleted: true,
        period_start: date,
        period_end: date,
      }),
      fetchShifts([
        ...new Set(comparison.data.differences.map(({ shift }) => shift)),
      ]),
    ]);
    if (records.status !== 200) {
      return { kind: 'failed', message: errorMessage(records.data.code) };
    }
    return {
      kind: 'loaded',
      value: {
        request: request.data,
        punches: records.data[0]?.punches ?? [],
        comparison: comparison.data,
        shifts,
      },
    };
  } catch {
    return { kind: 'failed', message: errorMessage(undefined) };
  }
}

/** シフトの時刻から見た打刻の差 (分) を文にする。正なら打刻のほうが遅い。 */
export function formatDifference(minutes: number): string {
  if (minutes === 0) return '差なし';
  return minutes > 0 ? `${minutes}分遅い` : `${-minutes}分早い`;
}

/** 勤怠修正申請を承認する。 */
export function approveCorrection(id: number): Promise<DecisionOutcome> {
  return decide(LABEL, '承認', () => approveAttendanceCorrectionRequest(id));
}

/** 勤怠修正申請を却下する。 */
export function rejectCorrection(
  id: number,
  reason: string,
): Promise<DecisionOutcome> {
  return decide(LABEL, '却下', () =>
    rejectAttendanceCorrectionRequest(id, { rejection_reason: reason.trim() }),
  );
}
