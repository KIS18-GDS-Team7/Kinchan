import { useRef, useState, type ReactNode, type SubmitEvent } from 'react';
import type { Punch, PunchType } from './api/generated/model';
import { formatDateWithWeekday } from './calendar';
import {
  correctionError,
  nextPunchInput,
  toPunch,
  toPunchInput,
  withSeconds,
  type PunchInput,
  type SubmitOutcome,
} from './correction';
import { Dialog } from './dialog';
import { PUNCH_LABELS } from './punch';
import { PunchList } from './punch-list';

const PUNCH_TYPES: PunchType[] = [
  'CLOCK_IN',
  'BREAK_START',
  'BREAK_END',
  'CLOCK_OUT',
];

type Row = PunchInput & { key: number };

function PunchRows({
  rows,
  onChange,
}: {
  rows: Row[];
  onChange: (rows: Row[]) => void;
}) {
  const nextKey = useRef(rows.length);

  const update = (key: number, change: Partial<PunchInput>) =>
    onChange(
      rows.map((row) => (row.key === key ? { ...row, ...change } : row)),
    );

  return (
    <fieldset className="punch-rows">
      <legend>修正後の打刻</legend>
      {rows.length === 0 && <p>打刻はありません。</p>}
      {rows.map((row, index) => (
        <div
          key={row.key}
          className="punch-row"
          role="group"
          aria-label={`${index + 1}番目の打刻`}
        >
          <label className="field">
            種類
            <select
              value={row.type}
              onChange={(event) =>
                update(row.key, { type: event.target.value as PunchType })
              }
            >
              {PUNCH_TYPES.map((type) => (
                <option key={type} value={type}>
                  {PUNCH_LABELS[type]}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            打刻日時
            <input
              type="datetime-local"
              step={1}
              value={row.at}
              onChange={(event) =>
                update(row.key, { at: withSeconds(event.target.value) })
              }
            />
          </label>
          <button
            type="button"
            className="btn"
            onClick={() => onChange(rows.filter(({ key }) => key !== row.key))}
          >
            行を削除
          </button>
        </div>
      ))}
      <button
        type="button"
        className="btn"
        onClick={() =>
          onChange([
            ...rows,
            { ...nextPunchInput(rows), key: nextKey.current++ },
          ])
        }
      >
        打刻を追加する
      </button>
    </fieldset>
  );
}

interface CorrectionFormProps {
  date: string;
  /** 対象日の現在の打刻。 */
  punches: Punch[];
  /** 入力の初期値。省略すると、現在の打刻と空の理由にする。 */
  initial?: { punches: Punch[]; reason: string } | null;
  /** 対象日の前に表示する項目 (dt と dd)。 */
  target?: ReactNode;
  /** 理由の項目名。 */
  reasonLabel: string;
  confirmTitle: string;
  /** 確認で送信するボタンの名称。 */
  sendLabel: string;
  send: (inputs: PunchInput[], reason: string) => Promise<SubmitOutcome>;
  onSent: () => void;
  onCancel: () => void;
  /** 送信できない理由を渡す。入力は破棄する。 */
  onReject: (message: string) => void;
  /** 現在の打刻と入力欄の間に表示する内容。 */
  children?: ReactNode;
}

/** 修正後の打刻と理由を入力し、確認の後に送信するフォーム。 */
export function CorrectionForm({
  date,
  punches,
  initial,
  target,
  reasonLabel,
  confirmTitle,
  sendLabel,
  send,
  onSent,
  onCancel,
  onReject,
  children,
}: CorrectionFormProps) {
  const current = punches.map(toPunchInput);
  const [rows, setRows] = useState<Row[]>(() =>
    (initial?.punches.map(toPunchInput) ?? current).map((input, key) => ({
      ...input,
      key,
    })),
  );
  const [reason, setReason] = useState(initial?.reason ?? '');
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);

  function handleSubmit(event: SubmitEvent) {
    event.preventDefault();
    const nextError = correctionError(rows, reason, date, current, reasonLabel);
    setError(nextError);
    setSendError(null);
    setConfirming(!nextError);
  }

  async function handleSend() {
    setBusy(true);
    setSendError(null);
    const outcome = await send(rows, reason);
    setBusy(false);
    switch (outcome.kind) {
      case 'submitted':
        onSent();
        break;
      case 'rejected':
        onReject(outcome.message);
        break;
      case 'invalid':
        setConfirming(false);
        setError(outcome.message);
        break;
      case 'failed':
        setSendError(outcome.message);
    }
  }

  return (
    <form className="card stack" noValidate onSubmit={handleSubmit}>
      <dl className="definition-list">
        {target}
        <dt>対象日</dt>
        <dd>{formatDateWithWeekday(date)}</dd>
        <dt>現在の打刻</dt>
        <dd>
          {punches.length > 0 ? (
            <PunchList punches={punches} date={date} />
          ) : (
            '打刻はありません。'
          )}
        </dd>
      </dl>
      {children}
      <PunchRows rows={rows} onChange={setRows} />
      <label className="field">
        {reasonLabel}
        <textarea
          rows={3}
          required
          value={reason}
          onChange={(event) => setReason(event.target.value)}
        />
      </label>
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
      {confirming && (
        <Dialog
          title={confirmTitle}
          onClose={() => {
            if (!busy) setConfirming(false);
          }}
        >
          <dl className="definition-list">
            {target}
            <dt>対象日</dt>
            <dd>{formatDateWithWeekday(date)}</dd>
            <dt>現在の打刻</dt>
            <dd>
              <PunchList punches={punches} date={date} />
            </dd>
            <dt>修正後の打刻</dt>
            <dd>
              <PunchList punches={rows.map(toPunch)} date={date} />
            </dd>
            <dt>{reasonLabel}</dt>
            <dd className="multiline">{reason.trim()}</dd>
          </dl>
          <p className="form-error" role="alert">
            {sendError}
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
            <button
              type="button"
              className="btn"
              disabled={busy}
              onClick={() => setConfirming(false)}
            >
              入力に戻る
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy}
              onClick={() => void handleSend()}
            >
              {sendLabel}
            </button>
          </div>
        </Dialog>
      )}
    </form>
  );
}
