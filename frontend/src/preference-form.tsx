import { useEffect, useRef, useState, type SubmitEvent } from 'react';
import type { ShiftPreferencePeriod } from './api/generated/model';
import type { LoadResult } from './attendance';
import { formatDateWithWeekday } from './calendar';
import { Dialog } from './dialog';
import { formatShiftTime } from './punch';
import {
  applyBatch,
  batchError,
  fetchPreferences,
  initialInputs,
  isLocked,
  mergeInputs,
  planSave,
  PREFERENCE_STATUS_LABELS,
  preferenceDays,
  savePreferences,
  type PreferenceDay,
  type SaveMode,
  type SavePlan,
  type TimeInput,
} from './shift-preference';
import { targetPeriod } from './shifts';

const NO_DATES: ReadonlySet<string> = new Set();

function TimeFields({
  label,
  value,
  disabled,
  onChange,
}: {
  /** 読み上げで、どの入力欄かを区別するための名称。 */
  label: string;
  value: TimeInput;
  disabled?: boolean;
  onChange: (value: TimeInput) => void;
}) {
  return (
    <>
      <label className="field">
        開始
        <input
          type="time"
          aria-label={`${label}の開始時刻`}
          disabled={disabled}
          value={value.start}
          onChange={(event) =>
            onChange({ ...value, start: event.target.value })
          }
        />
      </label>
      <label className="field">
        終了
        <input
          type="time"
          aria-label={`${label}の終了時刻`}
          disabled={disabled}
          value={value.end}
          onChange={(event) => onChange({ ...value, end: event.target.value })}
        />
      </label>
    </>
  );
}

