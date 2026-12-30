import { useEffect, useRef, useState } from 'react';
import type { Shift, ShiftPreferencePeriod } from './api/generated/model';
import type { LoadResult } from './attendance';
import {
  dateInJapan,
  datesInPeriod,
  formatDateWithWeekday,
  initialDay,
  type Period,
} from './calendar';
import {
  fetchManagedDirectory,
  managedUserName,
  type ManagedDirectory,
} from './managed';
import { ManagedShiftDialog } from './managed-shift-dialog';
import { PeriodRegistrationDialog } from './period-registration';
import { PeriodSelect } from './period-select';
import { PublishDialog } from './publish-dialog';
import { formatShiftTime } from './punch';
import {
  buildRoster,
  fetchRosterShifts,
  fetchUnitPeriods,
  initialPeriod,
  ROSTER_STATUS_LABELS,
  type RosterRow,
} from './roster';
import { ShiftFormDialog } from './shift-form';
import { draftShifts, NO_DRAFT_MESSAGE } from './shift-periods';
import { targetPeriod } from './shifts';

const MODES = [
  ['roster', 'シフト表'],
  ['list', '一覧'],
] as const;

function ShiftButton({
  shift,
  name,
  onSelect,
}: {
  shift: Shift;
  name: string;
  onSelect: (shift: Shift) => void;
}) {
  const time = formatShiftTime(shift);
  const status = ROSTER_STATUS_LABELS[shift.status];
  return (
    <button
      type="button"
      className={`roster-shift roster-shift-${shift.status.toLowerCase()}`}
      aria-label={`${name}、${formatDateWithWeekday(shift.work_date)}、${time}、${status}の詳細`}
      onClick={() => onSelect(shift)}
    >
      <span>{time}</span>
      <span className="roster-status">{status}</span>
    </button>
  );
}

interface ShiftViewProps {
  rows: RosterRow[];
  period: Period;
  nameOf: (row: RosterRow) => string;
  onSelect: (shift: Shift) => void;
}

