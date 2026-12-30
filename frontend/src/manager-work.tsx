import { useEffect, useState, type SubmitEvent } from 'react';
import type { AttendanceCorrectionHistory } from './api/generated/model';
import {
  fetchCorrectionHistories,
  formatMinutes,
  type LoadResult,
} from './attendance';
import { formatDateWithWeekday } from './calendar';
import { CorrectionHistories } from './correction-histories';
import { Dialog } from './dialog';
import {
  changeFilter,
  fetchManagedDirectory,
  managedUserName,
  type ManagedDirectory,
} from './managed';
import { attendancePath } from './managed-attendance';
import { ManagedUserFields } from './managed-user-fields';
import { TargetPicker } from './manager-attendance';
import { ATTENDANCE_STATUS_LABELS, formatShiftTime } from './punch';
import { PunchList } from './punch-list';
import {
  fetchWorks,
  judgementLabels,
  OVERTIME_WARNING_LABELS,
  workFilterError,
  worksCsv,
  type UserWork,
  type WorkDay,
  type WorkFilter,
} from './work';

function WorkFilterForm({
  directory,
  initial,
  onSubmit,
}: {
  directory: ManagedDirectory;
  initial: WorkFilter;
  onSubmit: (filter: WorkFilter) => void;
}) {
  const [filter, setFilter] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const change = (next: Partial<WorkFilter>) =>
    setFilter(changeFilter(filter, next, directory.users));

  function handleSubmit(event: SubmitEvent) {
    event.preventDefault();
    const nextError = workFilterError(filter);
    setError(nextError);
    if (!nextError) onSubmit({ ...filter });
  }

  return (
    <form className="card period-form" noValidate onSubmit={handleSubmit}>
      <label className="field">
        開始日
        <input
          type="date"
          required
          value={filter.from}
          onChange={(event) => change({ from: event.target.value })}
        />
      </label>
      <label className="field">
        終了日
        <input
          type="date"
          required
          value={filter.to}
          onChange={(event) => change({ to: event.target.value })}
        />
      </label>
      <ManagedUserFields
        directory={directory}
        filter={filter}
        onChange={change}
      />
      <button type="submit" className="btn btn-primary">
        表示する
      </button>
      <p className="form-error" role="alert">
        {error}
      </p>
    </form>
  );
}

/** 一覧と詳細の両方に載せる項目。 */
function DaySummary({ day }: { day: WorkDay }) {
  return (
    <dl className="definition-list">
      <dt>公開済みシフト</dt>
      <dd>{day.shifts.map(formatShiftTime).join('、') || 'なし'}</dd>
      <dt>打刻</dt>
      <dd>
        <PunchList punches={day.record?.punches ?? []} date={day.date} />
      </dd>
      <dt>休憩時間</dt>
      <dd>{formatMinutes(day.record?.break_minutes ?? 0)}</dd>
      <dt>勤務時間</dt>
      <dd>{formatMinutes(day.record?.work_minutes ?? 0)}</dd>
      <dt>判定</dt>
      <dd>{judgementLabels(day.judgement).join('、') || 'なし'}</dd>
    </dl>
  );
}

function DayDialog({
  work: { user },
  day,
  directory: { users },
  onClose,
}: {
  work: UserWork;
  day: WorkDay;
  directory: ManagedDirectory;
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
      <p>{managedUserName(user, users)}</p>
      <DaySummary day={day} />
      <h3>修正履歴</h3>
      {histories === null && <p>読み込み中です。</p>}
      {histories?.kind === 'failed' && <p>{histories.message}</p>}
      {histories?.kind === 'loaded' && (
        <CorrectionHistories histories={histories.value} date={day.date} />
      )}
      <div className="dialog-actions">
        <button type="button" className="btn" onClick={onClose}>
          閉じる
        </button>
        {user.deleted_at === null && (
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              window.location.hash = attendancePath(user.id, day.date, 'work');
            }}
          >
            勤怠を修正する
          </button>
        )}
      </div>
    </Dialog>
  );
}

