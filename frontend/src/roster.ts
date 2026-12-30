import {
  createShift,
  deleteShift,
  listManagedShiftPreferencePeriods,
  listManagedShifts,
  rescheduleShift,
} from './api/generated/kinchan';
import type {
  ErrorResponse,
  ManagedUser,
  Shift,
  ShiftPreferencePeriod,
  ShiftStatus,
} from './api/generated/model';
import type { LoadResult } from './attendance';
import { addDays, type Period } from './calendar';
import type { SubmitOutcome } from './correction';
import { formatManagedShift } from './managed-shifts';
import { isOverlapping, type ShiftTimes } from './shift-change';

export const ROSTER_STATUS_LABELS: Readonly<Record<ShiftStatus, string>> = {
  DRAFT: '下書き',
  PUBLISHED: '公開',
};

/** シフト表の 1 行。 */
export interface RosterRow {
  user: ManagedUser;
  shifts: Shift[];
}

/** 最初に選ぶ対象期間を返す。当日を含むものが無ければ、次の対象期間、最後の対象期間の順に選ぶ。 */
export function initialPeriod(
  periods: ShiftPreferencePeriod[],
  today: string,
): ShiftPreferencePeriod | null {
  return (
    periods.find((period) => period.target_end_date >= today) ??
    periods.at(-1) ??
    null
  );
}

/** 管理先の従業員ごとの行を返す。削除済みユーザーは、シフトがある場合だけ含める。 */
export function buildRoster(
  users: ManagedUser[],
  unitId: number,
  shifts: Shift[],
): RosterRow[] {
  return users
    .filter((user) => user.organization_unit.id === unitId)
    .map((user) => ({
      user,
      shifts: shifts.filter((shift) => shift.user.id === user.id),
    }))
    .filter(({ user, shifts: own }) => user.deleted_at === null || own.length);
}

/** 管理先に登録された対象期間を、開始日の順に取得する。 */
export async function fetchUnitPeriods(
  unitId: number,
): Promise<LoadResult<ShiftPreferencePeriod[]>> {
  try {
    const response = await listManagedShiftPreferencePeriods({
      organization_unit: unitId,
    });
    if (response.status === 200) {
      return {
        kind: 'loaded',
        value: [...response.data].sort((a, b) =>
          a.target_start_date.localeCompare(b.target_start_date),
        ),
      };
    }
  } catch {
    // 応答が 200 以外の場合と同じ扱いにする
  }
  return { kind: 'failed', message: '対象期間を取得できませんでした。' };
}

/**
 * 管理先の従業員の、期間のシフトを勤務日・開始時刻の順に取得する。
 * 公開の対象になるので、削除済みユーザーのシフトも含める (UC-216 備考7)。
 */
export async function fetchRosterShifts(
  unitId: number,
  period: Period,
): Promise<LoadResult<Shift[]>> {
  try {
    const response = await listManagedShifts({
      organization_unit: unitId,
      include_deleted: true,
      period_start: period.from,
      period_end: period.to,
    });
    if (response.status === 200) {
      return {
        kind: 'loaded',
        value: [...response.data].sort(
          (a, b) =>
            a.work_date.localeCompare(b.work_date) ||
            a.start_time.localeCompare(b.start_time),
        ),
      };
    }
  } catch {
    // 応答が 200 以外の場合と同じ扱いにする
  }
  return { kind: 'failed', message: 'シフトを取得できませんでした。' };
}

const PAST_MESSAGE = '勤務日には、当日以降の日付を入力してください。';
const OUTSIDE_PERIOD_MESSAGE =
  '勤務日が、登録された対象期間に含まれていません。';
const UNCHANGED_MESSAGE =
  '変更前と同じ内容です。変更後の内容を入力してください。';
const OVERLAPPING_MESSAGE = '同じ従業員の他のシフトと重複しています。';

/** 入力の誤りを返す。誤りが無ければ null (UC-201 Alt-1・Alt-2・Alt-4、UC-202 Alt-2〜Alt-5)。 */
export function shiftInputError(
  input: ShiftTimes,
  before: ShiftTimes | null,
  periods: Period[],
  today: string,
): string | null {
  if (!input.work_date || !input.start_time || !input.end_time) {
    return '勤務日、開始時刻、終了時刻を入力してください。';
  }
  if (input.start_time === input.end_time) {
    return '終了時刻には、開始時刻と異なる時刻を入力してください。';
  }
  if (
    before &&
    input.work_date === before.work_date &&
    input.start_time === before.start_time.slice(0, 5) &&
    input.end_time === before.end_time.slice(0, 5)
  ) {
    return UNCHANGED_MESSAGE;
  }
  if (input.work_date < today) return PAST_MESSAGE;
  return periods.some(
    ({ from, to }) => from <= input.work_date && input.work_date <= to,
  )
    ? null
    : OUTSIDE_PERIOD_MESSAGE;
}