/** 縦に従業員、横に日付を並べたシフト表。 */
function Roster({
  rows,
  period,
  nameOf,
  onSelect,
  day,
  today,
  onDayChange,
}: ShiftViewProps & {
  day: string;
  today: string;
  onDayChange: (day: string) => void;
}) {
  const dates = datesInPeriod(period);
  const scroll = useRef<HTMLDivElement>(null);
  const firstDay = useRef<HTMLTableCellElement>(null);

  // 対象期間の途中の日が最初に選ばれるので、その列が見える位置から表示する
  useEffect(() => {
    if (!scroll.current || !firstDay.current) return;
    const names = scroll.current.querySelector('th');
    scroll.current.scrollLeft +=
      firstDay.current.getBoundingClientRect().left -
      (names?.getBoundingClientRect().right ?? 0);
  }, []);
  const [firstDate] = useState(day);

  return (
    // キーボードでも横にスクロールできるよう、フォーカスを受け取れるようにする
    <div
      ref={scroll}
      className="roster-scroll"
      role="region"
      aria-label="シフト表"
      tabIndex={0}
    >
      <table className="roster">
        <thead>
          <tr>
            <th scope="col">従業員</th>
            {dates.map((date) => (
              <th
                key={date}
                ref={date === firstDate ? firstDay : undefined}
                scope="col"
              >
                <button
                  type="button"
                  className="roster-date"
                  aria-label={`${formatDateWithWeekday(date)}を勤務日に選択する`}
                  aria-pressed={date === day}
                  aria-current={date === today ? 'date' : undefined}
                  onClick={() => onDayChange(date)}
                >
                  {Number(date.slice(5, 7))}/{Number(date.slice(8))}
                  <span>{formatDateWithWeekday(date).slice(-3)}</span>
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.user.id}>
              <th scope="row">{nameOf(row)}</th>
              {dates.map((date) => {
                const shifts = row.shifts.filter(
                  (shift) => shift.work_date === date,
                );
                return (
                  <td key={date}>
                    {shifts.length === 0
                      ? '—'
                      : shifts.map((shift) => (
                          <ShiftButton
                            key={shift.id}
                            shift={shift}
                            name={nameOf(row)}
                            onSelect={onSelect}
                          />
                        ))}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** 日ごとのシフトの一覧。シフトの無い日は表示しない。 */
function ShiftList({ rows, period, nameOf, onSelect }: ShiftViewProps) {
  const dates = datesInPeriod(period).filter((date) =>
    rows.some(({ shifts }) => shifts.some((shift) => shift.work_date === date)),
  );
  return dates.map((date) => (
    <section key={date} className="selected-day">
      <h3>{formatDateWithWeekday(date)}</h3>
      <ul className="plain-list">
        {rows
          .map((row) => ({
            row,
            shifts: row.shifts.filter((shift) => shift.work_date === date),
          }))
          .filter(({ shifts }) => shifts.length > 0)
          .map(({ row, shifts }) => (
            <li key={row.user.id} className="shift-person">
              <span>{nameOf(row)}</span>
              <span className="shift-times">
                {shifts.map((shift) => (
                  <ShiftButton
                    key={shift.id}
                    shift={shift}
                    name={nameOf(row)}
                    onSelect={onSelect}
                  />
                ))}
              </span>
            </li>
          ))}
      </ul>
    </section>
  ));
}

/** 開いているダイアログ。 */
type Opened =
  | { kind: 'detail'; shiftId: number }
  | { kind: 'form'; before: Shift | null; workDate: string }
  | { kind: 'publish'; target: ShiftPreferencePeriod; drafts: Shift[] }
  | { kind: 'period' };

/** 選んだ対象期間のシフト。対象期間ごとに描画し直す。 */
function PeriodShifts({
  target,
  directory,
  version,
  onOpen,
  onNotice,
}: {
  target: ShiftPreferencePeriod;
  directory: ManagedDirectory;
  /** シフトを保存するたびに変わる値。変わると取得し直す。 */
  version: number;
  onOpen: (opened: Opened) => void;
  onNotice: (message: string) => void;
}) {
  const unitId = target.organization_unit.id;
  const period = targetPeriod(target);
  const { from, to } = period;
  const [today] = useState(() => dateInJapan(new Date()));
  const [day, setDay] = useState(() => initialDay(period, today));
  const [mode, setMode] = useState<(typeof MODES)[number][0]>('roster');
  const [result, setResult] = useState<LoadResult<Shift[]> | null>(null);

  useEffect(() => {
    let active = true;
    void fetchRosterShifts(unitId, { from, to }).then((next) => {
      if (active) setResult(next);
    });
    return () => {
      active = false;
    };
  }, [unitId, from, to, version]);

  if (!result) return <p className="card">読み込み中です。</p>;
  if (result.kind === 'failed') return <p className="card">{result.message}</p>;
  const view: ShiftViewProps = {
    rows: buildRoster(directory.users, unitId, result.value),
    period,
    nameOf: ({ user }) => managedUserName(user, directory.users),
    onSelect: ({ id }) => onOpen({ kind: 'detail', shiftId: id }),
  };
  const publish = () => {
    const drafts = draftShifts(result.value);
    if (drafts.length === 0) onNotice(NO_DRAFT_MESSAGE);
    else onOpen({ kind: 'publish', target, drafts });
  };
  return (
    <section className="card shifts-card">
      <div className="roster-publish">
        <button type="button" className="btn" onClick={publish}>
          下書きを公開する
        </button>
      </div>
      <div className="mode-switch" role="group" aria-label="シフトの表示形式">
        {MODES.map(([value, label]) => (
          <button
            key={value}
            type="button"
            className="btn"
            aria-pressed={mode === value}
            onClick={() => setMode(value)}
          >
            {label}
          </button>
        ))}
      </div>
      {view.rows.length === 0 && <p>この管理先に従業員はいません。</p>}
      {result.value.length === 0 && <p>この対象期間のシフトはありません。</p>}
      {mode === 'roster' && view.rows.length > 0 && (
        <>
          <Roster {...view} day={day} today={today} onDayChange={setDay} />
          <div className="roster-day">
            <span aria-live="polite">
              選択中の勤務日：{formatDateWithWeekday(day)}
            </span>
            <button
              type="button"
              className="btn"
              onClick={() =>
                onOpen({ kind: 'form', before: null, workDate: day })
              }
            >
              この日にシフトを登録する
            </button>
          </div>
        </>
      )}
      {mode === 'list' && <ShiftList {...view} />}
    </section>
  );
}

function ShiftScreen({ directory }: { directory: ManagedDirectory }) {
  const { units, users } = directory;
  const [today] = useState(() => dateInJapan(new Date()));
  const [unitId, setUnitId] = useState(units[0]?.id);
  // 取得した管理先も持ち、別の管理先の対象期間を表示しないようにする
  const [loaded, setLoaded] = useState<{
    unitId: number;
    result: LoadResult<ShiftPreferencePeriod[]>;
  } | null>(null);
  const [periodId, setPeriodId] = useState<number | null>(null);
  // 登録した対象期間は、一覧を取得し直すまで無いので、開始日で探して選ぶ
  const [registeredFrom, setRegisteredFrom] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const [opened, setOpened] = useState<Opened | null>(null);

  useEffect(() => {
    if (unitId === undefined) return;
    let active = true;
    void fetchUnitPeriods(unitId).then((result) => {
      if (active) setLoaded({ unitId, result });
    });
    return () => {
      active = false;
    };
  }, [unitId, version]);

  const unit = units.find(({ id }) => id === unitId);
  if (!unit) return <p className="card">管理先が割り当てられていません。</p>;
  const result = loaded && loaded.unitId === unitId ? loaded.result : null;
  const periods = result?.kind === 'loaded' ? result.value : [];
  const target =
    periods.find(({ id }) => id === periodId) ??
    periods.find((period) => period.target_start_date === registeredFrom) ??
    initialPeriod(periods, today);
  const open = (next: Opened) => {
    setNotice(null);
    setOpened(next);
  };
  const finish = (message: string) => {
    setOpened(null);
    setNotice(message);
    setVersion((current) => current + 1);
  };

  return (
    <div className="stack">
      <div role="status">{notice && <p className="card">{notice}</p>}</div>
      <section className="card period-form">
        <label className="field">
          管理先
          <select
            value={unit.id}
            onChange={(event) => {
              setUnitId(Number(event.target.value));
              setPeriodId(null);
              setRegisteredFrom(null);
              setNotice(null);
            }}
          >
            {units.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
        {target && (
          <PeriodSelect
            periods={periods}
            value={target.id}
            onChange={(id) => {
              setPeriodId(id);
              setNotice(null);
            }}
          />
        )}
      </section>
      <div className="row-actions row-actions-start">
        {target && (
          <button
            type="button"
            className="btn btn-primary"
            onClick={() =>
              open({ kind: 'form', before: null, workDate: today })
            }
          >
            シフトを登録する
          </button>
        )}
        <button
          type="button"
          className="btn"
          onClick={() => open({ kind: 'period' })}
        >
          対象期間・受付期間を登録する
        </button>
      </div>
      {!result && <p className="card">読み込み中です。</p>}
      {result?.kind === 'failed' && <p className="card">{result.message}</p>}
      {result?.kind === 'loaded' && !target && (
        <p className="card">対象期間が登録されていません。</p>
      )}
      {target && (
        <PeriodShifts
          key={target.id}
          target={target}
          directory={directory}
          version={version}
          onOpen={open}
          onNotice={setNotice}
        />
      )}
      {opened?.kind === 'detail' && (
        <ManagedShiftDialog
          id={opened.shiftId}
          unit={unit}
          onClose={() => setOpened(null)}
          onEdit={(before) =>
            setOpened({ kind: 'form', before, workDate: before.work_date })
          }
          onFinish={finish}
        />
      )}
      {opened?.kind === 'publish' && (
        <PublishDialog
          periodId={opened.target.id}
          period={targetPeriod(opened.target)}
          unitName={unit.name}
          drafts={opened.drafts}
          onFinish={finish}
        />
      )}
      {opened?.kind === 'period' && (
        <PeriodRegistrationDialog
          units={units}
          initialUnitId={unit.id}
          onFinish={(message, registered) => {
            if (registered) {
              setUnitId(registered.unitId);
              setPeriodId(null);
              setRegisteredFrom(registered.from);
            }
            finish(message);
          }}
        />
      )}
      {opened?.kind === 'form' && (
        <ShiftFormDialog
          users={users.filter(
            (user) =>
              user.organization_unit.id === unit.id && user.deleted_at === null,
          )}
          before={opened.before}
          workDate={opened.workDate}
          periods={periods.map(targetPeriod)}
          onFinish={(message, savedDate) => {
            // 保存したシフトが見えるよう、その勤務日を含む対象期間を表示する
            const saved = periods.find(
              (period) =>
                savedDate !== undefined &&
                period.target_start_date <= savedDate &&
                savedDate <= period.target_end_date,
            );
            if (saved) setPeriodId(saved.id);
            finish(message);
          }}
        />
      )}
    </div>
  );
}

/** 勤怠管理者のシフト管理画面 (UC-201・UC-202・UC-203・UC-215・UC-216)。 */
export function ManagerShifts() {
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
  return <ShiftScreen directory={directory.value} />;
}
