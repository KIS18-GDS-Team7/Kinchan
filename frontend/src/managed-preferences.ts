import {
  approveShiftPreference,
  getShiftPreference,
  listManagedShiftPreferencePeriods,
  listManagedShiftPreferences,
  listManagedShifts,
  rejectShiftPreference,
} from './api/generated/kinchan';
import type {
  ErrorCode,
  OrganizationUnit,
  Shift,
  ShiftPreference,
  ShiftPreferencePeriod,
} from './api/generated/model';
import type { LoadResult } from './attendance';
import { addDays } from './calendar';
import { decide, type DecisionOutcome, type DecisionTerms } from './decision';
import {
  managedFilterParams,
  type ManagedDirectory,
  type ManagedFilter,
} from './managed';
import { approveWithOverlaps } from './managed-shifts';
import { isOverlapping } from './shift-change';

const LABEL = 'シフト希望';
const TERMS: DecisionTerms = { date: '希望日', time: '希望日時' };

/** 管理先の従業員のシフト希望と、承認・却下の判断に使う内容。 */
export interface ManagedPreference {
  preference: ShiftPreference;
  /** 従業員の所属単位。取得できなければ null。 */
  unit: OrganizationUnit | null;
  /** 希望日を含む対象期間。無ければ undefined、取得できなければ null。 */
  period: ShiftPreferencePeriod | undefined | null;
  /** 希望日に登録済みの同じ所属単位のシフト。下書きを含む。取得できなければ null。 */
  shifts: Shift[] | null;
}

function errorMessage(code: ErrorCode | undefined): string {
  switch (code) {
    case 'INVALID_INPUT':
      return '条件の指定に誤りがあります。';
    case 'FORBIDDEN':
      return '勤怠管理者権限が無いため、シフト希望を表示できません。';
    case 'UNAUTHENTICATED':
      return 'ログインしていないため、シフト希望を表示できません。';
    default:
      return 'シフト希望を取得できませんでした。';
  }
}

/** 条件に合う管理先の従業員のシフト希望を、送信日時の新しい順に取得する。 */
export async function fetchManagedPreferences(
  filter: ManagedFilter,
): Promise<LoadResult<ShiftPreference[]>> {
  try {
    const response = await listManagedShiftPreferences(
      managedFilterParams(filter),
    );
    if (response.status !== 200) {
      return { kind: 'failed', message: errorMessage(response.data.code) };
    }
    // 下書きは返らないので、送信日時は必ずある
    const submitted = ({ submitted_at: at }: ShiftPreference) =>
      at ? Date.parse(at) : 0;
    return {
      kind: 'loaded',
      value: [...response.data].sort(
        (a, b) =>
          submitted(b) - submitted(a) ||
          // まとめて送信した希望は送信日時が同じなので、希望日の順にする
          a.preferred_date.localeCompare(b.preferred_date),
      ),
    };
  } catch {
    return { kind: 'failed', message: errorMessage(undefined) };
  }
}

async function fetchPeriod(
  unit: number,
  date: string,
): Promise<ManagedPreference['period']> {
  try {
    const response = await listManagedShiftPreferencePeriods({
      organization_unit: unit,
    });
    return response.status === 200
      ? response.data.find(
          (period) =>
            period.target_start_date <= date && date <= period.target_end_date,
        )
      : null;
  } catch {
    return null;
  }
}

async function fetchUnitShifts(
  unit: number,
  date: string,
): Promise<Shift[] | null> {
  try {
    const response = await listManagedShifts({
      organization_unit: unit,
      include_deleted: true,
      period_start: date,
      period_end: date,
    });
    return response.status === 200
      ? [...response.data].sort((a, b) =>
          a.start_time.localeCompare(b.start_time),
        )
      : null;
  } catch {
    return null;
  }
}

/** シフト希望の現在の内容を、対象期間と希望日のシフトと合わせて取得する。 */
export async function fetchManagedPreference(
  id: number,
  { users }: ManagedDirectory,
): Promise<LoadResult<ManagedPreference>> {
  try {
    const response = await getShiftPreference(id);
    if (response.status !== 200) {
      return { kind: 'failed', message: errorMessage(response.data.code) };
    }
    const preference = response.data;
    const date = preference.preferred_date;
    const unit =
      users.find((user) => user.id === preference.user.id)?.organization_unit ??
      null;
    const [period, shifts] = unit
      ? await Promise.all([
          fetchPeriod(unit.id, date),
          fetchUnitShifts(unit.id, date),
        ])
      : [null, null];
    return { kind: 'loaded', value: { preference, unit, period, shifts } };
  } catch {
    return { kind: 'failed', message: errorMessage(undefined) };
  }
}

/** 希望日時と重複する、同じ従業員のシフトを取得する。 */
async function fetchOverlapping(id: number): Promise<Shift[]> {
  const preference = await getShiftPreference(id);
  if (preference.status !== 200) return [];
  const { user, ...preferred } = preference.data;
  // 日をまたぐシフトがあるため、前日から翌日までを調べる
  const shifts = await listManagedShifts({
    users: [user.id],
    period_start: addDays(preferred.preferred_date, -1),
    period_end: addDays(preferred.preferred_date, 1),
  });
  if (shifts.status !== 200) return [];
  return shifts.data.filter((shift) =>
    isOverlapping(shift, {
      work_date: preferred.preferred_date,
      start_time: preferred.preferred_start_time,
      end_time: preferred.preferred_end_time,
    }),
  );
}

/** シフト希望を承認する。 */
export function approvePreference(id: number): Promise<DecisionOutcome> {
  return approveWithOverlaps(
    LABEL,
    () => approveShiftPreference(id),
    () => fetchOverlapping(id),
    TERMS,
  );
}

/** シフト希望を却下する。 */
export function rejectPreference(
  id: number,
  reason: string,
): Promise<DecisionOutcome> {
  return decide(
    LABEL,
    '却下',
    () => rejectShiftPreference(id, { rejection_reason: reason.trim() }),
    TERMS,
  );
}
