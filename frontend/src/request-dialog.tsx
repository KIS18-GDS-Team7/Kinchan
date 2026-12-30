import { useState, type ReactNode } from 'react';
import type { ShiftPreferenceStatus } from './api/generated/model';
import type { LoadResult } from './attendance';
import { Dialog } from './dialog';
import type { WithdrawOutcome } from './withdraw';

interface RequestDialogProps {
  /** 申請の種類の名称。 */
  label: string;
  /** 詳細に表示する内容。取得中は null。「下書き」はシフト希望だけにある。 */
  detail: LoadResult<{
    status: ShiftPreferenceStatus;
    summary: ReactNode;
  }> | null;
  withdraw: () => Promise<WithdrawOutcome>;
  /** 申請の変更を要求する。変更できない種類の申請では渡さない。 */
  onChange?: () => void;
  onClose: () => void;
  /** 一覧を取得し直す。message は一覧に表示する結果。 */
  onFinish: (message: string | null) => void;
}

/** 自分の申請の詳細と、取り下げの確認。 */
export function RequestDialog({
  label,
  detail,
  withdraw,
  onChange,
  onClose,
  onFinish,
}: RequestDialogProps) {
  const [withdrawing, setWithdrawing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send() {
    setBusy(true);
    setError(null);
    const outcome = await withdraw();
    setBusy(false);
    if (outcome.kind === 'failed') setError(outcome.message);
    else {
      onFinish(
        outcome.kind === 'withdrawn' ? '取り下げました。' : outcome.message,
      );
    }
  }

  if (withdrawing && detail?.kind === 'loaded') {
    // 失敗の後は取り下げ済みの場合があるため、キャンセルの完了を表示しない
    const cancel = () => {
      if (!busy) onFinish(error ? null : '取り下げをキャンセルしました。');
    };
    return (
      <Dialog key="withdraw" title={`${label}の取り下げ確認`} onClose={cancel}>
        {detail.value.summary}
        <p className="form-error" role="alert">
          {error}
        </p>
        <div className="dialog-actions">
          <button
            type="button"
            className="btn"
            disabled={busy}
            onClick={cancel}
          >
            キャンセル
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy}
            onClick={() => void send()}
          >
            取り下げる
          </button>
        </div>
      </Dialog>
    );
  }
  return (
    <Dialog key="detail" title={`${label}の詳細`} onClose={onClose}>
      {detail === null && <p>読み込み中です。</p>}
      {detail?.kind === 'failed' && <p>{detail.message}</p>}
      {detail?.kind === 'loaded' && detail.value.summary}
      <div className="dialog-actions">
        <button type="button" className="btn" onClick={onClose}>
          閉じる
        </button>
        {detail?.kind === 'loaded' && detail.value.status === 'PENDING' && (
          <>
            <button
              type="button"
              className="btn"
              onClick={() => setWithdrawing(true)}
            >
              取り下げる
            </button>
            {onChange && (
              <button
                type="button"
                className="btn btn-primary"
                onClick={onChange}
              >
                申請を変更する
              </button>
            )}
          </>
        )}
      </div>
    </Dialog>
  );
}
