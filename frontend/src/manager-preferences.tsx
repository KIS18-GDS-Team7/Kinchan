import { Fragment } from 'react';
import type { ShiftPreference } from './api/generated/model';
import {
  formatDateTime,
  formatDateWithWeekday,
  formatPeriod,
} from './calendar';
import { managedUserName, type ManagedDirectory } from './managed';
import {
  approvePreference,
  fetchManagedPreference,
  fetchManagedPreferences,
  rejectPreference,
  type ManagedPreference,
} from './managed-preferences';
import {
  ManagedRequests,
  type RequestDescription,
  type RequestRow,
} from './managed-requests';
import { formatManagedShift } from './managed-shifts';
import {
  formatPreferenceTime,
  PREFERENCE_STATUS_LABELS,
} from './shift-preference';
import { targetPeriod } from './shifts';

const NOT_LOADED = '取得できませんでした。';

function formatSubmittedAt({ submitted_at: at }: ShiftPreference): string {
  return at ? formatDateTime(new Date(at)) : '未送信';
}

function periodText(period: ManagedPreference['period']): string {
  if (period === null) return NOT_LOADED;
  return period
    ? formatPeriod(targetPeriod(period))
    : '希望日を含む対象期間はありません。';
}

/** 希望日に登録済みの、同じ所属単位のシフト (UC-204 メインフロー4)。 */
function UnitShifts({
  shifts,
  directory: { users },
}: {
  shifts: ManagedPreference['shifts'];
  directory: ManagedDirectory;
}) {
  if (shifts === null) return <p>{NOT_LOADED}</p>;
  if (shifts.length === 0) return <p>登録済みのシフトはありません。</p>;
  return (
    <dl className="definition-list">
      {shifts.map((shift) => (
        <Fragment key={shift.id}>
          <dt>{managedUserName(shift.user, users)}</dt>
          <dd>{formatManagedShift(shift)}</dd>
        </Fragment>
      ))}
    </dl>
  );
}

function describe(
  { preference, unit, period, shifts }: ManagedPreference,
  directory: ManagedDirectory,
): RequestDescription {
  const { user, status } = preference;
  const { users } = directory;
  const pending = status === 'PENDING';
  const deleted = users.some(
    ({ id, deleted_at: at }) => id === user.id && at !== null,
  );
  const preferred = (
    <>
      <dt>希望日</dt>
      <dd>{formatDateWithWeekday(preference.preferred_date)}</dd>
      <dt>希望時刻</dt>
      <dd>{formatPreferenceTime(preference)}</dd>
    </>
  );
  return {
    pending,
    requesterId: user.id,
    summary: (
      <>
        <dl className="definition-list">
          <dt>従業員</dt>
          <dd>{managedUserName(user, users)}</dd>
          <dt>所属単位</dt>
          <dd>{unit?.name ?? NOT_LOADED}</dd>
          <dt>処理状態</dt>
          <dd>{PREFERENCE_STATUS_LABELS[status]}</dd>
          <dt>送信日時</dt>
          <dd>{formatSubmittedAt(preference)}</dd>
          {status === 'REJECTED' && (
            <>
              <dt>却下理由</dt>
              <dd className="multiline">{preference.rejection_reason}</dd>
            </>
          )}
          <dt>対象期間</dt>
          <dd>{periodText(period)}</dd>
          {preferred}
        </dl>
        {pending && deleted && (
          <p>
            削除済みユーザーのシフト希望は承認できません。却下だけできます。
          </p>
        )}
        <h3>希望日の同じ所属単位のシフト</h3>
        <UnitShifts shifts={shifts} directory={directory} />
      </>
    ),
    preview: (
      <dl className="definition-list">
        <dt>従業員</dt>
        <dd>{managedUserName(user, users)}</dd>
        {preferred}
      </dl>
    ),
  };
}

function row(
  preference: ShiftPreference,
  { users }: ManagedDirectory,
): RequestRow {
  const { id, user } = preference;
  const date = formatDateWithWeekday(preference.preferred_date);
  const unit = users.find((each) => each.id === user.id)?.organization_unit;
  return {
    id,
    name: managedUserName(user, users),
    subject: date,
    content: (
      <dl className="definition-list">
        <dt>所属単位</dt>
        <dd>{unit?.name ?? NOT_LOADED}</dd>
        <dt>希望日</dt>
        <dd>{date}</dd>
        <dt>希望時刻</dt>
        <dd>{formatPreferenceTime(preference)}</dd>
        <dt>処理状態</dt>
        <dd>{PREFERENCE_STATUS_LABELS[preference.status]}</dd>
        <dt>送信日時</dt>
        <dd>{formatSubmittedAt(preference)}</dd>
      </dl>
    ),
  };
}

/** 勤怠管理者のシフト希望画面 (UC-204・UC-205・UC-206)。 */
export function ManagerPreferences(props: {
  userId: number;
  requestId: number | null;
}) {
  return (
    <ManagedRequests
      {...props}
      label="シフト希望"
      fetchList={fetchManagedPreferences}
      fetchDetail={fetchManagedPreference}
      approve={approvePreference}
      reject={rejectPreference}
      row={row}
      describe={describe}
    />
  );
}
