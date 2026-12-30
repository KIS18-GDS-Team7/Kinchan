import { useEffect, useState, type SubmitEvent } from 'react';
import type { AttendanceCorrectionHistory, Punch } from './api/generated/model';
import {
  canRequestCorrection,
  fetchAttendanceDays,
  fetchCorrectionHistories,
  formatMinutes,
  formatPunchTime,
  periodError,
  REQUEST_STATUS_LABELS,
  type AttendanceDay,
  type LoadResult,
} from './attendance';
import {
  dateInJapan,
  formatDateTime,
  formatDateWithWeekday,
  monthPeriod,
  type Period,
} from './calendar';
import { Dialog } from './dialog';
import { formatShiftTime, PUNCH_LABELS } from './punch';

function openCorrection(date: string) {
  window.location.hash = `/emp/correction?date=${date}`;
}

function PunchList({ punches, date }: { punches: Punch[]; date: string }) {
  if (punches.length === 0) return <>なし</>;
  return (
    <ul className="punch-list">
      {punches.map((punch) => (
        <li key={`${punch.punched_at}-${punch.type}`}>
          <span>{PUNCH_LABELS[punch.type]}</span>
          <span>{formatPunchTime(punch.punched_at, date)}</span>
        </li>
      ))}
    </ul>
  );
}

function shiftsText(day: AttendanceDay): string {
  return day.shifts.map(formatShiftTime).join('、') || 'なし';
}

/** 一覧と詳細の両方に載せる項目。 */
function DaySummary({ day }: { day: AttendanceDay }) {
  return (
    <dl className="definition-list">
      <dt>シフト</dt>
      <dd>{shiftsText(day)}</dd>
      <dt>打刻</dt>
      <dd>
        <PunchList punches={day.record?.punches ?? []} date={day.date} />
      </dd>
      <dt>休憩時間</dt>
      <dd>{formatMinutes(day.record?.break_minutes ?? 0)}</dd>
      <dt>勤務時間</dt>
      <dd>{formatMinutes(day.record?.work_minutes ?? 0)}</dd>
    </dl>
  );
}

function Histories({
  histories,
  date,
}: {
  histories: AttendanceCorrectionHistory[];
  date: string;
}) {
  if (histories.length === 0) return <p>修正履歴はありません。</p>;
  return (
    <ul className="plain-list history-list">
      {histories.map((history) => (
        <li key={history.id}>
          <dl className="definition-list">
            <dt>修正日時</dt>
            <dd>{formatDateTime(new Date(history.corrected_at))}</dd>
            <dt>修正者</dt>
            <dd>{history.corrector.name}</dd>
            <dt>根拠</dt>
            <dd>
              {history.request === null
                ? '勤怠管理者の直接の修正'
                : '勤怠修正申請'}
            </dd>
            <dt>修正理由</dt>
            <dd>{history.correction_reason}</dd>
            <dt>修正前の打刻</dt>
            <dd>
              <PunchList punches={history.replaced_punches} date={date} />
            </dd>
          </dl>
        </li>
      ))}
    </ul>
  );
}

function DayDialog({
  day,
  onClose,
}: {
  day: AttendanceDay;
  onClose: () => void;
}) {
  const recordId = day.record?.id;
  const [histories, setHistories] = useState<LoadResult<
    AttendanceCorrectionHistory[]
  > | null>(recordId === undefined ? { kind: 'loaded', value: [] } : null);

  useEffect(() => {
    if (recordId === undefined) return;
    let active = true;
    void fetchCorrectionHistories(recordId).then((result) => {
      if (active) setHistories(result);
    });
    return () => {
      active = false;
    };
  }, [recordId]);

  return (
    <Dialog
      title={`${formatDateWithWeekday(day.date)}の勤怠記録`}
      onClose={onClose}
    >
      <DaySummary day={day} />
      <h3>修正履歴</h3>
      {histories === null && <p>読み込み中です。</p>}
      {histories?.kind === 'failed' && <p>{histories.message}</p>}
      {histories?.kind === 'loaded' && (
        <Histories histories={histories.value} date={day.date} />
      )}
      <div className="dialog-actions">
        <button type="button" className="btn" onClick={onClose}>
          閉じる
        </button>
        {canRequestCorrection(day.date, dateInJapan(new Date())) && (
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => openCorrection(day.date)}
          >
            勤怠修正を申請する
          </button>
        )}
      </div>
    </Dialog>
  );
}

