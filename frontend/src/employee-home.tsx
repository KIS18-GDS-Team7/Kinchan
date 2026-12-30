import { useEffect, useRef, useState } from 'react';
import type {
  AttendanceStatus,
  OrganizationUnit,
  PunchType,
  Shift,
} from './api/generated/model';
import { dateInJapan, formatDateTime } from './calendar';
import { SCREENS } from './navigation';
import {
  ATTENDANCE_STATUS_LABELS,
  AVAILABLE_PUNCHES,
  fetchShiftsOn,
  formatShiftTime,
  PUNCH_LABELS,
  recordPunch,
  requestPunch,
  type PunchOutcome,
} from './punch';

const REQUEST_PATHS = [
  '/emp/corrections',
  '/emp/hopes',
  '/emp/shift-change',
] as const;
const SHORTCUT_PATHS = [
  '/emp/shifts',
  '/emp/attendance',
  '/emp/notifications',
] as const;

function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

interface NoShiftDialogProps {
  onConfirm: () => void;
  onCancel: () => void;
}

function NoShiftDialog({ onConfirm, onCancel }: NoShiftDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  return (
    <dialog
      ref={dialog}
      className="dialog"
      aria-labelledby="no-shift-title"
      onCancel={onCancel}
    >
      <h2 id="no-shift-title">本日の公開済みシフトがありません</h2>
      <p>このまま出勤を打刻しますか？</p>
      <div className="dialog-actions">
        <button type="button" className="btn" onClick={onCancel}>
          キャンセル
        </button>
        <button type="button" className="btn btn-primary" onClick={onConfirm}>
          出勤を打刻する
        </button>
      </div>
    </dialog>
  );
}

type TodayShifts =
  | { date: string; kind: 'loaded'; shifts: Shift[] }
  | { date: string; kind: 'failed' };

function useTodayShifts(today: string): TodayShifts | null {
  const [state, setState] = useState<TodayShifts | null>(null);
  useEffect(() => {
    let active = true;
    fetchShiftsOn(today).then(
      (shifts) => {
        if (active) setState({ date: today, kind: 'loaded', shifts });
      },
      () => {
        if (active) setState({ date: today, kind: 'failed' });
      },
    );
    return () => {
      active = false;
    };
  }, [today]);
  return state?.date === today ? state : null;
}

function TodayShiftsCard({ state }: { state: TodayShifts | null }) {
  return (
    <section className="card">
      <h2>本日のシフト</h2>
      {state === null && <p>読み込み中です。</p>}
      {state?.kind === 'failed' && <p>シフトを取得できませんでした。</p>}
      {state?.kind === 'loaded' &&
        (state.shifts.length === 0 ? (
          <p>本日の公開済みシフトはありません。</p>
        ) : (
          <ul className="plain-list">
            {state.shifts.map((shift) => (
              <li key={shift.id}>{formatShiftTime(shift)}</li>
            ))}
          </ul>
        ))}
    </section>
  );
}

function LinksCard({
  title,
  paths,
}: {
  title: string;
  paths: readonly string[];
}) {
  return (
    <section className="card">
      <h2>{title}</h2>
      <ul className="plain-list">
        {paths.map((path) => (
          <li key={path}>
            <a href={`#${path}`}>{SCREENS[path]?.title}</a>
          </li>
        ))}
      </ul>
    </section>
  );
}

interface EmployeeHomeProps {
  organizationUnit: OrganizationUnit | null;
  attendanceStatus: AttendanceStatus;
  onAttendanceStatusChange: (status: AttendanceStatus) => void;
}

/** 従業員のホーム画面 (UC-304・UC-312)。 */
export function EmployeeHome({
  organizationUnit,
  attendanceStatus,
  onAttendanceStatusChange,
}: EmployeeHomeProps) {
  const now = useNow();
  const today = dateInJapan(now);
  const todayShifts = useTodayShifts(today);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [message, setMessage] = useState('');
  const [date, time] = formatDateTime(now).split(' ');

  async function punch(send: () => Promise<PunchOutcome>) {
    setBusy(true);
    setConfirming(false);
    setMessage('');
    const outcome = await send();
    setBusy(false);
    if (outcome.kind === 'noShift') {
      setConfirming(true);
    } else if (outcome.kind === 'failed') {
      setMessage(outcome.message);
    } else {
      const { type, punched_at, attendance_status } = outcome.result;
      onAttendanceStatusChange(attendance_status);
      setMessage(
        `${PUNCH_LABELS[type]}を打刻しました（${formatDateTime(new Date(punched_at))}）。勤務ステータスは「${ATTENDANCE_STATUS_LABELS[attendance_status]}」です。`,
      );
    }
  }

  const handlePunch = (type: PunchType) =>
    void punch(() => requestPunch(type, dateInJapan(new Date())));

  return (
    <div className="stack">
      <section className="card clock-card">
        <h2>打刻</h2>
        <p className="clock-time">{time}</p>
        <p>{date}</p>
        <dl className="clock-summary">
          <div>
            <dt>勤務ステータス</dt>
            <dd>{ATTENDANCE_STATUS_LABELS[attendanceStatus]}</dd>
          </div>
          <div>
            <dt>所属単位</dt>
            <dd>{organizationUnit?.name ?? '未設定'}</dd>
          </div>
        </dl>
        <div className="punch-actions">
          {AVAILABLE_PUNCHES[attendanceStatus].map((type) => (
            <button
              key={type}
              type="button"
              className="punch-btn"
              disabled={busy || confirming || !organizationUnit}
              onClick={() => handlePunch(type)}
            >
              {PUNCH_LABELS[type]}
            </button>
          ))}
        </div>
        <p className="punch-message" role="status">
          {organizationUnit
            ? message
            : '所属が設定されていないため、打刻できません。'}
        </p>
      </section>
      <TodayShiftsCard state={todayShifts} />
      <LinksCard title="申請" paths={REQUEST_PATHS} />
      <LinksCard title="ショートカット" paths={SHORTCUT_PATHS} />
      {confirming && (
        <NoShiftDialog
          onConfirm={() => void punch(() => recordPunch('CLOCK_IN'))}
          onCancel={() => {
            setConfirming(false);
            setMessage('打刻をキャンセルしました。');
          }}
        />
      )}
    </div>
  );
}
