import { useEffect, useState } from 'react';
import type { AttendanceCorrectionRequest } from './api/generated/model';
import { REQUEST_STATUS_LABELS, type LoadResult } from './attendance';
import { formatDateTime, formatDateWithWeekday } from './calendar';
import { DecisionDialog } from './decision-dialog';
import {
  fetchManagedDirectory,
  managedUserName,
  PENDING_FILTER,
  type ManagedDirectory,
  type ManagedFilter,
} from './managed';
import {
  approveCorrection,
  fetchManagedCorrection,
  fetchManagedCorrections,
  formatDifference,
  rejectCorrection,
  type ManagedCorrection,
} from './managed-corrections';
import { ManagedFilterForm } from './managed-filter-form';
import { formatShiftTime } from './punch';
import { PunchList } from './punch-list';

/** 公開済みのシフトと、修正後の打刻の一覧を比べた結果 (UC-207 メインフロー6)。 */
function Comparison({
  correction: { request, comparison, shifts },
}: {
  correction: ManagedCorrection;
}) {
  if (comparison.contradicts_shift) {
    return <p>矛盾：公開済みのシフトがない日に勤務があります。</p>;
  }
  return (
    <>
      <p>矛盾なし</p>
      <ul className="plain-list history-list">
        {comparison.differences.map((difference) => {
          const shift = shifts.find(({ id }) => id === difference.shift);
          return (
            <li key={`${difference.shift}-${difference.clock_in_at}`}>
              <dl className="definition-list">
                <dt>シフト</dt>
                <dd>
                  {shift ? formatShiftTime(shift) : '取得できませんでした。'}
                </dd>
                <dt>修正後の勤務</dt>
                <dd>
                  <PunchList
                    punches={[
                      { type: 'CLOCK_IN', punched_at: difference.clock_in_at },
                      {
                        type: 'CLOCK_OUT',
                        punched_at: difference.clock_out_at,
                      },
                    ]}
                    date={request.target_date}
                  />
                </dd>
                <dt>開始との差</dt>
                <dd>{formatDifference(difference.start_difference_minutes)}</dd>
                <dt>終了との差</dt>
                <dd>{formatDifference(difference.end_difference_minutes)}</dd>
              </dl>
            </li>
          );
        })}
      </ul>
    </>
  );
}

function CorrectionSummary({
  correction,
  directory: { users },
}: {
  correction: ManagedCorrection;
  directory: ManagedDirectory;
}) {
  const { request, punches } = correction;
  const unit = users.find(
    ({ id }) => id === request.user.id,
  )?.organization_unit;
  return (
    <>
      <dl className="definition-list">
        <dt>従業員</dt>
        <dd>{managedUserName(request.user, users)}</dd>
        <dt>所属単位</dt>
        <dd>{unit?.name ?? '取得できませんでした。'}</dd>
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
      <h3>シフトとの比較</h3>
      <Comparison correction={correction} />
    </>
  );
}

