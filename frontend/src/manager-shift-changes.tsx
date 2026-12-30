import { REQUEST_STATUS_LABELS } from './attendance';
import { formatDateTime } from './calendar';
import { managedUserName, type ManagedDirectory } from './managed';
import {
  ManagedRequests,
  type RequestDescription,
  type RequestRow,
} from './managed-requests';
import {
  approveShiftChange,
  fetchManagedShiftChange,
  fetchManagedShiftChanges,
  rejectShiftChange,
  type ManagedShiftChange,
  type ManagedShiftChangeDetail,
} from './managed-shift-changes';
import { formatManagedShift } from './managed-shifts';
import { afterShift, beforeText, formatShift } from './shift-change';

/** 変更後の日時が、同じ従業員の他のシフトと重複するかの判定の結果 (UC-212 メインフロー6)。 */
function Overlap({
  change: { request, overlapping },
}: {
  change: ManagedShiftChangeDetail;
}) {
  if (overlapping.length === 0) return <p>重複するシフトはありません。</p>;
  return (
    <section className="overlap">
      <p>
        変更後の日時が、登録済みのシフトと重複しています。
        {request.status === 'PENDING' && '重複がある申請は承認できません。'}
      </p>
      <ul>
        {overlapping.map((shift) => (
          <li key={shift.id}>{formatManagedShift(shift)}</li>
        ))}
      </ul>
    </section>
  );
}

function describe(
  change: ManagedShiftChangeDetail,
  { users }: ManagedDirectory,
): RequestDescription {
  const { request, user } = change;
  const unit = users.find(({ id }) => id === user.id)?.organization_unit;
  const shifts = (
    <>
      <dt>変更前のシフト</dt>
      <dd>{beforeText(change)}</dd>
      <dt>変更後のシフト</dt>
      <dd>{formatShift(afterShift(change))}</dd>
      <dt>申請理由</dt>
      <dd className="multiline">{request.request_reason}</dd>
    </>
  );
  return {
    pending: request.status === 'PENDING',
    requesterId: user.id,
    summary: (
      <>
        <dl className="definition-list">
          <dt>従業員</dt>
          <dd>{managedUserName(user, users)}</dd>
          <dt>所属単位</dt>
          <dd>{unit?.name ?? '取得できませんでした。'}</dd>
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
          {shifts}
        </dl>
        <h3>他のシフトとの重複</h3>
        <Overlap change={change} />
      </>
    ),
    preview: (
      <dl className="definition-list">
        <dt>従業員</dt>
        <dd>{managedUserName(user, users)}</dd>
        {shifts}
      </dl>
    ),
  };
}

function row(
  change: ManagedShiftChange,
  { users }: ManagedDirectory,
): RequestRow {
  const { request, user } = change;
  const after = formatShift(afterShift(change));
  return {
    id: request.id,
    name: user ? managedUserName(user, users) : '従業員を取得できませんでした',
    subject: `変更後が${after}`,
    content: (
      <dl className="definition-list">
        <dt>変更前のシフト</dt>
        <dd>{beforeText(change)}</dd>
        <dt>変更後のシフト</dt>
        <dd>{after}</dd>
        <dt>処理状態</dt>
        <dd>{REQUEST_STATUS_LABELS[request.status]}</dd>
        <dt>送信日時</dt>
        <dd>{formatDateTime(new Date(request.submitted_at))}</dd>
        <dt>申請理由</dt>
        <dd className="multiline">{request.request_reason}</dd>
      </dl>
    ),
  };
}

/** 勤怠管理者のシフト日時変更申請画面 (UC-212・UC-213・UC-214)。 */
export function ManagerShiftChanges(props: {
  userId: number;
  requestId: number | null;
}) {
  return (
    <ManagedRequests
      {...props}
      label="シフト日時変更申請"
      fetchList={fetchManagedShiftChanges}
      fetchDetail={fetchManagedShiftChange}
      approve={approveShiftChange}
      reject={rejectShiftChange}
      row={row}
      describe={describe}
    />
  );
}
