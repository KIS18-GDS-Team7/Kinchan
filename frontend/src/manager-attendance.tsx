import { useEffect, useState, type SubmitEvent } from 'react';
import type { ManagedUser } from './api/generated/model';
import type { LoadResult } from './attendance';
import { dateInJapan, formatDateWithWeekday } from './calendar';
import { CorrectionForm } from './correction-form';
import { CorrectionHistories } from './correction-histories';
import { Dialog } from './dialog';
import { fetchManagedDirectory, type ManagedDirectory } from './managed';
import {
  attendancePath,
  correctAttendance,
  fetchManagedAttendance,
  targetError,
  type AttendanceOrigin,
  type ManagedAttendance,
} from './managed-attendance';
import { SCREENS } from './navigation';
import { PunchList } from './punch-list';

const CANCELLED_MESSAGE = '勤怠の修正をキャンセルしました。';

/** 従業員と対象日を指定するフォーム。指定すると、勤怠修正画面に移動する。 */
function TargetForm({
  users,
  from,
  onCancel,
}: {
  users: ManagedUser[];
  from: AttendanceOrigin;
  onCancel: () => void;
}) {
  const [today] = useState(() => dateInJapan(new Date()));
  const [userId, setUserId] = useState<number | null>(null);
  const [date, setDate] = useState(today);
  const [error, setError] = useState<string | null>(null);

  function handleSubmit(event: SubmitEvent) {
    event.preventDefault();
    const nextError = targetError(userId, date, users, today);
    setError(nextError);
    if (userId !== null && !nextError) {
      window.location.hash = attendancePath(userId, date, from);
    }
  }

  return (
    <form className="stack" noValidate onSubmit={handleSubmit}>
      <label className="field">
        従業員
        <select
          required
          value={userId ?? ''}
          onChange={(event) => setUserId(Number(event.target.value))}
        >
          <option value="" disabled>
            選択してください
          </option>
          {users
            .filter((user) => user.deleted_at === null)
            .map((user) => (
              <option key={user.id} value={user.id}>
                {user.name}（{user.organization_unit.name}）
              </option>
            ))}
        </select>
      </label>
      <label className="field">
        対象日
        <input
          type="date"
          required
          max={today}
          value={date}
          onChange={(event) => setDate(event.target.value)}
        />
      </label>
      <p className="form-error" role="alert">
        {error}
      </p>
      <div className="dialog-actions">
        <button type="button" className="btn" onClick={onCancel}>
          キャンセル
        </button>
        <button type="submit" className="btn btn-primary">
          打刻を入力する
        </button>
      </div>
    </form>
  );
}