function EntryForm({
  target,
  initialDays,
  onFinish,
}: {
  target: ShiftPreferencePeriod;
  initialDays: PreferenceDay[];
  onFinish: (message: string) => void;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const [days, setDays] = useState(initialDays);
  const [inputs, setInputs] = useState(() => initialInputs(initialDays));
  const [batch, setBatch] = useState<TimeInput>({ start: '', end: '' });
  const [selected, setSelected] = useState(NO_DATES);
  const [batchMessage, setBatchMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<{
    mode: SaveMode;
    plan: Extract<SavePlan, { kind: 'ready' }>;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const cancel = () => onFinish('シフト希望の送信をキャンセルしました。');

  function confirm(mode: SaveMode) {
    // 「09:--」のような途中までの入力は値が空になり、希望を出さない日と区別できない
    const incomplete = formRef.current?.querySelector<HTMLInputElement>(
      '.preference-days input:invalid',
    );
    if (incomplete) {
      setError('時刻が途中まで入力されている日があります。');
      incomplete.focus();
      return;
    }
    const plan = planSave(days, inputs, mode);
    setError(plan.kind === 'invalid' ? plan.message : null);
    setSaveError(null);
    if (plan.kind === 'ready') setConfirming({ mode, plan });
  }

  function apply() {
    const message = batchError(batch, selected);
    setBatchMessage(message);
    if (message) return;
    setInputs(applyBatch(inputs, selected, batch));
    setSelected(NO_DATES);
  }

  async function reload(message: string) {
    const period = targetPeriod(target);
    const result = await fetchPreferences(period);
    if (result.kind === 'loaded') {
      const next = preferenceDays(period, result.value);
      setDays(next);
      setInputs(mergeInputs(days, inputs, next));
      setSelected(NO_DATES);
      setError(message);
    } else {
      setError(result.message);
    }
  }

  async function save() {
    if (!confirming) return;
    const { mode, plan } = confirming;
    setBusy(true);
    setSaveError(null);
    const outcome = await savePreferences(target.id, mode, plan.changes);
    if (outcome.kind === 'stale') await reload(outcome.message);
    setBusy(false);
    switch (outcome.kind) {
      case 'saved':
        onFinish(
          mode === 'DRAFT'
            ? 'シフト希望を下書きで保存しました。'
            : 'シフト希望を送信しました。',
        );
        break;
      case 'rejected':
        onFinish(outcome.message);
        break;
      case 'invalid':
        setError(outcome.message);
        setConfirming(null);
        break;
      case 'stale':
        setConfirming(null);
        break;
      case 'failed':
        setSaveError(outcome.message);
    }
  }

  return (
    <form
      ref={formRef}
      className="stack"
      noValidate
      onSubmit={(event: SubmitEvent) => {
        event.preventDefault();
        confirm('PENDING');
      }}
    >
      <section className="card batch-form">
        <h2>まとめて入力する</h2>
        <TimeFields
          label="まとめて入力する日"
          value={batch}
          onChange={setBatch}
        />
        <button type="button" className="btn" onClick={apply}>
          選択した日に適用する
        </button>
        <p className="form-error" role="alert">
          {batchMessage}
        </p>
      </section>
      <section className="card">
        <p>
          希望を出す日の時刻を入力してください。終了が開始より前の場合は、翌日の時刻です。
          {days.some(isLocked) && '「承認済」「却下」の日は変更できません。'}
        </p>
        <ul className="plain-list preference-days">
          {days.map((day) => {
            const label = formatDateWithWeekday(day.date);
            const locked = isLocked(day);
            return (
              <li key={day.date}>
                <label className="preference-date">
                  <input
                    type="checkbox"
                    disabled={locked}
                    checked={selected.has(day.date)}
                    onChange={(event) => {
                      const next = new Set(selected);
                      if (event.target.checked) next.add(day.date);
                      else next.delete(day.date);
                      setSelected(next);
                    }}
                  />
                  {label}
                </label>
                <span className="preference-status">
                  {day.existing &&
                    PREFERENCE_STATUS_LABELS[day.existing.status]}
                </span>
                <TimeFields
                  label={label}
                  value={inputs[day.date] ?? { start: '', end: '' }}
                  disabled={locked}
                  onChange={(value) =>
                    setInputs({ ...inputs, [day.date]: value })
                  }
                />
              </li>
            );
          })}
        </ul>
        <p className="form-error" role="alert">
          {error}
        </p>
        <div className="dialog-actions">
          <button type="button" className="btn" onClick={cancel}>
            キャンセル
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => confirm('DRAFT')}
          >
            下書きの確認へ
          </button>
          <button type="submit" className="btn btn-primary">
            内容を確認する
          </button>
        </div>
      </section>
      {confirming && (
        <Dialog
          title={
            confirming.mode === 'DRAFT'
              ? 'シフト希望の下書き確認'
              : 'シフト希望の送信確認'
          }
          onClose={() => {
            if (!busy) setConfirming(null);
          }}
        >
          <p>新しく入力した日と、変更した日を保存します。</p>
          <dl className="definition-list">
            {confirming.plan.changes.map(({ date, start, end }) => (
              <div key={date} className="definition-row">
                <dt>{formatDateWithWeekday(date)}</dt>
                <dd>{formatShiftTime({ start_time: start, end_time: end })}</dd>
              </div>
            ))}
          </dl>
          {confirming.plan.clearedDrafts.length > 0 && (
            <p>
              時刻を消した次の日は、元の下書きが残ります：
              {confirming.plan.clearedDrafts
                .map(formatDateWithWeekday)
                .join('、')}
            </p>
          )}
          <p className="form-error" role="alert">
            {saveError}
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
              onClick={() => setConfirming(null)}
            >
              入力に戻る
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy}
              onClick={() => void save()}
            >
              {confirming.mode === 'DRAFT' ? '下書きで保存する' : '送信する'}
            </button>
          </div>
        </Dialog>
      )}
    </form>
  );
}

/** 対象期間のシフト希望の入力 (UC-307)。対象期間ごとに描画し直す。 */
export function PreferenceForm({
  target,
  onFinish,
}: {
  target: ShiftPreferencePeriod;
  onFinish: (message: string) => void;
}) {
  const { from, to } = targetPeriod(target);
  const [days, setDays] = useState<LoadResult<PreferenceDay[]> | null>(null);

  useEffect(() => {
    let active = true;
    void fetchPreferences({ from, to }).then((result) => {
      if (!active) return;
      setDays(
        result.kind === 'loaded'
          ? {
              kind: 'loaded',
              value: preferenceDays({ from, to }, result.value),
            }
          : result,
      );
    });
    return () => {
      active = false;
    };
  }, [from, to]);

  if (!days) return <p className="card">読み込み中です。</p>;
  if (days.kind === 'failed') return <p className="card">{days.message}</p>;
  return (
    <EntryForm target={target} initialDays={days.value} onFinish={onFinish} />
  );
}
