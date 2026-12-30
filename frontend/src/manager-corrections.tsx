import type { AttendanceCorrectionRequest } from './api/generated/model';
import { REQUEST_STATUS_LABELS } from './attendance';
import { formatDateTime, formatDateWithWeekday } from './calendar';
import {
  isDeletedUser,
  managedUserName,
  type ManagedDirectory,
} from './managed';
import { attendancePath } from './managed-attendance';
import {
  approveCorrection,
  fetchManagedCorrection,
  fetchManagedCorrections,
  formatDifference,
  rejectCorrection,
  type ManagedCorrection,
} from './managed-corrections';
import {
  ManagedRequests,
  type RequestDescription,
  type RequestRow,
} from './managed-requests';
import { TargetPicker } from './manager-attendance';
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

function describe(
  correction: ManagedCorrection,
  directory: ManagedDirectory,
): RequestDescription {
  const { request } = correction;
  return {
    pending: request.status === 'PENDING',
    requesterId: request.user.id,
    summary: (
      <CorrectionSummary correction={correction} directory={directory} />
    ),
    preview: <CorrectionPreview request={request} directory={directory} />,
  };
}

function row(
  request: AttendanceCorrectionRequest,
  { users }: ManagedDirectory,
): RequestRow {
  const date = formatDateWithWeekday(request.target_date);
  return {
    id: request.id,
    name: managedUserName(request.user, users),
    subject: date,
    actions: !isDeletedUser(request.user.id, users) && (
      <button
        type="button"
        className="btn"
        aria-label={`${request.user.name}の${date}の勤怠を修正する`}
        onClick={() => {
          window.location.hash = attendancePath(
            request.user.id,
            request.target_date,
            'corrections',
          );
        }}
      >
        勤怠を修正する
      </button>
    ),
    content: (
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
    ),
  };
}

/** 勤怠管理者の勤怠修正申請画面 (UC-207・UC-208・UC-209)。 */
export function ManagerCorrections(props: {
  userId: number;
  requestId: number | null;
  initialNotice: string | null;
}) {
  return (
    <ManagedRequests
      {...props}
      label="勤怠修正申請"
      fetchList={fetchManagedCorrections}
      fetchDetail={fetchManagedCorrection}
      approve={approveCorrection}
      reject={rejectCorrection}
      toolbar={({ users }, setNotice) => (
        <TargetPicker users={users} from="corrections" onCancel={setNotice} />
      )}
      row={row}
      describe={describe}
    />
  );
}
