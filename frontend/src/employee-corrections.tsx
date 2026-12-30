import { useEffect, useState } from 'react';
import type {
  AttendanceCorrectionRequest,
  OrganizationUnit,
} from './api/generated/model';
import { REQUEST_STATUS_LABELS, type LoadResult } from './attendance';
import { formatDateTime, formatDateWithWeekday } from './calendar';
import {
  fetchRequestDetail,
  fetchRequests,
  withdrawRequest,
  type RequestDetail,
} from './correction-list';
import { FilterForm } from './filter-form';
import { PunchList } from './punch-list';
import { RequestDialog } from './request-dialog';
import { NO_FILTER, type RequestFilter } from './request-filter';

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
  organizationUnit: OrganizationUnit | null;
}) {
  return (
    <dl className="definition-list">
      <dt>従業員</dt>
      <dd>{request.user.name}</dd>
      <dt>所属単位</dt>
      <dd>{organizationUnit?.name ?? '未設定'}</dd>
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

/** 自分の勤怠修正申請の詳細と、取り下げの確認。 */
export function CorrectionDialog({
  id,
  date,
  organizationUnit,
  onClose,
  onFinish,
}: {
  id: number;
  /** 申請の対象日。 */
  date: string;
  organizationUnit: OrganizationUnit | null;
  onClose: () => void;
  onFinish: (message: string | null) => void;
}) {
  const [detail, setDetail] = useState<LoadResult<RequestDetail> | null>(null);

  useEffect(() => {
    let active = true;
    void fetchRequestDetail(id, date).then((result) => {
      if (active) setDetail(result);
    });
    return () => {
      active = false;
    };
  }, [id, date]);

  return (
    <RequestDialog
      label="勤怠修正申請"
      detail={
        detail?.kind === 'loaded'
          ? {
              kind: 'loaded',
              value: {
                status: detail.value.request.status,
                summary: (
                  <RequestSummary
                    detail={detail.value}
                    organizationUnit={organizationUnit}
                  />
                ),
              },
            }
          : detail
      }
      withdraw={() => withdrawRequest(id)}
      onChange={() => {
        window.location.hash = `/emp/correction?date=${date}&request=${id}`;
      }}
      onClose={onClose}
      onFinish={onFinish}
    />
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
        <CorrectionDialog
          id={selected.id}
          date={selected.target_date}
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