function CorrectionPreview({
  request,
  directory: { users },
}: {
  request: AttendanceCorrectionRequest;
  directory: ManagedDirectory;
}) {
  return (
    <dl className="definition-list">
      <dt>従業員</dt>
      <dd>{managedUserName(request.user, users)}</dd>
      <dt>対象日</dt>
      <dd>{formatDateWithWeekday(request.target_date)}</dd>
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

function ManagedCorrectionDialog({
  id,
  userId,
  directory,
  onClose,
  onFinish,
}: {
  id: number;
  userId: number;
  directory: ManagedDirectory;
  onClose: () => void;
  onFinish: (message: string | null) => void;
}) {
  const [detail, setDetail] = useState<LoadResult<ManagedCorrection> | null>(
    null,
  );

  useEffect(() => {
    let active = true;
    void fetchManagedCorrection(id).then((result) => {
      if (active) setDetail(result);
    });
    return () => {
      active = false;
    };
  }, [id]);

  return (
    <DecisionDialog
      label="勤怠修正申請"
      detail={
        detail?.kind === 'loaded'
          ? {
              kind: 'loaded',
              value: {
                pending: detail.value.request.status === 'PENDING',
                own: detail.value.request.user.id === userId,
                summary: (
                  <CorrectionSummary
                    correction={detail.value}
                    directory={directory}
                  />
                ),
                preview: (
                  <CorrectionPreview
                    request={detail.value.request}
                    directory={directory}
                  />
                ),
              },
            }
          : detail
      }
      approve={() => approveCorrection(id)}
      reject={(reason) => rejectCorrection(id, reason)}
      onClose={onClose}
      onFinish={onFinish}
    />
  );
}

function CorrectionList({
  requests,
  directory: { users },
  onSelect,
}: {
  requests: AttendanceCorrectionRequest[];
  directory: ManagedDirectory;
  onSelect: (id: number) => void;
}) {
  if (requests.length === 0) {
    return <p className="card">条件に合う勤怠修正申請はありません。</p>;
  }
  return (
    <ul className="plain-list day-list">
      {requests.map((request) => {
        const name = managedUserName(request.user, users);
        const date = formatDateWithWeekday(request.target_date);
        return (
          <li key={request.id} className="card">
            <div className="day-head">
              <h2>{name}</h2>
              <button
                type="button"
                className="btn"
                aria-label={`${name}の${date}の勤怠修正申請の詳細`}
                onClick={() => onSelect(request.id)}
              >
                詳細
              </button>
            </div>
            <dl className="definition-list">
              <dt>対象日</dt>
              <dd>{date}</dd>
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
              <dt>申請理由</dt>
              <dd className="multiline">{request.request_reason}</dd>
            </dl>
          </li>
        );
      })}
    </ul>
  );
}

function ManagedCorrections({
  userId,
  directory,
  requestId,
}: ManagerCorrectionsProps & { directory: ManagedDirectory }) {
  const [notice, setNotice] = useState<string | null>(null);
  // 同じ条件でも取得し直せるように、指定するたびに新しいオブジェクトにする
  const [filter, setFilter] = useState(PENDING_FILTER);
  // 取得した条件も持ち、別の条件の結果を表示しないようにする
  const [loaded, setLoaded] = useState<{
    filter: ManagedFilter;
    result: LoadResult<AttendanceCorrectionRequest[]>;
  } | null>(null);
  const [selectedId, setSelectedId] = useState(requestId);

  useEffect(() => {
    let active = true;
    void fetchManagedCorrections(filter).then((result) => {
      if (active) setLoaded({ filter, result });
    });
    return () => {
      active = false;
    };
  }, [filter]);

  const result = loaded?.filter === filter ? loaded.result : null;
  return (
    <div className="stack">
      <div role="status">{notice && <p className="card">{notice}</p>}</div>
      <ManagedFilterForm
        directory={directory}
        onSubmit={(next) => {
          setNotice(null);
          setFilter(next);
        }}
      />
      <div aria-live="polite">
        {result === null && <p className="card">読み込み中です。</p>}
        {result?.kind === 'failed' && <p className="card">{result.message}</p>}
        {result?.kind === 'loaded' && (
          <CorrectionList
            requests={result.value}
            directory={directory}
            onSelect={(id) => {
              setNotice(null);
              setSelectedId(id);
            }}
          />
        )}
      </div>
      {selectedId !== null && (
        <ManagedCorrectionDialog
          id={selectedId}
          userId={userId}
          directory={directory}
          onClose={() => setSelectedId(null)}
          onFinish={(message) => {
            setSelectedId(null);
            setNotice(message);
            setFilter({ ...filter });
          }}
        />
      )}
    </div>
  );
}

interface ManagerCorrectionsProps {
  /** ログインしているユーザーの ID。自分自身の申請を見分けるのに使う。 */
  userId: number;
  /** 最初に詳細を表示する勤怠修正申請の ID。無ければ null。 */
  requestId: number | null;
}

/** 勤怠管理者の勤怠修正申請画面 (UC-207・UC-208・UC-209)。 */
export function ManagerCorrections(props: ManagerCorrectionsProps) {
  const [directory, setDirectory] =
    useState<LoadResult<ManagedDirectory> | null>(null);

  useEffect(() => {
    let active = true;
    void fetchManagedDirectory().then((result) => {
      if (active) setDirectory(result);
    });
    return () => {
      active = false;
    };
  }, []);

  if (!directory) return <p className="card">読み込み中です。</p>;
  if (directory.kind === 'failed') {
    return <p className="card">{directory.message}</p>;
  }
  if (directory.value.units.length === 0) {
    return <p className="card">管理先が割り当てられていません。</p>;
  }
  return <ManagedCorrections {...props} directory={directory.value} />;
}
