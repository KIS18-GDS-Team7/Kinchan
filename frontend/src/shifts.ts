import {
  getShift,
  listMyOrganizationUnitShiftPreferencePeriods,
  listMyOrganizationUnitShifts,
} from './api/generated/kinchan';
import type {
  ErrorCode,
  Shift,
  ShiftPreferencePeriod,
  ShiftStatus,
  UserRef,
} from './api/generated/model';
import type { LoadResult } from './attendance';
import type { Period } from './calendar';

export const SHIFT_STATUS_LABELS: Readonly<Record<ShiftStatus, string>> = {
  DRAFT: '下書き',
  PUBLISHED: '公開済',
};

/** 1 人の従業員のシフト。 */
export interface UserShifts {
  user: UserRef;
  shifts: Shift[];
}

export function targetPeriod(period: ShiftPreferencePeriod): Period {
  return { from: period.target_start_date, to: period.target_end_date };
}

/** シフトを従業員ごとにまとめる。従業員の順は、渡したシフトで最初に現れる順。 */
export function groupByUser(shifts: Shift[]): UserShifts[] {
  const groups = new Map<number, UserShifts>();
  for (const shift of shifts) {
    const group = groups.get(shift.user.id);
    if (group) group.shifts.push(shift);
    else groups.set(shift.user.id, { user: shift.user, shifts: [shift] });
  }
  return [...groups.values()];
}

/** シフト日時変更を申請できるか。自分の、翌日以降の公開済みのシフトだけ (UC-309 備考2)。 */
export function canRequestReschedule(
  shift: Shift,
  userId: number,
  today: string,
): boolean {
  return (
    shift.user.id === userId &&
    shift.status === 'PUBLISHED' &&
    shift.deleted_at === null &&
    shift.work_date > today
  );
}

function errorMessage(code: ErrorCode | undefined, target: string): string {
  switch (code) {
    case 'ORGANIZATION_UNIT_NOT_SET':
      return `所属が設定されていないため、${target}を表示できません。`;
    case 'UNAUTHENTICATED':
      return `ログインしていないため、${target}を表示できません。`;
    default:
      return `${target}を取得できませんでした。`;
  }
}

/** 自分の所属単位に登録された対象期間を、開始日の順に取得する。 */
export async function fetchPeriods(): Promise<
  LoadResult<ShiftPreferencePeriod[]>
> {
  try {
    const response = await listMyOrganizationUnitShiftPreferencePeriods();
    return response.status === 200
      ? {
          kind: 'loaded',
          value: [...response.data].sort((a, b) =>
            a.target_start_date.localeCompare(b.target_start_date),
          ),
        }
      : {
          kind: 'failed',
          message: errorMessage(response.data.code, '対象期間'),
        };
  } catch {
    return { kind: 'failed', message: errorMessage(undefined, '対象期間') };
  }
}

/** 自分の所属単位の従業員の公開済みのシフトを、勤務日・開始時刻の順に取得する。 */
export async function fetchUnitShifts(
  period: Period,
): Promise<LoadResult<Shift[]>> {
  try {
    const response = await listMyOrganizationUnitShifts({
      period_start: period.from,
      period_end: period.to,
    });
    return response.status === 200
      ? {
          kind: 'loaded',
          value: [...response.data].sort(
            (a, b) =>
              a.work_date.localeCompare(b.work_date) ||
              a.start_time.localeCompare(b.start_time) ||
              a.user.id - b.user.id,
          ),
        }
      : { kind: 'failed', message: errorMessage(response.data.code, 'シフト') };
  } catch {
    return { kind: 'failed', message: errorMessage(undefined, 'シフト') };
  }
}

/** シフトの現在の内容を取得する。 */
export async function fetchShift(id: number): Promise<LoadResult<Shift>> {
  try {
    const response = await getShift(id);
    return response.status === 200
      ? { kind: 'loaded', value: response.data }
      : { kind: 'failed', message: errorMessage(response.data.code, 'シフト') };
  } catch {
    return { kind: 'failed', message: errorMessage(undefined, 'シフト') };
  }
}
