import {
  createShiftPreferencePeriod,
  publishShifts,
} from './api/generated/kinchan';
import type { Shift, ShiftPreferencePeriod } from './api/generated/model';
import { formatPeriod, type Period } from './calendar';
import type { SubmitOutcome } from './correction';
import { targetPeriod } from './shifts';
import { submit } from './submission';

/** 登録する対象期間と受付期間。日時は日本時間の `YYYY-MM-DDTHH:MM` で、未入力なら空。 */
export interface PeriodInput {
  target: Period;
  acceptanceStart: string;
  acceptanceEnd: string;
}

const OVERLAPPING_MESSAGE =
  '同じ管理先に登録済みの対象期間と重なっています。対象期間を入力し直してください。';

/** 入力の誤りを返す。誤りが無ければ null (UC-215 Alt-1)。 */
export function periodInputError({
  target,
  acceptanceStart,
  acceptanceEnd,
}: PeriodInput): string | null {
  if (!target.from || !target.to) {
    return '対象期間の開始日と終了日を入力してください。';
  }
  if (target.from > target.to) {
    return '対象期間の終了日には、開始日以降の日付を入力してください。';
  }
  if (!acceptanceStart || !acceptanceEnd) {
    return '受付開始日時と受付終了日時を入力してください。';
  }
  return acceptanceStart < acceptanceEnd
    ? null
    : '受付終了日時には、受付開始日時より後の日時を入力してください。';
}

/** 登録済みの対象期間との重なりの説明を返す。重なりが無ければ null (UC-215 Alt-2)。 */
export function periodOverlapError(
  target: Period,
  registered: ShiftPreferencePeriod[],
): string | null {
  const overlapping = registered
    .map(targetPeriod)
    .filter(({ from, to }) => from <= target.to && target.from <= to);
  return overlapping.length
    ? `${OVERLAPPING_MESSAGE}重なっている対象期間：${overlapping.map(formatPeriod).join('、')}`
    : null;
}

/** 入力した受付期間を 1 行の文字列にする。 */
export function formatAcceptance({
  acceptanceStart,
  acceptanceEnd,
}: PeriodInput): string {
  const text = (at: string) => at.replaceAll('-', '/').replace('T', ' ');
  return `${text(acceptanceStart)}–${text(acceptanceEnd)}`;
}

/** 管理先に対象期間と受付期間を登録する (UC-215)。 */
export function registerPeriod(
  unitId: number,
  { target, acceptanceStart, acceptanceEnd }: PeriodInput,
): Promise<SubmitOutcome> {
  return submit(
    '対象期間と受付期間の登録',
    '勤怠管理者権限',
    () =>
      createShiftPreferencePeriod({
        organization_unit: unitId,
        target_start_date: target.from,
        target_end_date: target.to,
        acceptance_start_at: `${acceptanceStart}:00+09:00`,
        acceptance_end_at: `${acceptanceEnd}:00+09:00`,
      }),
    ({ code }) => {
      switch (code) {
        case 'INVALID_INPUT':
          return {
            kind: 'invalid',
            message: '対象期間または受付期間に誤りがあります。',
          };
        case 'SHIFT_PREFERENCE_PERIOD_OVERLAPPING':
          return { kind: 'invalid', message: OVERLAPPING_MESSAGE };
        case 'NOT_FOUND':
          return {
            kind: 'rejected',
            message: '管理先でないため、対象期間と受付期間を登録できません。',
          };
        default:
          return null;
      }
    },
  );
}

/** 公開の対象になる下書きのシフトを返す。 */
export function draftShifts(shifts: Shift[]): Shift[] {
  return shifts.filter((shift) => shift.status === 'DRAFT');
}

export const NO_DRAFT_MESSAGE = 'この対象期間に下書きのシフトがありません。';

/** 対象期間の下書きのシフトをすべて公開する (UC-216)。 */
export function publishPeriod(periodId: number): Promise<SubmitOutcome> {
  return submit(
    'シフトの公開',
    '勤怠管理者権限',
    () => publishShifts(periodId),
    ({ code }) => {
      switch (code) {
        case 'NO_DRAFT_SHIFTS':
          return { kind: 'rejected', message: NO_DRAFT_MESSAGE };
        case 'NOT_FOUND':
          return {
            kind: 'rejected',
            message:
              '管理先に登録された対象期間でないため、シフトを公開できません。',
          };
        default:
          return null;
      }
    },
  );
}
