import { useState, type SubmitEvent } from 'react';
import type { ManagedUser, Shift } from './api/generated/model';
import { dateInJapan, type Period } from './calendar';
import { Dialog } from './dialog';
import { formatManagedShift } from './managed-shifts';
import { fetchOverlapMessage, saveShift, shiftInputError } from './roster';
import { formatShift } from './shift-change';

interface ShiftFormProps {
  /** 対象にできる従業員。 */
  users: ManagedUser[];
  /** 変更するシフト。登録なら null。 */
  before: Shift | null;
  /** 登録するときの、最初の勤務日。 */
  workDate: string;
  /** 管理先に登録された対象期間。 */
  periods: Period[];
  /** 結果を渡す。保存した場合は、保存したシフトの勤務日も渡す。 */
  onFinish: (message: string, savedDate?: string) => void;
}

/** シフト作成ダイアログ (UC-201・UC-202)。 */
export function ShiftFormDialog({
  users,
  before,
  workDate,
  periods,
  onFinish,
}: ShiftFormProps) {
  const [today] = useState(() => dateInJapan(new Date()));
  const [userId, setUserId] = useState<number | null>(before?.user.id ?? null);
  const [input, setInput] = useState({
    work_date: before?.work_date ?? workDate,
    start_time: before?.start_time.slice(0, 5) ?? '',
    end_time: before?.end_time.slice(0, 5) ?? '',
  });
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const action = before ? '変更' : '登録';
  const userName =
    before?.user.name ?? users.find(({ id }) => id === userId)?.name;
  const cancel = () => {
    if (!busy) onFinish(`シフトの${action}をキャンセルしました。`);
  };

  async function confirm() {
    if (userId === null) {
      setError('従業員を選択してください。');
      return;
    }
    const inputError = shiftInputError(input, before, periods, today);
    setError(inputError);
    if (inputError) return;
    setBusy(true);
    const overlap = await fetchOverlapMessage(
      userId,
      input,
      before?.id ?? null,
    );
    setBusy(false);
    const message = overlap.kind === 'loaded' ? overlap.value : overlap.message;
    setError(message);
    setConfirming(message === null);
  }

  async function save() {
    if (userId === null) return;
    setBusy(true);
    setError(null);
    const outcome = await saveShift(userId, input, before?.id ?? null);
    setBusy(false);
    switch (outcome.kind) {
      case 'submitted':
        onFinish(
          before ? 'シフトを変更しました。' : 'シフトを下書きで登録しました。',
          input.work_date,
        );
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
        title={`シフトの${action}確認`}
        onClose={() => {
          if (!busy) setConfirming(false);
        }}
      >
        <dl className="definition-list">
          <dt>従業員</dt>
          <dd>{userName}</dd>
          {before && (
            <>
              <dt>変更前のシフト</dt>
              <dd>{formatManagedShift(before)}</dd>
            </>
          )}
          <dt>{before ? '変更後のシフト' : '登録するシフト'}</dt>
          <dd>{formatShift(input)}</dd>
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
            onClick={() => void save()}
          >
            {action}する
          </button>
        </div>
      </Dialog>
    );
  }
  return (
    <Dialog
      key="input"
      title={before ? 'シフトを変更する' : 'シフトを登録する'}
      onClose={cancel}
    >
      <form
        noValidate
        onSubmit={(event: SubmitEvent) => {
          event.preventDefault();
          void confirm();
        }}
      >
        {before ? (
          <dl className="definition-list">
            <dt>従業員</dt>
            <dd>{userName}</dd>
            <dt>変更前のシフト</dt>
            <dd>{formatManagedShift(before)}</dd>
          </dl>
        ) : (
          <label className="field">
            従業員
            <select
              required
              disabled={busy}
              value={userId ?? ''}
              onChange={(event) => setUserId(Number(event.target.value))}
            >
              <option value="" disabled>
                選択してください
              </option>
              {users.map((user) => (
                <option key={user.id} value={user.id}>
                  {user.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="field">
          勤務日
          <input
            type="date"
            required
            min={today}
            disabled={busy}
            value={input.work_date}
            onChange={(event) =>
              setInput({ ...input, work_date: event.target.value })
            }
          />
        </label>
        <label className="field">
          開始時刻
          <input
            type="time"
            required
            disabled={busy}
            value={input.start_time}
            onChange={(event) =>
              setInput({ ...input, start_time: event.target.value })
            }
          />
        </label>
        <label className="field">
          終了時刻
          <input
            type="time"
            required
            disabled={busy}
            value={input.end_time}
            onChange={(event) =>
              setInput({ ...input, end_time: event.target.value })
            }
          />
        </label>
        <p>終了時刻が開始時刻より前なら、翌日の時刻として扱います。</p>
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
