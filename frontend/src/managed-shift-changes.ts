import {
  approveShiftRescheduleRequest,
  getShift,
  getShiftRescheduleRequest,
  listManagedShiftRescheduleRequests,
  listShiftRescheduleRequestOverlappingShifts,
  rejectShiftRescheduleRequest,
} from './api/generated/kinchan';
import type {
  ErrorCode,
  Shift,
  ShiftRescheduleRequest,
  UserRef,
} from './api/generated/model';
import type { LoadResult } from './attendance';
import { decide, type DecisionOutcome } from './decision';
import { managedFilterParams, type ManagedFilter } from './managed';
import { formatShift, recordedBefore, type ShiftChange } from './shift-change';

const LABEL = 'シフト日時変更申請';

/** 管理先の従業員のシフト日時変更申請。 */
export interface ManagedShiftChange extends ShiftChange {
  /** 申請した従業員。対象のシフトを取得できなければ null。 */
  user: UserRef | null;
}

/** 承認・却下の判断に使う内容を合わせた、シフト日時変更申請。 */
export interface ManagedShiftChangeDetail extends ManagedShiftChange {
  user: UserRef;
  /** 変更後の日時と重複するシフト。下書きを含む。 */
  overlapping: Shift[];
}

function errorMessage(code: ErrorCode | undefined): string {
  switch (code) {
    case 'INVALID_INPUT':
      return '条件の指定に誤りがあります。';
    case 'FORBIDDEN':
      return '勤怠管理者権限が無いため、シフト日時変更申請を表示できません。';
    case 'UNAUTHENTICATED':
      return 'ログインしていないため、シフト日時変更申請を表示できません。';
    default:
      return 'シフト日時変更申請を取得できませんでした。';
  }
}

async function fetchShift(id: number): Promise<Shift | null> {
  try {
    const response = await getShift(id);
    return response.status === 200 ? response.data : null;
  } catch {
    return null;
  }
}

/** 申請は従業員を持たないので、対象のシフトの従業員を合わせる。 */
function withShift(
  request: ShiftRescheduleRequest,
  shift: Shift | null,
): ManagedShiftChange {
  return {
    request,
    before: recordedBefore(request) ?? shift,
    user: shift?.user ?? null,
  };
}

/** 条件に合う管理先の従業員のシフト日時変更申請を、送信日時の新しい順に取得する。 */
export async function fetchManagedShiftChanges(
  filter: ManagedFilter,
): Promise<LoadResult<ManagedShiftChange[]>> {
  try {
    const response = await listManagedShiftRescheduleRequests(
      managedFilterParams(filter),
    );
    if (response.status !== 200) {
      return { kind: 'failed', message: errorMessage(response.data.code) };
    }
    const requests = [...response.data].sort(
      (a, b) => Date.parse(b.submitted_at) - Date.parse(a.submitted_at),
    );
    const ids = [...new Set(requests.map(({ shift }) => shift))];
    const shifts = new Map(
      await Promise.all(
        ids.map(async (id) => [id, await fetchShift(id)] as const),
      ),
    );
    return {
      kind: 'loaded',
      value: requests.map((request) =>
        withShift(request, shifts.get(request.shift) ?? null),
      ),
    };
  } catch {
    return { kind: 'failed', message: errorMessage(undefined) };
  }
}

/** シフト日時変更申請の現在の内容を、重複の判定の結果と合わせて取得する。 */
export async function fetchManagedShiftChange(
  id: number,
): Promise<LoadResult<ManagedShiftChangeDetail>> {
  try {
    const [request, overlapping] = await Promise.all([
      getShiftRescheduleRequest(id),
      listShiftRescheduleRequestOverlappingShifts(id),
    ]);
    if (request.status !== 200) {
      return { kind: 'failed', message: errorMessage(request.data.code) };
    }
    if (overlapping.status !== 200) {
      return { kind: 'failed', message: errorMessage(overlapping.data.code) };
    }
    const shift = await fetchShift(request.data.shift);
    if (shift) {
      return {
        kind: 'loaded',
        value: {
          ...withShift(request.data, shift),
          user: shift.user,
          overlapping: overlapping.data,
        },
      };
    }
  } catch {
    // 応答が 200 以外の場合と同じ扱いにする
  }
  return { kind: 'failed', message: errorMessage(undefined) };
}

/** 重複するシフトを 1 行の文字列にする。下書きなら、そのことを付ける。 */
export function formatOverlappingShift(shift: Shift): string {
  return shift.status === 'DRAFT'
    ? `${formatShift(shift)}（下書き）`
    : formatShift(shift);
}

/** シフト日時変更申請を承認する。重複で承認できなければ、重複するシフトも返す。 */
export async function approveShiftChange(id: number): Promise<DecisionOutcome> {
  let overlaps = false;
  const outcome = await decide(LABEL, '承認', async () => {
    const response = await approveShiftRescheduleRequest(id);
    overlaps =
      response.status === 409 && response.data.code === 'SHIFT_OVERLAPPING';
    return response;
  });
  if (!overlaps || outcome.kind !== 'rejected') return outcome;
  try {
    const response = await listShiftRescheduleRequestOverlappingShifts(id);
    if (response.status === 200 && response.data.length > 0) {
      const shifts = response.data.map(formatOverlappingShift).join('、');
      return {
        ...outcome,
        message: `${outcome.message}重複しているシフト：${shifts}`,
      };
    }
  } catch {
    // 重複するシフトを取得できなくても、承認できないことは表示する
  }
  return outcome;
}

/** シフト日時変更申請を却下する。 */
export function rejectShiftChange(
  id: number,
  reason: string,
): Promise<DecisionOutcome> {
  return decide(LABEL, '却下', () =>
    rejectShiftRescheduleRequest(id, { rejection_reason: reason.trim() }),
  );
}
