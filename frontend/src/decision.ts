import type { ErrorResponse } from './api/generated/model';

export type Decision = '承認' | '却下';

export type DecisionOutcome =
  | { kind: 'done' }
  /** 却下理由が入力されていない。入力に戻る (UC-209 Alt-1)。 */
  | { kind: 'invalid'; message: string }
  /** この申請は承認または却下できない (UC-208 Alt-1・Alt-2、UC-209 Alt-2、UC-213 Alt-1〜Alt-3・Alt-5・Alt-6)。 */
  | { kind: 'rejected'; message: string }
  /** 保存に失敗した。確認に戻る (UC-208 Ex-2、UC-209 Ex-2)。 */
  | { kind: 'failed'; message: string };

export const REASON_REQUIRED_MESSAGE = '却下理由を入力してください。';

/** 却下理由の定型文。 */
export const REJECTION_TEMPLATES: readonly string[] = [
  '申請内容とシフト・打刻記録が一致しないため',
];

/** 定型文を却下理由に挿入する。入力済みの却下理由は残す。 */
export function insertTemplate(reason: string, template: string): string {
  return reason.trim() ? `${reason.trimEnd()}\n${template}` : template;
}

/** 申請の承認または却下を要求する。label は申請の種類の名称。 */
export async function decide(
  label: string,
  decision: Decision,
  send: () => Promise<{ status: number; data: unknown }>,
): Promise<DecisionOutcome> {
  const reject = (reason: string): DecisionOutcome => ({
    kind: 'rejected',
    message: `${reason}、${label}を${decision}できません。`,
  });
  try {
    const { status, data } = await send();
    if (status === 204) return { kind: 'done' };
    switch ((data as Partial<ErrorResponse> | undefined)?.code) {
      case 'INVALID_INPUT':
        return { kind: 'invalid', message: REASON_REQUIRED_MESSAGE };
      case 'NOT_PENDING':
        return reject('処理状態が「未処理」でないため');
      case 'PUNCHES_INCONSISTENT':
        return reject('修正後の打刻の一覧が整合していないため');
      case 'SHIFT_WORKED':
        return reject('変更前のシフトが勤務済みであるため');
      case 'SHIFT_DELETED':
        return reject('変更前のシフトが削除済みであるため');
      case 'WORK_DATE_IN_PAST':
        return reject('変更後の勤務日が当日より前であるため');
      case 'OUTSIDE_SHIFT_PREFERENCE_PERIOD':
        return reject(
          '変更後の勤務日が、登録された対象期間に含まれていないため',
        );
      case 'SHIFT_OVERLAPPING':
        return reject('変更後の日時が、登録済みのシフトと重複しているため');
      case 'NOT_FOUND':
        return reject('管理先の従業員の申請でないため');
      case 'FORBIDDEN':
        return reject('勤怠管理者権限が無いため');
      case 'UNAUTHENTICATED':
        return reject('ログインしていないため');
      default:
        return { kind: 'failed', message: `${decision}の保存に失敗しました。` };
    }
  } catch {
    // 応答を受け取れなかっただけで、backend では保存済みの場合がある
    return {
      kind: 'failed',
      message: `通信に失敗し、${decision}の結果を受け取れませんでした。${decision}が完了している場合があります。`,
    };
  }
}
