import type { ErrorResponse } from './api/generated/model';
import type { SubmitOutcome } from './correction';

/**
 * 保存を要求し、結果を画面での扱いに分ける。
 * label は「シフトの公開」のような操作の名称、permission は操作に必要な権限。
 * outcomeOf は操作に固有の誤りを扱い、扱わない誤りには null を返す。
 */
export async function submit(
  label: string,
  permission: string,
  send: () => Promise<{ status: number; data: unknown }>,
  outcomeOf: (error: Partial<ErrorResponse>) => SubmitOutcome | null,
): Promise<SubmitOutcome> {
  try {
    const { status, data } = await send();
    if (status === 201 || status === 204) return { kind: 'submitted' };
    const error: Partial<ErrorResponse> = data ?? {};
    switch (error.code) {
      case 'UNAUTHENTICATED':
        return {
          kind: 'rejected',
          message: `ログインしていないため、${label}はできません。`,
        };
      case 'FORBIDDEN':
        return {
          kind: 'rejected',
          message: `${permission}が無いため、${label}はできません。`,
        };
      default:
        return (
          outcomeOf(error) ?? {
            kind: 'failed',
            message: `${label}の保存に失敗しました。`,
          }
        );
    }
  } catch {
    // 応答を受け取れなかっただけで、backend では保存済みの場合がある
    return {
      kind: 'failed',
      message: `通信に失敗し、結果を受け取れませんでした。${label}が完了している場合があります。`,
    };
  }
}
