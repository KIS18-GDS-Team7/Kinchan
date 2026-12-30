import { useEffect, useState } from 'react';
import type { Notification, OrganizationUnit } from './api/generated/model';
import type { LoadResult } from './attendance';
import { formatDateTime } from './calendar';
import { Dialog } from './dialog';
import { DayDialog } from './employee-attendance';
import { CorrectionDialog } from './employee-corrections';
import { ChangeDialog } from './employee-shift-change';
import { PreferenceDialog } from './employee-shift-preferences';
import { ShiftDialog } from './employee-shifts';
import {
  fetchNotifications,
  fetchRelatedTarget,
  TARGET_LABELS,
  targetRef,
  type RelatedTarget,
  type TargetRef,
} from './notifications';

type OwnTarget = Exclude<RelatedTarget, { type: 'MANAGED' }>;

function NotificationDialog({
  notification,
  userId,
  onClose,
  onOpenTarget,
}: {
  notification: Notification;
  userId: number;
  onClose: () => void;
  onOpenTarget: (target: OwnTarget) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const target = targetRef(notification);

  async function open(ref: TargetRef) {
    setBusy(true);
    setError(null);
    const result = await fetchRelatedTarget(ref, userId);
    setBusy(false);
    if (result.kind === 'failed') setError(result.message);
    else if (result.value.type === 'MANAGED') {
      window.location.hash = result.value.path;
    } else onOpenTarget(result.value);
  }

  return (
    <Dialog
      title="通知"
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <dl className="definition-list">
        <dt>内容</dt>
        <dd className="multiline">{notification.content}</dd>
        <dt>作成日時</dt>
        <dd>{formatDateTime(new Date(notification.created_at))}</dd>
      </dl>
      <p className="form-error" role="alert">
        {error}
      </p>
      <div className="dialog-actions">
        <button type="button" className="btn" disabled={busy} onClick={onClose}>
          閉じる
        </button>
        {target && (
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy}
            onClick={() => void open(target)}
          >
            関連する{TARGET_LABELS[target.type]}
          </button>
        )}
      </div>
    </Dialog>
  );
}

interface NotificationListProps {
  user: { id: number; name: string };
  organizationUnit: OrganizationUnit | null;
}

/** 関連する対象の詳細。それぞれの一覧画面と同じダイアログを表示する。 */
function TargetDialog({
  target,
  user,
  organizationUnit,
  onClose,
  onFinish,
}: NotificationListProps & {
  target: OwnTarget;
  onClose: () => void;
  onFinish: (message: string | null) => void;
}) {
  const common = { organizationUnit, onClose, onFinish };
  switch (target.type) {
    case 'SHIFT':
      return (
        <ShiftDialog
          id={target.id}
          userId={user.id}
          organizationUnit={organizationUnit}
          onClose={onClose}
        />
      );
    case 'SHIFT_PREFERENCE':
      return (
        <PreferenceDialog
          id={target.id}
          period={target.period}
          userName={user.name}
          {...common}
        />
      );
    case 'ATTENDANCE_CORRECTION_REQUEST':
      return <CorrectionDialog id={target.id} date={target.date} {...common} />;
    case 'SHIFT_RESCHEDULE_REQUEST':
      return <ChangeDialog id={target.id} userName={user.name} {...common} />;
    case 'ATTENDANCE_RECORD':
      return <DayDialog day={target.day} onClose={onClose} />;
  }
}

/** 通知画面 (UC-317)。従業員・勤怠管理者・マスタ管理者の画面で共通。 */
export function NotificationList({
  user,
  organizationUnit,
}: NotificationListProps) {
  const [result, setResult] = useState<LoadResult<Notification[]> | null>(null);
  const [selected, setSelected] = useState<Notification | null>(null);
  const [target, setTarget] = useState<OwnTarget | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void fetchNotifications().then((next) => {
      if (active) setResult(next);
    });
    return () => {
      active = false;
    };
  }, []);

  if (!result) return <p className="card">読み込み中です。</p>;
  if (result.kind === 'failed') return <p className="card">{result.message}</p>;
  return (
    <div className="stack">
      <div role="status">{notice && <p className="card">{notice}</p>}</div>
      {result.value.length === 0 ? (
        <p className="card">あなた宛ての通知はありません。</p>
      ) : (
        <section className="card">
          <h2>{result.value.length}件の通知</h2>
          <ul className="plain-list notification-list">
            {result.value.map((notification) => (
              <li key={notification.id}>
                <div>
                  <p className="multiline">{notification.content}</p>
                  <time dateTime={notification.created_at}>
                    {formatDateTime(new Date(notification.created_at))}
                  </time>
                </div>
                <button
                  type="button"
                  className="btn"
                  aria-label={`「${notification.content}」の詳細`}
                  onClick={() => {
                    setNotice(null);
                    setSelected(notification);
                  }}
                >
                  詳細
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {selected && (
        <NotificationDialog
          notification={selected}
          userId={user.id}
          onClose={() => setSelected(null)}
          onOpenTarget={(next) => {
            setSelected(null);
            setTarget(next);
          }}
        />
      )}
      {target && (
        <TargetDialog
          target={target}
          user={user}
          organizationUnit={organizationUnit}
          onClose={() => setTarget(null)}
          onFinish={(message) => {
            setTarget(null);
            setNotice(message);
          }}
        />
      )}
    </div>
  );
}
