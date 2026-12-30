import { useState } from 'react';
import type { Shift } from './api/generated/model';
import { formatPeriod, type Period } from './calendar';
import { Dialog } from './dialog';
import { formatShift } from './shift-change';
import { publishPeriod } from './shift-periods';

/** シフトの公開の確認 (UC-216)。 */
export function PublishDialog({
  periodId,
  period,
  unitName,
  drafts,
  onFinish,
}: {
  periodId: number;
  period: Period;
  unitName: string;
  drafts: Shift[];
  onFinish: (message: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cancel = () => {
    if (!busy) onFinish('シフトの公開をキャンセルしました。');
  };

  async function publish() {
    setBusy(true);
    setError(null);
    const outcome = await publishPeriod(periodId);
    setBusy(false);
    if (outcome.kind === 'submitted') {
      onFinish('対象期間の下書きのシフトを公開しました。');
    } else if (outcome.kind === 'rejected') onFinish(outcome.message);
    else setError(outcome.message);
  }

  return (
    <Dialog title="シフトの公開確認" onClose={cancel}>
      <dl className="definition-list">
        <dt>管理先</dt>
        <dd>{unitName}</dd>
        <dt>対象期間</dt>
        <dd>{formatPeriod(period)}</dd>
      </dl>
      <h3>公開するシフト（{drafts.length} 件）</h3>
      <ul className="plain-list history-list">
        {drafts.map((shift) => (
          <li key={shift.id}>
            {shift.user.name}：{formatShift(shift)}
          </li>
        ))}
      </ul>
      <p>
        この表示の後に登録または変更された下書きのシフトも、あわせて公開します。
      </p>
      <p className="form-error" role="alert">
        {error}
      </p>
      <div className="dialog-actions">
        <button type="button" className="btn" disabled={busy} onClick={cancel}>
          キャンセル
        </button>
        <button
          type="button"
          className="btn btn-primary"
          disabled={busy}
          onClick={() => void publish()}
        >
          公開する
        </button>
      </div>
    </Dialog>
  );
}
