import { useState, type ReactNode } from 'react';
import type { LoadResult } from './attendance';
import {
  insertTemplate,
  REASON_REQUIRED_MESSAGE,
  REJECTION_TEMPLATES,
  type Decision,
  type DecisionOutcome,
} from './decision';
import { Dialog } from './dialog';

interface DecisionDialogProps {
  /** 申請の種類の名称。 */
  label: string;
  /** 取得中は null。 */
  detail: LoadResult<{
    pending: boolean;
    /** 勤怠管理者自身の申請か (UC-208 Alt-3、UC-209 Alt-3)。 */
    own: boolean;
    /** 詳細に表示する内容。 */
    summary: ReactNode;
    /** 承認・却下の確認に表示する内容。 */
    preview: ReactNode;
  }> | null;
  approve: () => Promise<DecisionOutcome>;
  reject: (reason: string) => Promise<DecisionOutcome>;
  onClose: () => void;
  /** 一覧を取得し直す。message は一覧に表示する結果。 */
  onFinish: (message: string | null) => void;
}

/** 管理先の従業員の申請の詳細と、承認・却下の確認。 */
export function DecisionDialog({
  label,
  detail,
  approve,
  reject,
  onClose,
  onFinish,
}: DecisionDialogProps) {
  const [step, setStep] = useState<'detail' | 'approve' | 'reason' | 'reject'>(
    'detail',
  );
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // 保存に失敗した後は承認・却下済みの場合があるため、キャンセルの完了を表示しない
  const [uncertain, setUncertain] = useState(false);

  function move(next: typeof step) {
    setError(null);
    setStep(next);
  }

  async function send(
    decision: Decision,
    request: () => Promise<DecisionOutcome>,
  ) {
    setBusy(true);
    setError(null);
    const outcome = await request();
    setBusy(false);
    switch (outcome.kind) {
      case 'done':
        onFinish(`${decision}しました。`);
        break;
      case 'rejected':
        onFinish(outcome.message);
        break;
      case 'invalid':
        setStep('reason');
        setError(outcome.message);
        break;
      case 'failed':
        setUncertain(true);
        setError(outcome.message);
    }
  }

  if (step === 'detail' || detail?.kind !== 'loaded') {
    return (
      <Dialog key="detail" title={`${label}の詳細`} onClose={onClose}>
        {detail === null && <p>読み込み中です。</p>}
        {detail?.kind === 'failed' && <p>{detail.message}</p>}
        {detail?.kind === 'loaded' && detail.value.summary}
        <div className="dialog-actions">
          <button type="button" className="btn" onClick={onClose}>
            閉じる
          </button>
          {detail?.kind === 'loaded' && detail.value.pending && (
            <>
              <button
                type="button"
                className="btn"
                onClick={() => move('reason')}
              >
                却下する
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => move('approve')}
              >
                承認する
              </button>
            </>
          )}
        </div>
      </Dialog>
    );
  }

  const decision: Decision = step === 'approve' ? '承認' : '却下';
  const cancel = () => {
    if (busy) return;
    onFinish(uncertain ? null : `${decision}をキャンセルしました。`);
  };
  const content = (
    <>
      {detail.value.own && <p>対象は自分自身の{label}です。</p>}
      {detail.value.preview}
    </>
  );
  const errorArea = (
    <p className="form-error" role="alert">
      {error}
    </p>
  );
  const cancelButton = (
    <button type="button" className="btn" disabled={busy} onClick={cancel}>
      キャンセル
    </button>
  );

  if (step === 'reason') {
    return (
      <Dialog key="reason" title={`${label}を却下する`} onClose={cancel}>
        {content}
        <form
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            if (reason.trim()) move('reject');
            else setError(REASON_REQUIRED_MESSAGE);
          }}
        >
          <label className="field">
            定型文
            <select
              value=""
              onChange={(event) =>
                setReason(insertTemplate(reason, event.target.value))
              }
            >
              <option value="" disabled>
                定型文を選んで挿入
              </option>
              {REJECTION_TEMPLATES.map((template) => (
                <option key={template} value={template}>
                  {template}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            却下理由
            <textarea
              rows={3}
              required
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
          </label>
          {errorArea}
          <div className="dialog-actions">
            {cancelButton}
            <button type="submit" className="btn btn-primary">
              内容を確認する
            </button>
          </div>
        </form>
      </Dialog>
    );
  }
  return (
    <Dialog
      key={step}
      title={`${label}の${decision}確認`}
      onClose={step === 'approve' ? cancel : () => !busy && move('reason')}
    >
      {content}
      {step === 'reject' && (
        <dl className="definition-list">
          <dt>却下理由</dt>
          <dd className="multiline">{reason.trim()}</dd>
        </dl>
      )}
      {errorArea}
      <div className="dialog-actions">
        {cancelButton}
        {step === 'reject' && (
          <button
            type="button"
            className="btn"
            disabled={busy}
            onClick={() => move('reason')}
          >
            入力に戻る
          </button>
        )}
        <button
          type="button"
          className="btn btn-primary"
          disabled={busy}
          onClick={() =>
            void send(
              decision,
              step === 'approve' ? approve : () => reject(reason),
            )
          }
        >
          {decision}する
        </button>
      </div>
    </Dialog>
  );
}