function UserWorkCard({
  work: { user, summary, days },
  directory: { users },
  onSelect,
}: {
  work: UserWork;
  directory: ManagedDirectory;
  onSelect: (day: WorkDay) => void;
}) {
  const name = managedUserName(user, users);
  return (
    <section className="card">
      <div className="day-head">
        <h2>{name}</h2>
        <span className="status-chip">
          {ATTENDANCE_STATUS_LABELS[user.attendance_status]}
        </span>
      </div>
      <dl className="definition-list">
        <dt>所属単位</dt>
        <dd>{user.organization_unit.name}</dd>
        <dt>期間の勤務時間</dt>
        <dd>{formatMinutes(summary.work_minutes)}</dd>
        <dt>期間の残業時間</dt>
        <dd>{formatMinutes(summary.overtime_minutes)}</dd>
        <dt>遅刻・早退・欠勤</dt>
        <dd>
          {summary.late_count} 件・{summary.early_leave_count} 件・
          {summary.absence_count} 件
        </dd>
      </dl>
      {summary.overtime_warning && (
        <p className="overlap">
          36協定：{OVERTIME_WARNING_LABELS[summary.overtime_warning]}
          （当月の残業時間{' '}
          {formatMinutes(summary.current_month_overtime_minutes)}）
        </p>
      )}
      {days.length === 0 ? (
        <p>指定した期間の勤怠記録と公開済みシフトはありません。</p>
      ) : (
        <ul className="plain-list history-list">
          {days.map((day) => (
            <li key={day.date}>
              <div className="day-head">
                <h3>{formatDateWithWeekday(day.date)}</h3>
                <button
                  type="button"
                  className="btn"
                  aria-label={`${name}の${formatDateWithWeekday(day.date)}の詳細`}
                  onClick={() => onSelect(day)}
                >
                  詳細
                </button>
              </div>
              <DaySummary day={day} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function downloadCsv(works: UserWork[]) {
  const url = URL.createObjectURL(
    new Blob([worksCsv(works)], { type: 'text/csv;charset=utf-8' }),
  );
  const link = document.createElement('a');
  link.href = url;
  link.download = 'kinchan-勤務実態.csv';
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

function Works({
  directory,
  filter,
  initialNotice,
  onFilterChange,
}: {
  directory: ManagedDirectory;
  filter: WorkFilter;
  initialNotice: string | null;
  onFilterChange: (filter: WorkFilter) => void;
}) {
  const [notice, setNotice] = useState(initialNotice);
  // 取得した条件も持ち、別の条件の結果を表示しないようにする
  const [loaded, setLoaded] = useState<{
    filter: WorkFilter;
    result: LoadResult<UserWork[]>;
  } | null>(null);
  const [selected, setSelected] = useState<{
    work: UserWork;
    day: WorkDay;
  } | null>(null);

  useEffect(() => {
    let active = true;
    void fetchWorks(filter).then((result) => {
      if (active) setLoaded({ filter, result });
    });
    return () => {
      active = false;
    };
  }, [filter]);

  const result = loaded?.filter === filter ? loaded.result : null;
  const works = result?.kind === 'loaded' ? result.value : [];
  return (
    <div className="stack">
      <div role="status">{notice && <p className="card">{notice}</p>}</div>
      <WorkFilterForm
        directory={directory}
        initial={filter}
        onSubmit={(next) => {
          setNotice(null);
          onFilterChange(next);
        }}
      />
      <div className="row-actions row-actions-start">
        <TargetPicker
          users={directory.users}
          from="work"
          onCancel={setNotice}
        />
        {works.length > 0 && (
          <button
            type="button"
            className="btn"
            onClick={() => downloadCsv(works)}
          >
            集計をCSV出力する
          </button>
        )}
      </div>
      <div className="stack" aria-live="polite">
        {result === null && <p className="card">読み込み中です。</p>}
        {result?.kind === 'failed' && <p className="card">{result.message}</p>}
        {result?.kind === 'loaded' && works.length === 0 && (
          <p className="card">条件に合う従業員はいません。</p>
        )}
        {works.map((work) => (
          <UserWorkCard
            key={work.user.id}
            work={work}
            directory={directory}
            onSelect={(day) => setSelected({ work, day })}
          />
        ))}
      </div>
      {selected && (
        <DayDialog
          {...selected}
          directory={directory}
          onClose={() => setSelected(null)}
        />
      )}
    </div>
  );
}

/** 勤怠管理者の勤務実態画面 (UC-211)。 */
export function ManagerWork(props: {
  /** 勤怠修正画面から戻っても同じ条件で表示するため、画面の外で持つ。 */
  filter: WorkFilter;
  onFilterChange: (filter: WorkFilter) => void;
  initialNotice: string | null;
}) {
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
  return <Works {...props} directory={directory.value} />;
}
