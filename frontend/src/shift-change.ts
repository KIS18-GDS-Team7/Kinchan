import {
  createShiftRescheduleRequest,
  getShift,
  getShiftRescheduleRequest,
  listMyShiftRescheduleRequests,
  listMyShifts,
  withdrawShiftRescheduleRequest,
} from './api/generated/kinchan';
import type {
  ErrorCode,
  ErrorResponse,
  Shift,
  ShiftRescheduleRequest,
} from './api/generated/model';
import type { LoadResult } from './attendance';
import { addDays, formatDateWithWeekday, type Period } from './calendar';
import { formatShiftTime } from './punch';
import { filterParams, type RequestFilter } from './request-filter';
import { fetchPeriods, targetPeriod } from './shifts';
import { withdraw, type WithdrawOutcome } from './withdraw';

/** シフトの勤務日と時刻。終了時刻が開始時刻より前なら、翌日の時刻である (ADR-0014)。 */
export type ShiftTimes = Pick<Shift, 'work_date' | 'start_time' | 'end_time'>;

/** シフト日時変更申請と、変更前のシフト。 */
export interface ShiftChange {
  request: ShiftRescheduleRequest;
  /** 取得できなければ null。 */
  before: ShiftTimes | null;
}

/** 申請の対象のシフトと、変更後の勤務日にできる対象期間。 */
export interface ShiftChangeTarget {
  shift: Shift;
  periods: Period[];
}

export type SubmitShiftChangeOutcome =
  | { kind: 'submitted' }
  /** 入力に誤りがある。入力に戻る (UC-309 Alt-3〜Alt-6)。 */
  | { kind: 'invalid'; message: string }
  /** このシフトの申請は送信できない (UC-309 Alt-1・Alt-2)。 */
  | { kind: 'rejected'; message: string }
  /** 保存に失敗した。入力を保持して確認に戻る (UC-309 Ex-2)。 */
  | { kind: 'failed'; message: string };

const NOT_OWN_MESSAGE =
  '自分の公開済みシフトでないため、シフト日時変更を申請できません。';
const NOT_AFTER_TODAY_MESSAGE =
  '勤務日が翌日以降のシフトだけ、シフト日時変更を申請できます。';
const PENDING_MESSAGE =
  'このシフトには未処理のシフト日時変更申請があるため、送信できません。';
const UNCHANGED_MESSAGE =
  '変更前と同じ日時です。変更後の日時を入力してください。';
const PAST_MESSAGE = '勤務日には、当日以降の日付を入力してください。';
const OUTSIDE_PERIOD_MESSAGE =
  '勤務日が、登録された対象期間に含まれていません。';

/** シフトの勤務日と時刻を 1 行の文字列にする。 */
export function formatShift(shift: ShiftTimes): string {
  return `${formatDateWithWeekday(shift.work_date)} ${formatShiftTime(shift)}`;
}

/** 変更後のシフトの勤務日と時刻を返す。 */
export function afterShift({ request }: ShiftChange): ShiftTimes {
  return {
    work_date: request.new_work_date,
    start_time: request.new_start_time,
    end_time: request.new_end_time,
  };
}

/** 変更前のシフトを 1 行の文字列にする。 */
export function beforeText({ before }: ShiftChange): string {
  return before ? formatShift(before) : '取得できませんでした。';
}

/** 開始と終了を、文字列のまま比べられる `YYYY-MM-DDTHH:MM` で返す。 */
function shiftRange(shift: ShiftTimes): [string, string] {
  const start = shift.start_time.slice(0, 5);
  const end = shift.end_time.slice(0, 5);
  const endDate = end < start ? addDays(shift.work_date, 1) : shift.work_date;
  return [`${shift.work_date}T${start}`, `${endDate}T${end}`];
}

/** 時間が重なるか。一方の終了ともう一方の開始が同じ場合は、重複ではない。 */
export function isOverlapping(a: ShiftTimes, b: ShiftTimes): boolean {
  const [startA, endA] = shiftRange(a);
  const [startB, endB] = shiftRange(b);
  return startA < endB && startB < endA;
}

