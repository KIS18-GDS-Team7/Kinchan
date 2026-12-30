import type { ReactNode } from 'react';
import { formatMinutes, type LoadResult } from './attendance';
import {
  fetchOvertimeWarnings,
  fetchPendingCounts,
  fetchTodayWorks,
  type PendingCounts,
} from './manager-summary';
import { SCREENS } from './navigation';
import { ATTENDANCE_STATUS_LABELS, formatShiftTime } from './punch';
import { useLoaded } from './use-loaded';
import { OVERTIME_WARNING_LABELS } from './work';

const REQUESTS: ReadonlyArray<[path: string, key: keyof PendingCounts]> = [
  ['/mgr/hopes', 'preferences'],
  ['/mgr/corrections', 'corrections'],
  ['/mgr/shift-changes', 'shiftChanges'],
];

/** 取得中と取得の失敗を表示し、取得できたら中身を表示する。 */
function Loaded<Value>({
  result,
  children,
}: {
  result: LoadResult<Value> | null;
  children: (value: Value) => ReactNode;
}) {
  if (!result) return <p>読み込み中です。</p>;
  if (result.kind === 'failed') return <p>{result.message}</p>;
  return children(result.value);
}

function PendingCard() {
  const counts = useLoaded(fetchPendingCounts);
  return (
    <section className="card">
      <h2>未処理の申請</h2>
      {/* 件数を取得できなくても、一覧には移動できるようにする */}
      <ul className="plain-list">
        {REQUESTS.map(([path, key]) => (
          <li key={path}>
            <a href={`#${path}`}>{SCREENS[path]?.title}</a>
            {counts?.kind === 'loaded' && <span>{counts.value[key]} 件</span>}
          </li>
        ))}
      </ul>
      {counts?.kind === 'failed' && <p>{counts.message}</p>}
    </section>
  );
}

function WarningCard() {
  const warnings = useLoaded(fetchOvertimeWarnings);
  if (!warnings || (warnings.kind === 'loaded' && !warnings.value.length)) {
    return null;
  }
  return (
    <section className="card">
      <h2>36協定の警告</h2>
      <Loaded result={warnings}>
        {(summaries) => (
          <ul className="plain-list history-list">
            {summaries.map((summary) => (
              <li key={summary.user.id}>
                {summary.user.name}：
                {summary.overtime_warning &&
                  OVERTIME_WARNING_LABELS[summary.overtime_warning]}
                （当月の残業時間{' '}
                {formatMinutes(summary.current_month_overtime_minutes)}）
              </li>
            ))}
          </ul>
        )}
      </Loaded>
    </section>
  );
}

function TodayCard() {
  const works = useLoaded(fetchTodayWorks);
  return (
    <section className="card">
      <h2>本日の勤務状況</h2>
      <Loaded result={works}>
        {(value) =>
          value.length === 0 ? (
            <p>管理先の従業員はいません。</p>
          ) : (
            <ul className="plain-list history-list">
              {value.map(({ user, shifts }) => (
                <li key={user.id}>
                  <div className="day-head">
                    <h3>{user.name}</h3>
                    <span className="status-chip">
                      {ATTENDANCE_STATUS_LABELS[user.attendance_status]}
                    </span>
                  </div>
                  <dl className="definition-list">
                    <dt>所属単位</dt>
                    <dd>{user.organization_unit.name}</dd>
                    <dt>本日のシフト</dt>
                    <dd>{shifts.map(formatShiftTime).join('、') || 'なし'}</dd>
                  </dl>
                </li>
              ))}
            </ul>
          )
        }
      </Loaded>
      <ul className="plain-list">
        <li>
          <a href="#/mgr/work">勤務実態を表示する</a>
        </li>
        <li>
          <a href="#/mgr/shifts">シフト管理を開く</a>
        </li>
      </ul>
    </section>
  );
}

/** 勤怠管理者のホーム画面。 */
export function ManagerHome() {
  return (
    <div className="stack">
      <PendingCard />
      <WarningCard />
      <TodayCard />
    </div>
  );
}
