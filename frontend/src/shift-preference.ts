import {
  getShiftPreference,
  listMyShiftPreferences,
  saveShiftPreferences,
  withdrawShiftPreference,
} from './api/generated/kinchan';
import type {
  ErrorCode,
  ErrorResponse,
  ShiftPreference,
  ShiftPreferencePeriod,
  ShiftPreferenceStatus,
} from './api/generated/model';
import { REQUEST_STATUS_LABELS, type LoadResult } from './attendance';
import { datesInPeriod, formatDateWithWeekday, type Period } from './calendar';
import { formatShiftTime } from './punch';
import { withdraw, type WithdrawOutcome } from './withdraw';

export const PREFERENCE_STATUS_LABELS: Readonly<
  Record<ShiftPreferenceStatus, string>
> = { ...REQUEST_STATUS_LABELS, DRAFT: '下書き' };

/** 希望開始時刻と希望終了時刻を 1 行の文字列にする。 */
export function formatPreferenceTime(preference: ShiftPreference): string {
  return formatShiftTime({
    start_time: preference.preferred_start_time,
    end_time: preference.preferred_end_time,
  });
}

/** 入力した希望開始時刻と希望終了時刻。希望を出さない日は、どちらも空にする。 */
export interface TimeInput {
  start: string;
  end: string;
}

/** 対象期間の 1 日と、その日の「取り下げ」以外のシフト希望。 */
export interface PreferenceDay {
  date: string;
  existing: ShiftPreference | null;
}

/** 日付ごとの入力。 */
export type TimeInputs = Readonly<Record<string, TimeInput>>;

export type SaveMode = 'DRAFT' | 'PENDING';

export interface PreferenceChange extends TimeInput {
  date: string;
}

export type SavePlan =
  | { kind: 'invalid'; message: string }
  | {
      kind: 'ready';
      changes: PreferenceChange[];
      /** 時刻を消した「下書き」の日。保存しても元の下書きが残る。 */
      clearedDrafts: string[];
    };

export type SaveOutcome =
  | { kind: 'saved' }
  /** 入力に誤りがある。入力に戻る (UC-307 Alt-2・Alt-3)。 */
  | { kind: 'invalid'; message: string }
  /** 既存のシフト希望の処理状態が変わった。提示し直して入力に戻る (UC-307 Alt-6・Alt-7)。 */
  | { kind: 'stale'; message: string }
  /** この対象期間には保存できない (UC-307 Alt-5)。 */
  | { kind: 'rejected'; message: string }
  /** 保存に失敗した。入力を保持して確認に戻る (UC-307 Ex-2)。 */
  | { kind: 'failed'; message: string };

const NO_INPUT: TimeInput = { start: '', end: '' };

/**
 * 最初に表示する対象期間を返す。受付期間中のもの、無ければ直近のもの (UC-311 備考3)。
 * 直近は、今日までに始まった最後のもの。まだ始まっていないものだけなら、最初のもの。
 */
export function defaultPeriod(
  periods: ShiftPreferencePeriod[],
  today: string,
): ShiftPreferencePeriod | undefined {
  return (
    periods.find((period) => period.is_accepting) ??
    periods.findLast((period) => period.target_start_date <= today) ??
    periods[0]
  );
}

/** 対象期間の各日に、その日の「取り下げ」以外のシフト希望を対応させる。 */
export function preferenceDays(
  period: Period,
  preferences: ShiftPreference[],
): PreferenceDay[] {
  return datesInPeriod(period).map((date) => ({
    date,
    existing:
      preferences.find(
        (preference) =>
          preference.preferred_date === date &&
          preference.status !== 'WITHDRAWN',
      ) ?? null,
  }));
}

/** 変更できない日か。「承認済」「却下」のシフト希望がある日は変更できない (UC-307 Alt-1)。 */
export function isLocked({ existing }: PreferenceDay): boolean {
  return existing?.status === 'APPROVED' || existing?.status === 'REJECTED';
}