/** シフト日時変更を申請できない理由を返す。申請できるなら null。 */
export function targetShiftError(
  shift: Shift,
  userId: number,
  today: string,
): string | null {
  if (
    shift.user.id !== userId ||
    shift.status !== 'PUBLISHED' ||
    shift.deleted_at !== null
  ) {
    return NOT_OWN_MESSAGE;
  }
  return shift.work_date > today ? null : NOT_AFTER_TODAY_MESSAGE;
}

/** 入力の誤りを返す。誤りが無ければ null (UC-309 Alt-3〜Alt-6)。 */
export function shiftChangeError(
  after: ShiftTimes,
  reason: string,
  { shift, periods }: ShiftChangeTarget,
  today: string,
): string | null {
  if (!after.work_date || !after.start_time || !after.end_time) {
    return '勤務日、開始時刻、終了時刻を入力してください。';
  }
  if (after.start_time === after.end_time) {
    return '終了時刻には、開始時刻と異なる時刻を入力してください。';
  }
  if (shiftRange(after).join() === shiftRange(shift).join()) {
    return UNCHANGED_MESSAGE;
  }
  if (after.work_date < today) return PAST_MESSAGE;
  if (
    !periods.some(
      ({ from, to }) => from <= after.work_date && after.work_date <= to,
    )
  ) {
    return OUTSIDE_PERIOD_MESSAGE;
  }
  return reason.trim() ? null : '申請理由を入力してください。';
}

/** 承認で記録された、変更前のシフトの勤務日と時刻を返す。承認済でなければ null。 */
export function recordedBefore({
  shift_change_history: history,
}: ShiftRescheduleRequest): ShiftTimes | null {
  return (
    history && {
      work_date: history.previous_work_date,
      start_time: history.previous_start_time,
      end_time: history.previous_end_time,
    }
  );
}

/** 変更前のシフトを取得する。承認済の申請では、承認で記録された変更前の値を使う。 */
async function fetchBefore(
  request: ShiftRescheduleRequest,
): Promise<ShiftTimes | null> {
  const recorded = recordedBefore(request);
  if (recorded) return recorded;
  try {
    const response = await getShift(request.shift);
    return response.status === 200 ? response.data : null;
  } catch {
    return null;
  }
}

function errorMessage(code: ErrorCode | undefined): string {
  switch (code) {
    case 'INVALID_INPUT':
      return '条件の指定に誤りがあります。';
    case 'ORGANIZATION_UNIT_NOT_SET':
      return '所属が設定されていないため、シフト日時変更申請を表示できません。';
    case 'UNAUTHENTICATED':
      return 'ログインしていないため、シフト日時変更申請を表示できません。';
    default:
      return 'シフト日時変更申請を取得できませんでした。';
  }
}

/** 条件に合う自分のシフト日時変更申請を、送信日時の新しい順に取得する。 */
export async function fetchShiftChanges(
  filter: RequestFilter,
): Promise<LoadResult<ShiftChange[]>> {
  try {
    const response = await listMyShiftRescheduleRequests(filterParams(filter));
    if (response.status !== 200) {
      return { kind: 'failed', message: errorMessage(response.data.code) };
    }
    const requests = [...response.data].sort(
      (a, b) => Date.parse(b.submitted_at) - Date.parse(a.submitted_at),
    );
    return {
      kind: 'loaded',
      value: await Promise.all(
        requests.map(async (request) => ({
          request,
          before: await fetchBefore(request),
        })),
      ),
    };
  } catch {
    return { kind: 'failed', message: errorMessage(undefined) };
  }
}

/** シフト日時変更申請の現在の内容を取得する。 */
export async function fetchShiftChange(
  id: number,
): Promise<LoadResult<ShiftChange>> {
  try {
    const response = await getShiftRescheduleRequest(id);
    return response.status === 200
      ? {
          kind: 'loaded',
          value: {
            request: response.data,
            before: await fetchBefore(response.data),
          },
        }
      : { kind: 'failed', message: errorMessage(response.data.code) };
  } catch {
    return { kind: 'failed', message: errorMessage(undefined) };
  }
}

