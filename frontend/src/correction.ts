import {
  createAttendanceCorrectionRequest,
  listMyAttendanceCorrectionRequests,
  listMyAttendanceRecords,
  updateAttendanceCorrectionRequest,
} from './api/generated/kinchan';
import type {
  AttendanceCorrectionRequest,
  ErrorResponse,
  Punch,
  PunchType,
} from './api/generated/model';
import { canRequestCorrection, type LoadResult } from './attendance';
import { formatDateTime, isValidDate, monthsInPeriod } from './calendar';

/** 入力中の打刻。at は日本時間の `YYYY-MM-DDTHH:MM:SS` で、未入力なら空。 */
export interface PunchInput {
  type: PunchType;
  at: string;
}

/** 対象日の現在の打刻と、「未処理」の勤怠修正申請。 */
export interface CorrectionTarget {
  punches: Punch[];
  /** 無ければ null。 */
  pendingRequest: AttendanceCorrectionRequest | null;
}

export type SubmitOutcome =
  | { kind: 'submitted' }
  /** 入力に誤りがある。入力に戻る (UC-306 Alt-4・Alt-6、UC-210 Alt-3・Alt-4)。 */
  | { kind: 'invalid'; message: string }
  /** 送信または変更できない (UC-306 Alt-2・Alt-3・Alt-5・Alt-7)。 */
  | { kind: 'rejected'; message: string }
  /** 保存に失敗した。入力を保持して確認に戻る (UC-306 Ex-2・Ex-3、UC-210 Ex-2)。 */
  | { kind: 'failed'; message: string };

const DEADLINE_MESSAGE =
  '修正申請の期限を過ぎているため、勤怠修正申請を送信または変更できません。';
const FUTURE_MESSAGE = '当日より後の日の勤怠修正は申請できません。';
export const NOT_PENDING_MESSAGE =
  '処理状態が「未処理」でないため、勤怠修正申請を変更できません。';
export const PENDING_MESSAGE =
  '対象日に未処理の勤怠修正申請があります。勤怠修正申請一覧から変更できます。';

/**
 * 対象日に申請できない理由を返す。申請できるなら null (UC-306 Alt-2)。
 * 前月分の期限の日 (N 日) は TBD なので、ここでは判定せず API の応答に任せる。
 */
export function targetDateError(date: string, today: string): string | null {
  if (!isValidDate(date)) return '対象日が指定されていません。';
  if (!canRequestCorrection(date, today)) return FUTURE_MESSAGE;
  return monthsInPeriod({ from: date, to: today }).length > 2
    ? DEADLINE_MESSAGE
    : null;
}

export function toPunchInput(punch: Punch): PunchInput {
  const at = formatDateTime(new Date(punch.punched_at));
  return {
    type: punch.type,
    at: at.replaceAll('/', '-').replace(' ', 'T'),
  };
}

export function toPunch(input: PunchInput): Punch {
  return { type: input.type, punched_at: `${input.at}+09:00` };
}

/** 日時の入力欄の値に秒を補う。入力欄は 0 秒のとき秒を省いた値を返す。 */
export function withSeconds(value: string): string {
  return value.length === 16 ? `${value}:00` : value;
}

const NEXT_TYPE: Readonly<Record<PunchType, PunchType>> = {
  CLOCK_IN: 'CLOCK_OUT',
  BREAK_START: 'BREAK_END',
  BREAK_END: 'CLOCK_OUT',
  CLOCK_OUT: 'CLOCK_IN',
};

/** 追加する行の初期値。日時は直前の行と同じにする (そのままでは誤りになる)。 */
export function nextPunchInput(inputs: PunchInput[]): PunchInput {
  const last = inputs.at(-1);
  return last
    ? { type: NEXT_TYPE[last.type], at: last.at }
    : { type: 'CLOCK_IN', at: '' };
}

