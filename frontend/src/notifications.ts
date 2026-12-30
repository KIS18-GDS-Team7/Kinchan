import {
  getAttendanceCorrectionRequest,
  getAttendanceRecord,
  getShift,
  getShiftPreference,
  getShiftRescheduleRequest,
  listMyNotifications,
} from './api/generated/kinchan';
import type {
  Notification,
  NotificationTargetType,
  ShiftPreferencePeriod,
} from './api/generated/model';
import {
  fetchAttendanceDays,
  type AttendanceDay,
  type LoadResult,
} from './attendance';
import { fetchPeriods } from './shifts';

export const TARGET_LABELS: Readonly<Record<NotificationTargetType, string>> = {
  SHIFT: 'シフト',
  SHIFT_PREFERENCE: 'シフト希望',
  ATTENDANCE_CORRECTION_REQUEST: '勤怠修正申請',
  SHIFT_RESCHEDULE_REQUEST: 'シフト日時変更申請',
  ATTENDANCE_RECORD: '勤怠記録',
};

/** 通知に関連する対象の種類と ID。 */
export interface TargetRef {
  type: NotificationTargetType;
  id: number;
}

/** 通知に関連する対象と、その詳細の表示に要る値。 */
export type RelatedTarget =
  | { type: 'SHIFT'; id: number }
  | {
      type: 'SHIFT_PREFERENCE';
      id: number;
      /** 希望日を含む対象期間。取得できなければ null。 */
      period: ShiftPreferencePeriod | null;
    }
  | { type: 'ATTENDANCE_CORRECTION_REQUEST'; id: number; date: string }
  | { type: 'SHIFT_RESCHEDULE_REQUEST'; id: number }
  | { type: 'ATTENDANCE_RECORD'; day: AttendanceDay }
  /** 管理先の従業員の申請・シフト希望。勤怠管理者の画面で表示する (UC-317 備考5)。 */
  | { type: 'MANAGED'; path: string };

/** 自分宛ての通知を、作成日時の新しい順に取得する。 */
export async function fetchNotifications(): Promise<
  LoadResult<Notification[]>
> {
  try {
    const response = await listMyNotifications();
    if (response.status === 200) {
      return {
        kind: 'loaded',
        value: [...response.data].sort(
          (a, b) =>
            Date.parse(b.created_at) - Date.parse(a.created_at) || b.id - a.id,
        ),
      };
    }
    if (response.data.code === 'UNAUTHENTICATED') {
      return {
        kind: 'failed',
        message: 'ログインしていないため、通知を表示できません。',
      };
    }
  } catch {
    // 応答が 200 以外の場合と同じ扱いにする
  }
  return { kind: 'failed', message: '通知を取得できませんでした。' };
}

/** 関連する対象を返す。関連する対象が無い通知では null。 */
export function targetRef(notification: Notification): TargetRef | null {
  const { target_type: type, target_id: id } = notification;
  return type === null || id === null ? null : { type, id };
}

async function resolveTarget(
  { type, id }: TargetRef,
  userId: number,
): Promise<RelatedTarget | null> {
  switch (type) {
    case 'SHIFT': {
      const shift = await getShift(id);
      return shift.status === 200 ? { type, id } : null;
    }
    case 'SHIFT_PREFERENCE': {
      const preference = await getShiftPreference(id);
      if (preference.status !== 200) return null;
      const { user, preferred_date: date } = preference.data;
      if (user.id !== userId) {
        return { type: 'MANAGED', path: `/mgr/hopes?request=${id}` };
      }
      const periods = await fetchPeriods();
      return {
        type,
        id,
        period:
          (periods.kind === 'loaded' &&
            periods.value.find(
              (period) =>
                period.target_start_date <= date &&
                date <= period.target_end_date,
            )) ||
          null,
      };
    }
    case 'ATTENDANCE_CORRECTION_REQUEST': {
      const request = await getAttendanceCorrectionRequest(id);
      if (request.status !== 200) return null;
      return request.data.user.id === userId
        ? { type, id, date: request.data.target_date }
        : { type: 'MANAGED', path: `/mgr/corrections?request=${id}` };
    }
    case 'SHIFT_RESCHEDULE_REQUEST': {
      // 申請は従業員を持たないので、対象のシフトの従業員で見分ける
      const request = await getShiftRescheduleRequest(id);
      if (request.status !== 200) return null;
      const shift = await getShift(request.data.shift);
      if (shift.status !== 200) return null;
      return shift.data.user.id === userId
        ? { type, id }
        : { type: 'MANAGED', path: `/mgr/shift-changes?request=${id}` };
    }
    case 'ATTENDANCE_RECORD': {
      const record = await getAttendanceRecord(id);
      if (record.status !== 200) return null;
      const date = record.data.target_date;
      const days = await fetchAttendanceDays({ from: date, to: date });
      const day = days.kind === 'loaded' ? days.value[0] : undefined;
      // 管理先の従業員の勤怠記録なら、自分の同じ日の勤怠記録を表示しない
      return day?.record?.id === id ? { type, day } : null;
    }
  }
}

/** 通知に関連する対象を取得する (UC-317 メインフロー5)。 */
export async function fetchRelatedTarget(
  target: TargetRef,
  userId: number,
): Promise<LoadResult<RelatedTarget>> {
  try {
    const value = await resolveTarget(target, userId);
    if (value) return { kind: 'loaded', value };
  } catch {
    // 応答が 200 以外の場合と同じ扱いにする
  }
  // 所属や管理先が変わって、範囲から外れた場合もここに来る
  return {
    kind: 'failed',
    message: `関連する${TARGET_LABELS[target.type]}を取得できませんでした。`,
  };
}
