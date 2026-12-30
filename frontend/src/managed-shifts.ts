import type { Shift } from './api/generated/model';
import { decide, type DecisionOutcome, type DecisionTerms } from './decision';
import { formatShift } from './shift-change';

/** 管理先のシフトを 1 行の文字列にする。下書きなら、そのことを付ける。 */
export function formatManagedShift(shift: Shift): string {
  return shift.status === 'DRAFT'
    ? `${formatShift(shift)}（下書き）`
    : formatShift(shift);
}

/** 申請を承認する。重複で承認できなければ、重複するシフトも返す (UC-205 Alt-1、UC-213 Alt-1)。 */
export async function approveWithOverlaps(
  label: string,
  send: () => Promise<{ status: number; data: unknown }>,
  fetchOverlapping: () => Promise<Shift[]>,
  terms?: DecisionTerms,
): Promise<DecisionOutcome> {
  const outcome = await decide(label, '承認', send, terms);
  if (outcome.kind !== 'rejected' || outcome.code !== 'SHIFT_OVERLAPPING') {
    return outcome;
  }
  try {
    const shifts = await fetchOverlapping();
    if (shifts.length > 0) {
      return {
        ...outcome,
        message: `${outcome.message}重複しているシフト：${shifts.map(formatManagedShift).join('、')}`,
      };
    }
  } catch {
    // 重複するシフトを取得できなくても、承認できないことは表示する
  }
  return outcome;
}