function existingInput({ existing }: PreferenceDay): TimeInput {
  return existing
    ? {
        // API の時刻の書式は TBD なので、秒が付いていても分までにする
        start: existing.preferred_start_time.slice(0, 5),
        end: existing.preferred_end_time.slice(0, 5),
      }
    : NO_INPUT;
}

function isSame(a: TimeInput, b: TimeInput): boolean {
  return a.start === b.start && a.end === b.end;
}

/** 既存のシフト希望を入力の初期値にする。 */
export function initialInputs(days: PreferenceDay[]): TimeInputs {
  return Object.fromEntries(days.map((day) => [day.date, existingInput(day)]));
}

/** 取得し直したシフト希望に、変更できる日の、変更した入力だけを引き継ぐ。 */
export function mergeInputs(
  before: PreferenceDay[],
  inputs: TimeInputs,
  after: PreferenceDay[],
): TimeInputs {
  const original = initialInputs(before);
  return Object.fromEntries(
    after.map((day) => {
      const input = inputs[day.date] ?? NO_INPUT;
      const edited = !isSame(input, original[day.date] ?? NO_INPUT);
      return [day.date, edited && !isLocked(day) ? input : existingInput(day)];
    }),
  );
}

/** 選んだ日に同じ時刻を設定する。 */
export function applyBatch(
  inputs: TimeInputs,
  dates: ReadonlySet<string>,
  batch: TimeInput,
): TimeInputs {
  return {
    ...inputs,
    ...Object.fromEntries([...dates].map((date) => [date, batch])),
  };
}

/** まとめて入力する内容の誤りを返す。誤りが無ければ null。 */
export function batchError(
  batch: TimeInput,
  dates: ReadonlySet<string>,
): string | null {
  if (!batch.start || !batch.end) {
    return 'まとめて入力する開始・終了時刻を指定してください。';
  }
  if (batch.start === batch.end) {
    return '終了時刻には、開始時刻と異なる時刻を入力してください。';
  }
  return dates.size === 0 ? 'まとめて入力する日を選択してください。' : null;
}

/**
 * 入力を検査し、保存する日を選ぶ (UC-307 Alt-2・Alt-3・Alt-7)。
 * 保存するのは、変えた日と新しく入力した日だけ。送信では、変えていない「下書き」の日も含める。
 */
export function planSave(
  days: PreferenceDay[],
  inputs: TimeInputs,
  mode: SaveMode,
): SavePlan {
  const changes: PreferenceChange[] = [];
  const clearedDrafts: string[] = [];
  for (const day of days) {
    if (isLocked(day)) continue;
    const input = inputs[day.date] ?? NO_INPUT;
    const status = day.existing?.status;
    const invalid = (reason: string): SavePlan => ({
      kind: 'invalid',
      message: `${formatDateWithWeekday(day.date)}：${reason}`,
    });
    const changed = !isSame(input, existingInput(day));
    if (!input.start && !input.end) {
      if (status === 'PENDING') {
        return invalid(
          '「未処理」のシフト希望の時刻は消せません。希望を取り消す場合は、シフト希望一覧から取り下げてください。',
        );
      }
      if (status === 'DRAFT') clearedDrafts.push(day.date);
      continue;
    }
    if (!input.start || !input.end) {
      return invalid('開始時刻と終了時刻の両方を入力してください。');
    }
    if (input.start === input.end) {
      return invalid('終了時刻には、開始時刻と異なる時刻を入力してください。');
    }
    if (mode === 'DRAFT' && status === 'PENDING' && changed) {
      return invalid(
        '「未処理」のシフト希望を変更した場合は、下書きとして保存できません。',
      );
    }
    if (changed || (mode === 'PENDING' && status === 'DRAFT')) {
      changes.push({ date: day.date, ...input });
    }
  }
  return changes.length > 0
    ? { kind: 'ready', changes, clearedDrafts }
    : {
        kind: 'invalid',
        message: '希望を出す日、または変更する日を1日以上入力してください。',
      };
}

