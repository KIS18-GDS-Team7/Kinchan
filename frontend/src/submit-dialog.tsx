import { useState, type ReactNode, type SubmitEvent } from 'react';
import type { SubmitOutcome } from './correction';
import { Dialog } from './dialog';

interface SubmitDialogProps {
  title: string;
  confirmTitle: string;
  /** 保存するボタンの名称。 */
  sendLabel: string;
  /** 入力欄。入力した値は呼び出し側で持つ。 */
  children: ReactNode;
  /** 確認に表示する内容。 */
  summary: ReactNode;
  /** 入力の誤りを返す。誤りが無ければ null。 */
  check: () => string | null;
  send: () => Promise<SubmitOutcome>;
  onSubmitted: () => void;
  onCancel: () => void;
  /** この操作はできないことを渡す。 */
  onReject: (message: string) => void;
}

/** 内容を入力し、確認してから保存するダイアログ。 */
export function SubmitDialog({
  title,
  confirmTitle,
  sendLabel,
  children,
  summary,
  check,
  send,
  onSubmitted,
  onCancel,
  onReject,
}: SubmitDialogProps) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const back = () => {
    if (busy) return;
    setError(null);
    setConfirming(false);
  };

  async function submit() {
    setBusy(true);
    setError(null);
    const outcome = await send();
    setBusy(false);
    switch (outcome.kind) {
      case 'submitted':
        onSubmitted();
        break;
      case 'rejected':
        onReject(outcome.message);
        break;
      case 'invalid':
        setConfirming(false);
        setError(outcome.message);
        break;
      case 'failed':
        setError(outcome.message);
    }
  }

  if (confirming) {
    return (
      <Dialog key="confirm" title={confirmTitle} onClose={back}>
        {summary}
        <p className="form-error" role="alert">
          {error}
        </p>
        <div className="dialog-actions">
          <button
            type="button"
            className="btn"
            disabled={busy}
            onClick={onCancel}
          >
            キャンセル
          </button>
          <button type="button" className="btn" disabled={busy} onClick={back}>
            入力に戻る
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy}
            onClick={() => void submit()}
          >
            {sendLabel}
          </button>
        </div>
      </Dialog>
    );
  }
  return (
    <Dialog key="input" title={title} onClose={onCancel}>
      <form
        noValidate
        onSubmit={(event: SubmitEvent) => {
          event.preventDefault();
          const message = check();
          setError(message);
          setConfirming(message === null);
        }}
      >
        {children}
        <p className="form-error" role="alert">
          {error}
        </p>
        <div className="dialog-actions">
          <button type="button" className="btn" onClick={onCancel}>
            キャンセル
          </button>
          <button type="submit" className="btn btn-primary">
            内容を確認する
          </button>
        </div>
      </form>
    </Dialog>
  );
}