/** 申請の対象のシフトを取得する。申請できない場合は、その理由を返す。 */
export async function fetchShiftChangeTarget(
  shiftId: number,
  userId: number,
  today: string,
): Promise<LoadResult<ShiftChangeTarget>> {
  try {
    const [shift, pending, periods] = await Promise.all([
      getShift(shiftId),
      listMyShiftRescheduleRequests({ statuses: ['PENDING'] }),
      fetchPeriods(),
    ]);
    if (shift.status === 404) {
      return { kind: 'failed', message: NOT_OWN_MESSAGE };
    }
    if (
      shift.status === 200 &&
      pending.status === 200 &&
      periods.kind === 'loaded'
    ) {
      const error =
        targetShiftError(shift.data, userId, today) ??
        (pending.data.some((request) => request.shift === shiftId)
          ? PENDING_MESSAGE
          : null);
      return error
        ? { kind: 'failed', message: error }
        : {
            kind: 'loaded',
            value: {
              shift: shift.data,
              periods: periods.value.map(targetPeriod),
            },
          };
    }
  } catch {
    // 応答が 200 以外の場合と同じ扱いにする
  }
  return {
    kind: 'failed',
    message: '申請の対象のシフトを取得できませんでした。',
  };
}

/** 変更後の日時と重複する、自分の他の公開済みのシフトを取得する (UC-309 Alt-7)。 */
export async function fetchOverlappingShifts(
  after: ShiftTimes,
  shiftId: number,
): Promise<LoadResult<Shift[]>> {
  try {
    // 日をまたぐシフトがあるため、前日から翌日までを調べる
    const response = await listMyShifts({
      period_start: addDays(after.work_date, -1),
      period_end: addDays(after.work_date, 1),
    });
    if (response.status === 200) {
      return {
        kind: 'loaded',
        value: response.data.filter(
          (shift) => shift.id !== shiftId && isOverlapping(shift, after),
        ),
      };
    }
  } catch {
    // 応答が 200 以外の場合と同じ扱いにする
  }
  return {
    kind: 'failed',
    message: '他のシフトとの重複を判定できませんでした。',
  };
}

function failure(error: Partial<ErrorResponse>): SubmitShiftChangeOutcome {
  switch (error.code) {
    case 'INVALID_INPUT':
      return {
        kind: 'invalid',
        message: '変更後の日時または申請理由に誤りがあります。',
      };
    case 'SHIFT_UNCHANGED':
      return { kind: 'invalid', message: UNCHANGED_MESSAGE };
    case 'WORK_DATE_IN_PAST':
      return { kind: 'invalid', message: PAST_MESSAGE };
    case 'OUTSIDE_SHIFT_PREFERENCE_PERIOD':
      return { kind: 'invalid', message: OUTSIDE_PERIOD_MESSAGE };
    case 'NOT_FOUND':
      return { kind: 'rejected', message: NOT_OWN_MESSAGE };
    case 'SHIFT_WORK_DATE_NOT_AFTER_TODAY':
      return { kind: 'rejected', message: NOT_AFTER_TODAY_MESSAGE };
    case 'PENDING_REQUEST_EXISTS':
      return { kind: 'rejected', message: PENDING_MESSAGE };
    case 'ORGANIZATION_UNIT_NOT_SET':
      return {
        kind: 'rejected',
        message: '所属が設定されていないため、シフト日時変更を申請できません。',
      };
    case 'UNAUTHENTICATED':
      return {
        kind: 'rejected',
        message: 'ログインしていないため、シフト日時変更を申請できません。',
      };
    default:
      return {
        kind: 'failed',
        message: 'シフト日時変更申請の保存に失敗しました。',
      };
  }
}

/** シフト日時変更申請を送信する。 */
export async function submitShiftChange(
  shiftId: number,
  after: ShiftTimes,
  reason: string,
): Promise<SubmitShiftChangeOutcome> {
  try {
    const response = await createShiftRescheduleRequest({
      shift: shiftId,
      new_work_date: after.work_date,
      new_start_time: after.start_time,
      new_end_time: after.end_time,
      request_reason: reason.trim(),
    });
    return response.status === 201
      ? { kind: 'submitted' }
      : failure(response.data);
  } catch {
    // 応答を受け取れなかっただけで、backend では登録済みの場合がある
    return {
      kind: 'failed',
      message:
        '通信に失敗し、送信の結果を受け取れませんでした。シフト日時変更申請が登録されている場合があります。',
    };
  }
}

/** シフト日時変更申請を取り下げる。 */
export function withdrawShiftChange(id: number): Promise<WithdrawOutcome> {
  return withdraw('シフト日時変更申請', () =>
    withdrawShiftRescheduleRequest(id),
  );
}
