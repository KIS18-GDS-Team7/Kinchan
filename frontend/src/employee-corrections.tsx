import { useEffect, useState, type SubmitEvent } from 'react';
import type {
  AttendanceCorrectionRequest,
  AttendanceCorrectionRequestStatus,
  OrganizationUnit,
} from './api/generated/model';
import { REQUEST_STATUS_LABELS, type LoadResult } from './attendance';
import { formatDateTime, formatDateWithWeekday } from './calendar';
import {
  fetchRequestDetail,
  fetchRequests,
  filterError,
  withdrawRequest,
  type RequestDetail,
  type RequestFilter,
} from './correction-list';
import { Dialog } from './dialog';
import { PunchList } from './punch-list';

const NO_FILTER: RequestFilter = { from: '', to: '', status: '' };
const FILTER_STATUSES: AttendanceCorrectionRequestStatus[] = [
  'PENDING',
  'APPROVED',
  'REJECTED',
];

function FilterForm({
  onSubmit,
}: {
  onSubmit: (filter: RequestFilter) => void;
}) {
  const [filter, setFilter] = useState(NO_FILTER);
  const [error, setError] = useState<string | null>(null);

  function handleSubmit(event: SubmitEvent) {
    event.preventDefault();
    const nextError = filterError(filter);
    setError(nextError);
    if (!nextError) onSubmit({ ...filter });
  }

  return (
    <form className="card period-form" noValidate onSubmit={handleSubmit}>
      <label className="field">
        開始日
        <input
          type="date"
          value={filter.from}
          onChange={(event) =>
            setFilter({ ...filter, from: event.target.value })
          }
        />
      </label>
      <label className="field">
        終了日
        <input
          type="date"
          value={filter.to}
          onChange={(event) => setFilter({ ...filter, to: event.target.value })}
        />
      </label>
      <label className="field">
        処理状態
        <select
          value={filter.status}
          onChange={(event) =>
            setFilter({
              ...filter,
              status: event.target.value as RequestFilter['status'],
            })
          }
        >
          <option value="">すべて</option>
          {FILTER_STATUSES.map((status) => (
            <option key={status} value={status}>
              {REQUEST_STATUS_LABELS[status]}
            </option>
          ))}
        </select>
      </label>
      <button type="submit" className="btn btn-primary">
        表示する
      </button>
      <p className="form-error" role="alert">
        {error}
      </p>
    </form>
  );
}

function RequestList({
  requests,
  filtered,
  onSelect,
}: {
  requests: AttendanceCorrectionRequest[];
  filtered: boolean;
  onSelect: (request: AttendanceCorrectionRequest) => void;
}) {
  if (requests.length === 0) {
    return (
      <p className="card">
        {filtered
          ? '条件に合う勤怠修正申請はありません。'
          : '勤怠修正申請はありません。'}
      </p>
    );
  }
  return (
    <ul className="plain-list day-list">
      {requests.map((request) => (
        <li key={request.id} className="card">
          <div className="day-head">
            <h2>{formatDateWithWeekday(request.target_date)}</h2>
            <button
              type="button"
              className="btn"
              aria-label={`${formatDateWithWeekday(request.target_date)}の勤怠修正申請の詳細`}
              onClick={() => onSelect(request)}
            >
              詳細
            </button>
          </div>
          <dl className="definition-list">
            <dt>種類</dt>
            <dd>勤怠修正申請</dd>
            <dt>処理状態</dt>
            <dd>{REQUEST_STATUS_LABELS[request.status]}</dd>
            <dt>送信日時</dt>
            <dd>{formatDateTime(new Date(request.submitted_at))}</dd>
            <dt>修正後の打刻</dt>
            <dd>
              <PunchList
                punches={request.corrected_punches}
                date={request.target_date}
              />
            </dd>
          </dl>
        </li>
      ))}
    </ul>
  );
}

/** 詳細と取り下げの確認の両方に載せる項目。 */
function RequestSummary({
  detail: { request, punches },
  organizationUnit,
}: {
  detail: RequestDetail;
  organizationUnit: OrganizationUnit;
}) {
  return (
    <dl className="definition-list">
      <dt>従業員</dt>
      <dd>{request.user.name}</dd>
      <dt>所属単位</dt>
      <dd>{organizationUnit.name}</dd>
      <dt>対象日</dt>
      <dd>{formatDateWithWeekday(request.target_date)}</dd>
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
      <dt>現在の打刻</dt>
      <dd>
        <PunchList punches={punches} date={request.target_date} />
      </dd>
      <dt>修正後の打刻</dt>
      <dd>
        <PunchList
          punches={request.corrected_punches}
          date={request.target_date}
        />
      </dd>
      <dt>申請理由</dt>
      <dd className="multiline">{request.request_reason}</dd>
    </dl>
  );
}