function TargetDateDialog({ onClose }: { onClose: () => void }) {
  const today = dateInJapan(new Date());
  const [date, setDate] = useState(today);

  function handleSubmit(event: SubmitEvent) {
    event.preventDefault();
    openCorrection(date);
  }

  return (
    <Dialog title="申請の対象日を指定する" onClose={onClose}>
      <form onSubmit={handleSubmit}>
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
        <div className="dialog-actions">
          <button type="button" className="btn" onClick={onClose}>
            キャンセル
          </button>
          <button type="submit" className="btn btn-primary">
            打刻を入力する
          </button>
        </div>
      </form>
    </Dialog>
  );
}

function PeriodForm({
  initial,
  onSubmit,
}: {
  initial: Period;
  onSubmit: (period: Period) => void;
}) {
  const [period, setPeriod] = useState(initial);
  const [error, setError] = useState<string | null>(null);

  function handleSubmit(event: SubmitEvent) {
    event.preventDefault();
    const nextError = periodError(period);
    setError(nextError);
    if (!nextError) onSubmit(period);
  }

  return (
    <form className="period-form" noValidate onSubmit={handleSubmit}>
      <label className="field">
        開始日
        <input
          type="date"
          required
          value={period.from}
          onChange={(event) =>
            setPeriod({ ...period, from: event.target.value })
          }
        />
      </label>
      <label className="field">
        終了日
        <input
          type="date"
          required
          value={period.to}
          onChange={(event) => setPeriod({ ...period, to: event.target.value })}
        />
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

function DayList({
  days,
  onSelect,
}: {
  days: AttendanceDay[];
  onSelect: (day: AttendanceDay) => void;
}) {
  if (days.length === 0) {
    return (
      <p className="card">
        指定した期間の勤怠記録と公開済みシフトはありません。
      </p>
    );
  }
  return (
    <ul className="plain-list day-list">
      {days.map((day) => (
        <li key={day.date} className="card">
          <div className="day-head">
            <h2>{formatDateWithWeekday(day.date)}</h2>
            <button
              type="button"
              className="btn"
              aria-label={`${formatDateWithWeekday(day.date)}の詳細`}
              onClick={() => onSelect(day)}
            >
              詳細
            </button>
          </div>
          <DaySummary day={day} />
          {day.requests.length > 0 && (
            <p>
              勤怠修正申請：
              {day.requests
                .map((request) => REQUEST_STATUS_LABELS[request.status])
                .join('、')}
            </p>
          )}
        </li>
      ))}
    </ul>
  );
}

/** 従業員の勤怠記録画面 (UC-313)。 */
export function EmployeeAttendance({
  hasOrganizationUnit,
}: {
  hasOrganizationUnit: boolean;
}) {
  const [period, setPeriod] = useState(() =>
    monthPeriod(dateInJapan(new Date()).slice(0, 7)),
  );
  // 取得した期間も持ち、別の期間の結果を表示しないようにする
  const [loaded, setLoaded] = useState<{
    period: Period;
    result: LoadResult<AttendanceDay[]>;
  } | null>(null);
  const [selected, setSelected] = useState<AttendanceDay | null>(null);
  const [choosingDate, setChoosingDate] = useState(false);

  useEffect(() => {
    if (!hasOrganizationUnit) return;
    let active = true;
    void fetchAttendanceDays(period).then((result) => {
      if (active) setLoaded({ period, result });
    });
    return () => {
      active = false;
    };
  }, [period, hasOrganizationUnit]);

  if (!hasOrganizationUnit) {
    return (
      <p className="card">
        所属が設定されていないため、勤怠記録を表示できません。
      </p>
    );
  }
  const result = loaded?.period === period ? loaded.result : null;
  return (
    <div className="stack">
      <section className="card">
        <PeriodForm
          initial={period}
          onSubmit={(next) => setPeriod({ ...next })}
        />
        <button
          type="button"
          className="btn"
          onClick={() => setChoosingDate(true)}
        >
          日付を指定して勤怠修正を申請する
        </button>
      </section>
      <div aria-live="polite">
        {result === null && <p className="card">読み込み中です。</p>}
        {result?.kind === 'failed' && <p className="card">{result.message}</p>}
        {result?.kind === 'loaded' && (
          <DayList days={result.value} onSelect={setSelected} />
        )}
      </div>
      {selected && (
        <DayDialog day={selected} onClose={() => setSelected(null)} />
      )}
      {choosingDate && (
        <TargetDateDialog onClose={() => setChoosingDate(false)} />
      )}
    </div>
  );
}