/** 修正後の打刻の一覧の誤りを返す。整合していれば null (API の `PunchList`)。 */
export function punchesError(
  inputs: PunchInput[],
  date: string,
): string | null {
  const allowed: Readonly<Record<PunchType, PunchType[]>> = {
    CLOCK_IN: ['BREAK_START', 'CLOCK_OUT'],
    BREAK_START: ['BREAK_END'],
    BREAK_END: ['BREAK_START', 'CLOCK_OUT'],
    CLOCK_OUT: ['CLOCK_IN'],
  };
  let previous: PunchInput | undefined;
  for (const [index, input] of inputs.entries()) {
    const row = `${index + 1}番目の打刻：`;
    if (!input.at) return `${row}打刻日時を入力してください。`;
    if (
      !(previous ? allowed[previous.type] : ['CLOCK_IN']).includes(input.type)
    ) {
      return `${row}出勤、休憩開始、休憩終了、退勤の順に入力してください。休憩は省略できます。`;
    }
    if (input.type === 'CLOCK_IN' && input.at.slice(0, 10) !== date) {
      return `${row}出勤には対象日の日時を入力してください。`;
    }
    if (previous && input.at <= previous.at) {
      return `${row}打刻日時には、1つ前の打刻より後の日時を入力してください。`;
    }
    previous = input;
  }
  return previous && previous.type !== 'CLOCK_OUT'
    ? '最後の打刻は退勤にしてください。'
    : null;
}

/** 入力の誤りを返す。誤りが無ければ null。 */
export function correctionError(
  inputs: PunchInput[],
  reason: string,
  date: string,
  current: PunchInput[],
  reasonLabel: string,
): string | null {
  const error = punchesError(inputs, date);
  if (error) return error;
  if (
    inputs.length === current.length &&
    inputs.every(
      ({ type, at }, i) => type === current[i]?.type && at === current[i].at,
    )
  ) {
    return '現在の打刻と同じ内容です。修正後の打刻を入力してください。';
  }
  return reason.trim() ? null : `${reasonLabel}を入力してください。`;
}

/** 対象日の現在の打刻と、「未処理」の勤怠修正申請を取得する。 */
export async function fetchCorrectionTarget(
  date: string,
): Promise<LoadResult<CorrectionTarget>> {
  const period = { period_start: date, period_end: date };
  try {
    const [records, requests] = await Promise.all([
      listMyAttendanceRecords(period),
      listMyAttendanceCorrectionRequests({ ...period, statuses: ['PENDING'] }),
    ]);
    if (records.status === 200 && requests.status === 200) {
      return {
        kind: 'loaded',
        value: {
          punches: records.data[0]?.punches ?? [],
          pendingRequest: requests.data[0] ?? null,
        },
      };
    }
  } catch {
    // 応答が 200 以外の場合と同じ扱いにする
  }
  return {
    kind: 'failed',
    message: '対象日の勤怠記録を取得できませんでした。',
  };
}

function failure(error: Partial<ErrorResponse>): SubmitOutcome {
  switch (error.code) {
    case 'INVALID_INPUT':
      return {
        kind: 'invalid',
        message: '修正後の打刻または申請理由に誤りがあります。',
      };
    case 'TARGET_DATE_IN_FUTURE':
      return { kind: 'rejected', message: FUTURE_MESSAGE };
    case 'CORRECTION_DEADLINE_PASSED':
      return { kind: 'rejected', message: DEADLINE_MESSAGE };
    case 'PENDING_REQUEST_EXISTS':
      return { kind: 'rejected', message: PENDING_MESSAGE };
    case 'NOT_PENDING':
      return { kind: 'rejected', message: NOT_PENDING_MESSAGE };
    case 'NOT_FOUND':
      return {
        kind: 'rejected',
        message: '変更する勤怠修正申請が見つかりません。',
      };
    case 'ORGANIZATION_UNIT_NOT_SET':
      return {
        kind: 'rejected',
        message: '所属が設定されていないため、勤怠修正を申請できません。',
      };
    case 'UNAUTHENTICATED':
      return {
        kind: 'rejected',
        message: 'ログインしていないため、勤怠修正を申請できません。',
      };
    default:
      return {
        kind: 'failed',
        message: '勤怠修正申請の保存に失敗しました。',
      };
  }
}

/** 勤怠修正申請を送信する。requestId を渡すと、その勤怠修正申請を変更する。 */
export async function submitCorrection(
  date: string,
  inputs: PunchInput[],
  reason: string,
  requestId: number | null,
): Promise<SubmitOutcome> {
  const content = {
    corrected_punches: inputs.map(toPunch),
    request_reason: reason.trim(),
  };
  try {
    const response =
      requestId === null
        ? await createAttendanceCorrectionRequest({
            target_date: date,
            ...content,
          })
        : await updateAttendanceCorrectionRequest(requestId, content);
    return response.status === 201 || response.status === 204
      ? { kind: 'submitted' }
      : failure(response.data);
  } catch {
    // 応答を受け取れなかっただけで、backend では保存済みの場合がある
    return {
      kind: 'failed',
      message:
        '通信に失敗し、送信の結果を受け取れませんでした。勤怠修正申請が登録または変更されている場合があります。',
    };
  }
}