/** 従業員と対象日を指定するポップアップと、それを開くボタン。 */
export function TargetPicker({
  users,
  from,
  onCancel,
}: {
  users: ManagedUser[];
  /** このボタンを置く画面。 */
  from: AttendanceOrigin;
  /** キャンセルの完了を渡す。 */
  onCancel: (message: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const cancel = () => {
    setOpen(false);
    onCancel(CANCELLED_MESSAGE);
  };
  return (
    <div>
      <button
        type="button"
        className="btn btn-primary"
        onClick={() => setOpen(true)}
      >
        従業員と日付を指定して勤怠を修正する
      </button>
      {open && (
        <Dialog title="修正する従業員と対象日の指定" onClose={cancel}>
          <TargetForm users={users} from={from} onCancel={cancel} />
        </Dialog>
      )}
    </div>
  );
}

/** 勤怠を修正できないときに表示する。 */
function Notice({
  message,
  from,
}: {
  message: string;
  from: AttendanceOrigin;
}) {
  const path = `/mgr/${from}`;
  return (
    <section className="card">
      <p role="status">{message}</p>
      <a href={`#${path}`}>{SCREENS[path]?.title}</a>
    </section>
  );
}

function AttendanceForm({
  user,
  date,
  isOwn,
  attendance: { record, histories, pendingRequest },
  onComplete,
  onReject,
}: {
  user: ManagedUser;
  date: string;
  isOwn: boolean;
  attendance: ManagedAttendance;
  onComplete: (message: string) => void;
  onReject: (message: string) => void;
}) {
  // 対象日に勤怠記録が無ければ、新しく登録することを先に確認する (UC-210 Alt-1)
  const [confirmed, setConfirmed] = useState(record !== null);
  const cancel = () => onComplete(CANCELLED_MESSAGE);
  const target = (
    <>
      <dt>従業員</dt>
      <dd>{user.name}</dd>
      <dt>所属単位</dt>
      <dd>{user.organization_unit.name}</dd>
    </>
  );

  if (!confirmed) {
    return (
      <Dialog title="勤怠記録の新規登録" onClose={cancel}>
        <p>対象日に勤怠記録がありません。新しく登録しますか？</p>
        <dl className="definition-list">
          {target}
          <dt>対象日</dt>
          <dd>{formatDateWithWeekday(date)}</dd>
        </dl>
        <div className="dialog-actions">
          <button type="button" className="btn" onClick={cancel}>
            キャンセル
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => setConfirmed(true)}
          >
            入力に進む
          </button>
        </div>
      </Dialog>
    );
  }
  return (
    <CorrectionForm
      date={date}
      punches={record?.punches ?? []}
      target={target}
      reasonLabel="修正理由"
      confirmTitle="勤怠修正の確認"
      sendLabel="修正する"
      send={(inputs, reason) =>
        correctAttendance(user.id, date, inputs, reason)
      }
      onSent={() => onComplete('勤怠記録を修正しました。')}
      onCancel={cancel}
      onReject={onReject}
    >
      {isOwn && <p>対象は自分自身の勤怠記録です。</p>}
      {pendingRequest && (
        <section className="overlap">
          <p>
            対象日に未処理の勤怠修正申請があります。直接修正しても、この申請の処理状態は変わりません。
          </p>
          <dl className="definition-list">
            <dt>申請された打刻</dt>
            <dd>
              <PunchList
                punches={pendingRequest.corrected_punches}
                date={date}
              />
            </dd>
            <dt>申請理由</dt>
            <dd className="multiline">{pendingRequest.request_reason}</dd>
          </dl>
        </section>
      )}
      {record && (
        <section>
          <h2>修正履歴</h2>
          {histories.kind === 'loaded' ? (
            <CorrectionHistories histories={histories.value} date={date} />
          ) : (
            <p>{histories.message}</p>
          )}
        </section>
      )}
    </CorrectionForm>
  );
}

interface ManagerAttendanceProps {
  /** ログインしているユーザーの ID。自分自身の勤怠記録を見分けるのに使う。 */
  userId: number;
  /** 修正する従業員の ID。URL で指定されていなければ null。 */
  targetUserId: number | null;
  /** 対象日。URL で指定されていなければ空。 */
  date: string;
  from: AttendanceOrigin;
  /** 修正またはキャンセルの完了を渡す。 */
  onComplete: (message: string) => void;
}

function TargetAttendance({
  user,
  date,
  isOwn,
  from,
  onComplete,
}: {
  user: ManagedUser;
  date: string;
  isOwn: boolean;
  from: AttendanceOrigin;
  onComplete: (message: string) => void;
}) {
  const [attendance, setAttendance] =
    useState<LoadResult<ManagedAttendance> | null>(null);
  const [rejected, setRejected] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void fetchManagedAttendance(user.id, date).then((result) => {
      if (active) setAttendance(result);
    });
    return () => {
      active = false;
    };
  }, [user.id, date]);

  if (rejected) return <Notice message={rejected} from={from} />;
  if (!attendance) return <p className="card">読み込み中です。</p>;
  if (attendance.kind === 'failed') {
    return <Notice message={attendance.message} from={from} />;
  }
  return (
    <AttendanceForm
      user={user}
      date={date}
      isOwn={isOwn}
      attendance={attendance.value}
      onComplete={onComplete}
      onReject={setRejected}
    />
  );
}

/** 勤怠管理者の勤怠修正画面 (UC-210)。従業員と対象日ごとに描画し直す。 */
export function ManagerAttendance({
  userId,
  targetUserId,
  date,
  from,
  onComplete,
}: ManagerAttendanceProps) {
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
    return <Notice message={directory.message} from={from} />;
  }
  const { units, users } = directory.value;
  if (units.length === 0) {
    return <p className="card">管理先が割り当てられていません。</p>;
  }
  if (targetUserId === null || !date) {
    return (
      <section className="card">
        <TargetForm
          users={users}
          from={from}
          onCancel={() => onComplete(CANCELLED_MESSAGE)}
        />
      </section>
    );
  }
  const error = targetError(targetUserId, date, users, dateInJapan(new Date()));
  const user = users.find(({ id }) => id === targetUserId);
  if (error || !user) return <Notice message={error ?? ''} from={from} />;
  return (
    <TargetAttendance
      user={user}
      date={date}
      isOwn={user.id === userId}
      from={from}
      onComplete={onComplete}
    />
  );
}
