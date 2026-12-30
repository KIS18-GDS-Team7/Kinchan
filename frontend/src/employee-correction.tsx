import { useEffect, useRef, useState, type SubmitEvent } from 'react';
import type { Punch, PunchType } from './api/generated/model';
import type { LoadResult } from './attendance';
import { dateInJapan, formatDateWithWeekday } from './calendar';
import {
  correctionError,
  fetchCorrectionTarget,
  nextPunchInput,
  PENDING_MESSAGE,
  submitCorrection,
  targetDateError,
  toPunch,
  toPunchInput,
  withSeconds,
  type CorrectionTarget,
  type PunchInput,
} from './correction';
import { Dialog } from './dialog';
import { SCREENS } from './navigation';
import { PUNCH_LABELS } from './punch';
import { PunchList } from './punch-list';

const PUNCH_TYPES: PunchType[] = [
  'CLOCK_IN',
  'BREAK_START',
  'BREAK_END',
  'CLOCK_OUT',
];

/** 入力を続けられないときと、送信・キャンセルの完了に表示する。 */
function Notice({ message }: { message: string }) {
  return (
    <section className="card">
      <p role="status">{message}</p>
      <ul className="plain-list">
        {['/emp/attendance', '/emp/corrections'].map((path) => (
          <li key={path}>
            <a href={`#${path}`}>{SCREENS[path]?.title}</a>
          </li>
        ))}
      </ul>
    </section>
  );
}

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

function CorrectionForm({
  date,
  punches,
  onFinish,
}: {
  date: string;
  punches: Punch[];
  /** 送信・キャンセルの完了と、送信できない理由を渡す。入力は破棄する。 */
  onFinish: (message: string) => void;
}) {
  const current = punches.map(toPunchInput);
  const [rows, setRows] = useState<Row[]>(() =>
    current.map((input, key) => ({ ...input, key })),
  );
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);

  const cancel = () => onFinish('勤怠修正申請をキャンセルしました。');

  function handleSubmit(event: SubmitEvent) {
    event.preventDefault();
    const nextError = correctionError(rows, reason, date, current);
    setError(nextError);
    setSendError(null);
    setConfirming(!nextError);
  }

  async function send() {
    setBusy(true);
    setSendError(null);
    const outcome = await submitCorrection(date, rows, reason);
    setBusy(false);
    switch (outcome.kind) {
      case 'submitted':
        onFinish('勤怠修正申請を送信しました。');
        break;
      case 'rejected':
        onFinish(outcome.message);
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
      <PunchRows rows={rows} onChange={setRows} />
      <label className="field">
        申請理由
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
        <button type="button" className="btn" onClick={cancel}>
          キャンセル
        </button>
        <button type="submit" className="btn btn-primary">
          内容を確認する
        </button>
      </div>
      {confirming && (
        <Dialog
          title="勤怠修正申請の送信確認"
          onClose={() => {
            if (!busy) setConfirming(false);
          }}
        >
          <dl className="definition-list">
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
            <dt>申請理由</dt>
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
              onClick={cancel}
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
              onClick={() => void send()}
            >
              送信する
            </button>
          </div>
        </Dialog>
      )}
    </form>
  );
}

interface EmployeeCorrectionProps {
  /** 対象日。URL で指定されていなければ空。 */
  date: string;
  hasOrganizationUnit: boolean;
}

/** 従業員の勤怠修正申請画面 (UC-306)。対象日ごとに描画し直す。 */
export function EmployeeCorrection({
  date,
  hasOrganizationUnit,
}: EmployeeCorrectionProps) {
  const [blocked] = useState(() =>
    hasOrganizationUnit
      ? targetDateError(date, dateInJapan(new Date()))
      : '所属が設定されていないため、勤怠修正を申請できません。',
  );
  const [target, setTarget] = useState<LoadResult<CorrectionTarget> | null>(
    null,
  );
  const [finished, setFinished] = useState<string | null>(null);

  useEffect(() => {
    if (blocked) return;
    let active = true;
    void fetchCorrectionTarget(date).then((result) => {
      if (active) setTarget(result);
    });
    return () => {
      active = false;
    };
  }, [blocked, date]);

  const message = blocked ?? finished;
  if (message) return <Notice message={message} />;
  if (!target) return <p className="card">読み込み中です。</p>;
  if (target.kind === 'failed') return <Notice message={target.message} />;
  if (target.value.hasPendingRequest) {
    return <Notice message={PENDING_MESSAGE} />;
  }
  return (
    <CorrectionForm
      date={date}
      punches={target.value.punches}
      onFinish={setFinished}
    />
  );
}