function RequestDialog({
  selected,
  organizationUnit,
  onClose,
  onFinish,
}: {
  selected: AttendanceCorrectionRequest;
  organizationUnit: OrganizationUnit;
  onClose: () => void;
  /** 一覧を取得し直す。message は一覧に表示する結果。 */
  onFinish: (message: string | null) => void;
}) {
  const { id, target_date: date } = selected;
  const [detail, setDetail] = useState<LoadResult<RequestDetail> | null>(null);
  const [withdrawing, setWithdrawing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void fetchRequestDetail(id, date).then((result) => {
      if (active) setDetail(result);
    });
    return () => {
      active = false;
    };
  }, [id, date]);

  async function withdraw() {
    setBusy(true);
    setError(null);
    const outcome = await withdrawRequest(id);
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
      <Dialog
        key="withdraw"
        title="勤怠修正申請の取り下げ確認"
        onClose={cancel}
      >
        <RequestSummary
          detail={detail.value}
          organizationUnit={organizationUnit}
        />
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
            onClick={() => void withdraw()}
          >
            取り下げる
          </button>
        </div>
      </Dialog>
    );
  }
  return (
    <Dialog key="detail" title="勤怠修正申請の詳細" onClose={onClose}>
      {detail === null && <p>読み込み中です。</p>}
      {detail?.kind === 'failed' && <p>{detail.message}</p>}
      {detail?.kind === 'loaded' && (
        <RequestSummary
          detail={detail.value}
          organizationUnit={organizationUnit}
        />
      )}
      <div className="dialog-actions">
        <button type="button" className="btn" onClick={onClose}>
          閉じる
        </button>
        {detail?.kind === 'loaded' &&
          detail.value.request.status === 'PENDING' && (
            <>
              <button
                type="button"
                className="btn"
                onClick={() => setWithdrawing(true)}
              >
                取り下げる
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  window.location.hash = `/emp/correction?date=${date}&request=${id}`;
                }}
              >
                申請を変更する
              </button>
            </>
          )}
      </div>
    </Dialog>
  );
}

interface EmployeeCorrectionsProps {
  organizationUnit: OrganizationUnit | null;
  /** 送信・取り下げなどの結果。無ければ null。 */
  notice: string | null;
  onNoticeChange: (notice: string | null) => void;
}

/** 従業員の勤怠修正申請一覧画面 (UC-310)。取り下げ (UC-314) も行う。 */
export function EmployeeCorrections({
  organizationUnit,
  notice,
  onNoticeChange,
}: EmployeeCorrectionsProps) {
  // 同じ条件でも取得し直せるように、指定するたびに新しいオブジェクトにする
  const [filter, setFilter] = useState(NO_FILTER);
  // 取得した条件も持ち、別の条件の結果を表示しないようにする
  const [loaded, setLoaded] = useState<{
    filter: RequestFilter;
    result: LoadResult<AttendanceCorrectionRequest[]>;
  } | null>(null);
  const [selected, setSelected] = useState<AttendanceCorrectionRequest | null>(
    null,
  );
  const hasOrganizationUnit = organizationUnit !== null;

  useEffect(() => {
    if (!hasOrganizationUnit) return;
    let active = true;
    void fetchRequests(filter).then((result) => {
      if (active) setLoaded({ filter, result });
    });
    return () => {
      active = false;
    };
  }, [filter, hasOrganizationUnit]);

  if (!organizationUnit) {
    return (
      <p className="card">
        所属が設定されていないため、勤怠修正申請を表示できません。
      </p>
    );
  }
  const result = loaded?.filter === filter ? loaded.result : null;
  return (
    <div className="stack">
      <div role="status">{notice && <p className="card">{notice}</p>}</div>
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
          <RequestList
            requests={result.value}
            filtered={Object.values(filter).some(Boolean)}
            onSelect={(request) => {
              onNoticeChange(null);
              setSelected(request);
            }}
          />
        )}
      </div>
      {selected && (
        <RequestDialog
          selected={selected}
          organizationUnit={organizationUnit}
          onClose={() => setSelected(null)}
          onFinish={(message) => {
            setSelected(null);
            onNoticeChange(message);
            setFilter({ ...filter });
          }}
        />
      )}
    </div>
  );
}
