import { useState, type SubmitEvent } from 'react';
import type { OrganizationUnit } from './api/generated/model';
import { formatPeriod } from './calendar';
import { Dialog } from './dialog';
import { fetchUnitPeriods } from './roster';
import {
  formatAcceptance,
  periodInputError,
  periodOverlapError,
  registerPeriod,
  type PeriodInput,
} from './shift-periods';

/** 登録した対象期間。 */
export interface RegisteredPeriod {
  unitId: number;
  from: string;
}

/** シフト希望期間登録ダイアログ (UC-215)。 */
export function PeriodRegistrationDialog({
  units,
  initialUnitId,
  onFinish,
}: {
  units: OrganizationUnit[];
  initialUnitId: number;
  /** 結果を渡す。登録した場合は、登録した対象期間も渡す。 */
  onFinish: (message: string, registered?: RegisteredPeriod) => void;
}) {
  const [unitId, setUnitId] = useState(initialUnitId);
  const [input, setInput] = useState<PeriodInput>({
    target: { from: '', to: '' },
    acceptanceStart: '',
    acceptanceEnd: '',
  });
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cancel = () => {
    if (!busy) onFinish('対象期間と受付期間の登録をキャンセルしました。');
  };

  async function confirm() {
    const inputError = periodInputError(input);
    setError(inputError);
    if (inputError) return;
    setBusy(true);
    const registered = await fetchUnitPeriods(unitId);
    setBusy(false);
    const message =
      registered.kind === 'loaded'
        ? periodOverlapError(input.target, registered.value)
        : registered.message;
    setError(message);
    setConfirming(message === null);
  }

  async function register() {
    setBusy(true);
    setError(null);
    const outcome = await registerPeriod(unitId, input);
    setBusy(false);
    switch (outcome.kind) {
      case 'submitted':
        onFinish('対象期間と受付期間を登録しました。', {
          unitId,
          from: input.target.from,
        });
        break;
      case 'rejected':
        onFinish(outcome.message);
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
      <Dialog
        key="confirm"
        title="対象期間・受付期間の登録確認"
        onClose={() => {
          if (!busy) setConfirming(false);
        }}
      >
        <dl className="definition-list">
          <dt>管理先</dt>
          <dd>{units.find(({ id }) => id === unitId)?.name}</dd>
          <dt>対象期間</dt>
          <dd>{formatPeriod(input.target)}</dd>
          <dt>受付期間</dt>
          <dd>{formatAcceptance(input)}</dd>
        </dl>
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
            className="btn"
            disabled={busy}
            onClick={() => {
              setError(null);
              setConfirming(false);
            }}
          >
            入力に戻る
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy}
            onClick={() => void register()}
          >
            登録する
          </button>
        </div>
      </Dialog>
    );
  }
  return (
    <Dialog key="input" title="対象期間・受付期間を登録する" onClose={cancel}>
      <form
        noValidate
        onSubmit={(event: SubmitEvent) => {
          event.preventDefault();
          void confirm();
        }}
      >
        <label className="field">
          管理先
          <select
            required
            disabled={busy}
            value={unitId}
            onChange={(event) => setUnitId(Number(event.target.value))}
          >
            {units.map((unit) => (
              <option key={unit.id} value={unit.id}>
                {unit.name}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          対象期間の開始日
          <input
            type="date"
            required
            disabled={busy}
            value={input.target.from}
            onChange={(event) =>
              setInput({
                ...input,
                target: { ...input.target, from: event.target.value },
              })
            }
          />
        </label>
        <label className="field">
          対象期間の終了日
          <input
            type="date"
            required
            disabled={busy}
            value={input.target.to}
            onChange={(event) =>
              setInput({
                ...input,
                target: { ...input.target, to: event.target.value },
              })
            }
          />
        </label>
        <label className="field">
          受付開始日時
          <input
            type="datetime-local"
            required
            disabled={busy}
            value={input.acceptanceStart}
            onChange={(event) =>
              setInput({ ...input, acceptanceStart: event.target.value })
            }
          />
        </label>
        <label className="field">
          受付終了日時
          <input
            type="datetime-local"
            required
            disabled={busy}
            value={input.acceptanceEnd}
            onChange={(event) =>
              setInput({ ...input, acceptanceEnd: event.target.value })
            }
          />
        </label>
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
          <button type="submit" className="btn btn-primary" disabled={busy}>
            内容を確認する
          </button>
        </div>
      </form>
    </Dialog>
  );
}
