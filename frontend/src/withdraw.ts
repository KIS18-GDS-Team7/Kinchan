import type { ErrorResponse } from './api/generated/model';

export type WithdrawOutcome =
  | { kind: 'withdrawn' }
  /** この申請は取り下げできない (UC-314 Alt-1、UC-316 Alt-1)。 */
  | { kind: 'rejected'; message: string }
  /** 保存に失敗した。確認に戻る (UC-314 Ex-2、UC-316 Ex-2)。 */
  | { kind: 'failed'; message: string };

/** 申請の取り下げを要求する。label は申請の種類の名称。 */
export async function withdraw(
  label: string,
  send: () => Promise<{ status: number; data: unknown }>,
): Promise<WithdrawOutcome> {
  try {
    const { status, data } = await send();
    if (status === 204) return { kind: 'withdrawn' };
    switch ((data as Partial<ErrorResponse> | undefined)?.code) {
      case 'NOT_PENDING':
        return {
          kind: 'rejected',
          message: `処理状態が「未処理」でないため、${label}を取り下げできません。`,
        };
      case 'NOT_FOUND':
        return {
          kind: 'rejected',
          message: `取り下げる${label}が見つかりません。`,
        };
      case 'ORGANIZATION_UNIT_NOT_SET':
        return {
          kind: 'rejected',
          message: `所属が設定されていないため、${label}を取り下げできません。`,
        };
      case 'UNAUTHENTICATED':
        return {
          kind: 'rejected',
          message: `ログインしていないため、${label}を取り下げできません。`,
        };
      default:
        return { kind: 'failed', message: '取り下げの保存に失敗しました。' };
    }
  } catch {
    // 応答を受け取れなかっただけで、backend では取り下げ済みの場合がある
    return {
      kind: 'failed',
      message:
        '通信に失敗し、取り下げの結果を受け取れませんでした。取り下げが完了している場合があります。',
    };
  }
}