function errorMessage(code: ErrorCode | undefined): string {
  switch (code) {
    case 'ORGANIZATION_UNIT_NOT_SET':
      return '所属が設定されていないため、シフト希望を表示できません。';
    case 'UNAUTHENTICATED':
      return 'ログインしていないため、シフト希望を表示できません。';
    default:
      return 'シフト希望を取得できませんでした。';
  }
}

/** 対象期間の自分のシフト希望を、希望日の順に取得する。 */
export async function fetchPreferences(
  period: Period,
): Promise<LoadResult<ShiftPreference[]>> {
  try {
    const response = await listMyShiftPreferences({
      period_start: period.from,
      period_end: period.to,
    });
    return response.status === 200
      ? {
          kind: 'loaded',
          value: [...response.data].sort(
            (a, b) =>
              a.preferred_date.localeCompare(b.preferred_date) || a.id - b.id,
          ),
        }
      : { kind: 'failed', message: errorMessage(response.data.code) };
  } catch {
    return { kind: 'failed', message: errorMessage(undefined) };
  }
}

/** シフト希望の現在の内容を取得する。 */
export async function fetchPreference(
  id: number,
): Promise<LoadResult<ShiftPreference>> {
  try {
    const response = await getShiftPreference(id);
    return response.status === 200
      ? { kind: 'loaded', value: response.data }
      : { kind: 'failed', message: errorMessage(response.data.code) };
  } catch {
    return { kind: 'failed', message: errorMessage(undefined) };
  }
}

function failure(
  { code }: Partial<ErrorResponse>,
  action: string,
): SaveOutcome {
  switch (code) {
    case 'INVALID_INPUT':
      return {
        kind: 'invalid',
        message: '入力したシフト希望に誤りがあります。',
      };
    case 'OUTSIDE_SHIFT_PREFERENCE_PERIOD':
      return {
        kind: 'invalid',
        message: '対象期間に含まれない希望日があります。',
      };
    case 'SHIFT_PREFERENCE_NOT_EDITABLE':
      return {
        kind: 'stale',
        message:
          '既存のシフト希望の処理状態が変わったため、変更できない日があります。現在の内容を表示しました。',
      };
    case 'OUTSIDE_ACCEPTANCE_PERIOD':
      return {
        kind: 'rejected',
        message: `受付期間を過ぎているため、シフト希望を${action}できません。`,
      };
    case 'NOT_FOUND':
      return {
        kind: 'rejected',
        message: `対象期間が見つからないため、シフト希望を${action}できません。`,
      };
    case 'ORGANIZATION_UNIT_NOT_SET':
      return {
        kind: 'rejected',
        message: `所属が設定されていないため、シフト希望を${action}できません。`,
      };
    case 'UNAUTHENTICATED':
      return {
        kind: 'rejected',
        message: `ログインしていないため、シフト希望を${action}できません。`,
      };
    default:
      return { kind: 'failed', message: 'シフト希望の保存に失敗しました。' };
  }
}

/** シフト希望をまとめて送信する、または下書きとして保存する。 */
export async function savePreferences(
  periodId: number,
  mode: SaveMode,
  changes: PreferenceChange[],
): Promise<SaveOutcome> {
  try {
    const response = await saveShiftPreferences({
      shift_preference_period: periodId,
      status: mode,
      shift_preferences: changes.map(({ date, start, end }) => ({
        preferred_date: date,
        preferred_start_time: start,
        preferred_end_time: end,
      })),
    });
    return response.status === 204
      ? { kind: 'saved' }
      : failure(response.data, mode === 'DRAFT' ? '下書きとして保存' : '送信');
  } catch {
    // 応答を受け取れなかっただけで、backend では保存済みの場合がある
    return {
      kind: 'failed',
      message:
        '通信に失敗し、保存の結果を受け取れませんでした。シフト希望が保存されている場合があります。',
    };
  }
}

/** シフト希望を取り下げる。 */
export function withdrawPreference(id: number): Promise<WithdrawOutcome> {
  return withdraw('シフト希望', () => withdrawShiftPreference(id));
}
