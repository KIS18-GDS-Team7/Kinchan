import { useEffect, useState, type SubmitEvent } from 'react';
import type { OrganizationUnit, Shift } from './api/generated/model';
import { REQUEST_STATUS_LABELS, type LoadResult } from './attendance';
import { dateInJapan, formatDateTime, formatDateWithWeekday } from './calendar';
import { Dialog } from './dialog';
import { FilterForm } from './filter-form';
import { RequestDialog } from './request-dialog';
import { NO_FILTER, type RequestFilter } from './request-filter';
import {
  fetchOverlappingShifts,
  fetchShiftChange,
  fetchShiftChanges,
  fetchShiftChangeTarget,
  formatShift,
  shiftChangeError,
  submitShiftChange,
  withdrawShiftChange,
  type ShiftChange,
  type ShiftChangeTarget,
  type ShiftTimes,
} from './shift-change';

const LIST_PATH = '/emp/shift-change';

function afterShift({ request }: ShiftChange): ShiftTimes {
  return {
    work_date: request.new_work_date,
    start_time: request.new_start_time,
    end_time: request.new_end_time,
  };
}

function beforeText({ before }: ShiftChange): string {
  return before ? formatShift(before) : '取得できませんでした。';
}

function ChangeForm({
  target,
  onFinish,
}: {
  target: ShiftChangeTarget;
  onFinish: (message: string) => void;
}) {
  const { shift } = target;
  const today = dateInJapan(new Date());
  const [after, setAfter] = useState<ShiftTimes>({
    work_date: shift.work_date,
    // API の時刻の書式は TBD なので、秒が付いていても分までにする
    start_time: shift.start_time.slice(0, 5),
    end_time: shift.end_time.slice(0, 5),
  });
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  // 送信の確認を表示している間だけ、重複するシフトを持つ
  const [overlapping, setOverlapping] = useState<Shift[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);

  const cancel = () => onFinish('シフト日時変更申請をキャンセルしました。');

  async function confirm() {
    const inputError = shiftChangeError(after, reason, target, today);
    setError(inputError);
    if (inputError) return;
    setBusy(true);
    const result = await fetchOverlappingShifts(after, shift.id);
    setBusy(false);
    setSendError(null);
    if (result.kind === 'loaded') setOverlapping(result.value);
    else setError(result.message);
  }

  async function send() {
    setBusy(true);
    setSendError(null);
    const outcome = await submitShiftChange(shift.id, after, reason);
    setBusy(false);
    switch (outcome.kind) {
      case 'submitted':
        onFinish('シフト日時変更申請を送信しました。');
        break;
      case 'rejected':
        onFinish(outcome.message);
        break;
      case 'invalid':
        setOverlapping(null);
        setError(outcome.message);
        break;
      case 'failed':
        setSendError(outcome.message);
    }
  }

  return (
    <form
      className="card stack"
      noValidate
      onSubmit={(event: SubmitEvent) => {
        event.preventDefault();
        void confirm();
      }}
    >
      <dl className="definition-list">
        <dt>変更前のシフト</dt>
        <dd>{formatShift(shift)}</dd>
      </dl>
      {/* 確認している内容と送信する内容がずれないよう、処理中は入力を止める */}
      <fieldset className="shift-inputs" disabled={busy}>
        <legend>変更後のシフト</legend>
        <label className="field">
          勤務日
          <input
            type="date"
            required
            min={today}
            value={after.work_date}
            onChange={(event) =>
              setAfter({ ...after, work_date: event.target.value })
            }
          />
        </label>
        <label className="field">
          開始時刻
          <input
            type="time"
            required
            value={after.start_time}
            onChange={(event) =>
              setAfter({ ...after, start_time: event.target.value })
            }
          />
        </label>
        <label className="field">
          終了時刻
          <input
            type="time"
            required
            value={after.end_time}
            onChange={(event) =>
              setAfter({ ...after, end_time: event.target.value })
            }
          />
        </label>
      </fieldset>
      <label className="field">
        申請理由
        <textarea
          rows={3}
          required
          disabled={busy}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
        />
      </label>
      <p className="form-error" role="alert">
        {error}
      </p>
      <div className="dialog-actions">
        <button type="button" className="btn" disabled={busy} onClick={cancel}>
          キャンセル
        </button>
        <button type="submit" className="btn btn-primary" disabled={busy}>
          内容を確認する
        </button>
      </div>
      {overlapping && (
        <Dialog
          title="シフト日時変更申請の送信確認"
          onClose={() => {
            if (!busy) setOverlapping(null);
          }}
        >
          <dl className="definition-list">
            <dt>変更前のシフト</dt>
            <dd>{formatShift(shift)}</dd>
            <dt>変更後のシフト</dt>
            <dd>{formatShift(after)}</dd>
            <dt>申請理由</dt>
            <dd className="multiline">{reason.trim()}</dd>
          </dl>
          {overlapping.length > 0 && (
            <section className="overlap">
              <p>
                自分の他の公開済みシフトと重複しています。このまま送信できます。
              </p>
              <ul>
                {overlapping.map((other) => (
                  <li key={other.id}>{formatShift(other)}</li>
                ))}
              </ul>
            </section>
          )}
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
              onClick={() => setOverlapping(null)}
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

/** 申請の入力 (UC-309)。対象のシフトごとに描画し直す。 */
function NewChange({
  shiftId,
  userId,
  onFinish,
}: {
  shiftId: number;
  userId: number;
  onFinish: (message: string) => void;
}) {
  const [target, setTarget] = useState<LoadResult<ShiftChangeTarget> | null>(
    null,
  );

  useEffect(() => {
    let active = true;
    void fetchShiftChangeTarget(shiftId, userId, dateInJapan(new Date())).then(
      (result) => {
        if (active) setTarget(result);
      },
    );
    return () => {
      active = false;
    };
  }, [shiftId, userId]);

  if (!target) return <p className="card">読み込み中です。</p>;
  if (target.kind === 'failed') {
    return (
      <section className="card">
        <p role="status">{target.message}</p>
        <ul className="plain-list">
          <li>
            <a href="#/emp/shifts">シフト</a>
          </li>
          <li>
            <a href={`#${LIST_PATH}`}>シフト日時変更申請一覧</a>
          </li>
        </ul>
      </section>
    );
  }
  return <ChangeForm target={target.value} onFinish={onFinish} />;
}

function ChangeList({
  changes,
  filtered,
  onSelect,
}: {
  changes: ShiftChange[];
  filtered: boolean;
  onSelect: (id: number) => void;
}) {
  if (changes.length === 0) {
    return (
      <p className="card">
        {filtered
          ? '条件に合うシフト日時変更申請はありません。'
          : 'シフト日時変更申請はありません。'}
      </p>
    );
  }
  return (
    <ul className="plain-list day-list">
      {changes.map((change) => (
        <li key={change.request.id} className="card">
          <div className="day-head">
            <h2>{REQUEST_STATUS_LABELS[change.request.status]}</h2>
            <button
              type="button"
              className="btn"
              aria-label={`変更後が${formatShift(afterShift(change))}の申請の詳細`}
              onClick={() => onSelect(change.request.id)}
            >
              詳細
            </button>
          </div>
          <dl className="definition-list">
            <dt>変更前のシフト</dt>
            <dd>{beforeText(change)}</dd>
            <dt>変更後のシフト</dt>
            <dd>{formatShift(afterShift(change))}</dd>
            <dt>送信日時</dt>
            <dd>{formatDateTime(new Date(change.request.submitted_at))}</dd>
          </dl>
        </li>
      ))}
    </ul>
  );
}

function ChangeSummary({
  change,
  userName,
  organizationUnit,
}: {
  change: ShiftChange;
  userName: string;
  organizationUnit: OrganizationUnit | null;
}) {
  const { request, before } = change;
  return (
    <dl className="definition-list">
      <dt>従業員</dt>
      <dd>{userName}</dd>
      <dt>所属単位</dt>
      <dd>{organizationUnit?.name ?? '未設定'}</dd>
      <dt>対象日</dt>
      <dd>
        {before
          ? formatDateWithWeekday(before.work_date)
          : '取得できませんでした。'}
      </dd>
      <dt>処理状態</dt>
      <dd>{REQUEST_STATUS_LABELS[request.status]}</dd>
      <dt>送信日時</dt>
      <dd>{formatDateTime(new Date(request.submitted_at))}</dd>
      {request.status === 'REJECTED' && (
        <>
          <dt>却下理由</dt>
          <dd className="multiline">{request.rejection_reason}</dd>
        </>
      )}
      <dt>変更前のシフト</dt>
      <dd>{beforeText(change)}</dd>
      <dt>変更後のシフト</dt>
      <dd>{formatShift(afterShift(change))}</dd>
      <dt>申請理由</dt>
      <dd className="multiline">{request.request_reason}</dd>
    </dl>
  );
}

/** 自分のシフト日時変更申請の詳細と、取り下げの確認。 */
export function ChangeDialog({
  id,
  userName,
  organizationUnit,
  onClose,
  onFinish,
}: {
  id: number;
  userName: string;
  organizationUnit: OrganizationUnit | null;
  onClose: () => void;
  onFinish: (message: string | null) => void;
}) {
  const [detail, setDetail] = useState<LoadResult<ShiftChange> | null>(null);

  useEffect(() => {
    let active = true;
    void fetchShiftChange(id).then((result) => {
      if (active) setDetail(result);
    });
    return () => {
      active = false;
    };
  }, [id]);

  return (
    <RequestDialog
      label="シフト日時変更申請"
      detail={
        detail?.kind === 'loaded'
          ? {
              kind: 'loaded',
              value: {
                status: detail.value.request.status,
                summary: (
                  <ChangeSummary
                    change={detail.value}
                    userName={userName}
                    organizationUnit={organizationUnit}
                  />
                ),
              },
            }
          : detail
      }
      withdraw={() => withdrawShiftChange(id)}
      onClose={onClose}
      onFinish={onFinish}
    />
  );
}

/** 申請の一覧 (UC-318)。取り下げ (UC-316) も行う。 */
function Changes({
  userName,
  organizationUnit,
  onNoticeChange,
}: {
  userName: string;
  organizationUnit: OrganizationUnit;
  onNoticeChange: (notice: string | null) => void;
}) {
  // 同じ条件でも取得し直せるように、指定するたびに新しいオブジェクトにする
  const [filter, setFilter] = useState(NO_FILTER);
  // 取得した条件も持ち、別の条件の結果を表示しないようにする
  const [loaded, setLoaded] = useState<{
    filter: RequestFilter;
    result: LoadResult<ShiftChange[]>;
  } | null>(null);
  const [selectedId, setSelectedId] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    void fetchShiftChanges(filter).then((result) => {
      if (active) setLoaded({ filter, result });
    });
    return () => {
      active = false;
    };
  }, [filter]);

  const result = loaded?.filter === filter ? loaded.result : null;
  return (
    <>
      <FilterForm
        onSubmit={(next) => {
          onNoticeChange(null);
          setFilter(next);
        }}
      />
      <div aria-live="polite">
        {result === null && <p className="card">読み込み中です。</p>}
        {result?.kind === 'failed' && <p className="card">{result.message}</p>}
        {result?.kind === 'loaded' && (
          <ChangeList
            changes={result.value}
            filtered={Object.values(filter).some(Boolean)}
            onSelect={(id) => {
              onNoticeChange(null);
              setSelectedId(id);
            }}
          />
        )}
      </div>
      {selectedId !== null && (
        <ChangeDialog
          id={selectedId}
          userName={userName}
          organizationUnit={organizationUnit}
          onClose={() => setSelectedId(null)}
          onFinish={(message) => {
            setSelectedId(null);
            onNoticeChange(message);
            setFilter({ ...filter });
          }}
        />
      )}
    </>
  );
}

interface EmployeeShiftChangeProps {
  user: { id: number; name: string };
  organizationUnit: OrganizationUnit | null;
  /** 申請の対象のシフトの ID。一覧を表示するときは null。 */
  shiftId: number | null;
}

/** 従業員のシフト日時変更申請一覧画面 (UC-318・UC-309・UC-316)。 */
export function EmployeeShiftChange({
  user,
  organizationUnit,
  shiftId,
}: EmployeeShiftChangeProps) {
  const [notice, setNotice] = useState<string | null>(null);

  if (!organizationUnit) {
    return (
      <p className="card">
        所属が設定されていないため、シフト日時変更申請を表示できません。
      </p>
    );
  }
  if (shiftId !== null) {
    return (
      <NewChange
        key={shiftId}
        shiftId={shiftId}
        userId={user.id}
        onFinish={(message) => {
          setNotice(message);
          // 「戻る」で送信済みの入力に戻らないよう、履歴を置き換える
          window.location.replace(`#${LIST_PATH}`);
        }}
      />
    );
  }
  return (
    <div className="stack">
      <div role="status">{notice && <p className="card">{notice}</p>}</div>
      <Changes
        userName={user.name}
        organizationUnit={organizationUnit}
        onNoticeChange={setNotice}
      />
    </div>
  );
}