/** 従業員の他のシフトとの重複の説明を返す。重複が無ければ null。shiftId は、変更するシフトの ID。 */
export async function fetchOverlapMessage(
  userId: number,
  input: ShiftTimes,
  shiftId: number | null,
): Promise<LoadResult<string | null>> {
  try {
    // 日をまたぐシフトがあるので、前後の日のシフトとも比べる
    const response = await listManagedShifts({
      users: [userId],
      include_deleted: true,
      period_start: addDays(input.work_date, -1),
      period_end: addDays(input.work_date, 1),
    });
    if (response.status === 200) {
      const shifts = response.data.filter(
        (shift) => shift.id !== shiftId && isOverlapping(shift, input),
      );
      return {
        kind: 'loaded',
        value: shifts.length
          ? `${OVERLAPPING_MESSAGE}重複しているシフト：${shifts.map(formatManagedShift).join('、')}`
          : null,
      };
    }
  } catch {
    // 応答が 200 以外の場合と同じ扱いにする
  }
  return {
    kind: 'failed',
    message: '登録済みのシフトを取得できず、重複を判定できませんでした。',
  };
}

type ShiftAction = '登録' | '変更' | '削除';

function failure(
  action: ShiftAction,
  { code }: Partial<ErrorResponse>,
): SubmitOutcome {
  const reject = (reason: string): SubmitOutcome => ({
    kind: 'rejected',
    message: `${reason}、シフトを${action}できません。`,
  });
  switch (code) {
    case 'INVALID_INPUT':
      return { kind: 'invalid', message: 'シフトの内容に誤りがあります。' };
    case 'WORK_DATE_IN_PAST':
      return { kind: 'invalid', message: PAST_MESSAGE };
    case 'OUTSIDE_SHIFT_PREFERENCE_PERIOD':
      return { kind: 'invalid', message: OUTSIDE_PERIOD_MESSAGE };
    case 'SHIFT_UNCHANGED':
      return { kind: 'invalid', message: UNCHANGED_MESSAGE };
    case 'SHIFT_OVERLAPPING':
      return { kind: 'invalid', message: OVERLAPPING_MESSAGE };
    case 'SHIFT_WORKED':
      return reject('勤務済みであるため');
    case 'SHIFT_IN_PROGRESS':
      return reject('勤務中であるため');
    case 'NOT_FOUND':
      return reject(
        action === '登録'
          ? '管理先の従業員でないため'
          : 'シフトが削除済みか、管理先の従業員のシフトでないため',
      );
    case 'FORBIDDEN':
      return reject('勤怠管理者権限が無いため');
    case 'UNAUTHENTICATED':
      return reject('ログインしていないため');
    default:
      return {
        kind: 'failed',
        message: `シフトの${action}の保存に失敗しました。`,
      };
  }
}

async function submit(
  action: ShiftAction,
  send: () => Promise<{ status: number; data: unknown }>,
): Promise<SubmitOutcome> {
  try {
    const { status, data } = await send();
    return status === 201 || status === 204
      ? { kind: 'submitted' }
      : failure(action, data ?? {});
  } catch {
    // 応答を受け取れなかっただけで、backend では保存済みの場合がある
    return {
      kind: 'failed',
      message: `通信に失敗し、結果を受け取れませんでした。シフトが${action}されている場合があります。`,
    };
  }
}

/** シフトを登録する。shiftId を渡した場合は、そのシフトを変更する。 */
export async function saveShift(
  userId: number,
  input: ShiftTimes,
  shiftId: number | null,
): Promise<SubmitOutcome> {
  const { work_date, start_time, end_time } = input;
  const times = { work_date, start_time, end_time };
  return shiftId === null
    ? submit('登録', () => createShift({ user: userId, ...times }))
    : submit('変更', () => rescheduleShift(shiftId, times));
}

/** シフトを削除する。 */
export function removeShift(id: number): Promise<SubmitOutcome> {
  return submit('削除', () => deleteShift(id));
}
