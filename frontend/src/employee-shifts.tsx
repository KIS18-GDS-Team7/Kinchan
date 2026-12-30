import { useEffect, useState } from 'react';
import type {
  OrganizationUnit,
  Shift,
  ShiftPreferencePeriod,
} from './api/generated/model';
import type { LoadResult } from './attendance';
import {
  dateInJapan,
  formatDateWithWeekday,
  initialDay,
  monthGrid,
  monthsInPeriod,
  type CalendarDay,
  type Period,
} from './calendar';
import { Dialog } from './dialog';
import { formatShiftTime } from './punch';
import {
  canRequestReschedule,
  fetchPeriods,
  fetchShift,
  fetchUnitShifts,
  groupByUser,
  SHIFT_STATUS_LABELS,
  targetPeriod,
} from './shifts';

const MODES = [
  ['calendar', 'カレンダー表示'],
  ['list', '一覧表示'],
] as const;

function formatPeriod({ from, to }: Period): string {
  return `${from.replaceAll('-', '/')}–${to.replaceAll('-', '/')}`;
}

/** 1 日分のシフトを従業員ごとに表示する。 */
function DayShifts({
  shifts,
  userId,
  onSelect,
}: {
  shifts: Shift[];
  userId: number;
  onSelect: (shift: Shift) => void;
}) {
  return (
    <ul className="plain-list">
      {groupByUser(shifts).map(({ user, shifts: own }) => (
        <li key={user.id} className="shift-person">
          <span>
            {user.name}
            {user.id === userId && <span className="own-label">自分</span>}
          </span>
          <span className="shift-times">
            {own.map((shift) => (
              <button
                key={shift.id}
                type="button"
                className="btn"
                aria-label={`${user.name}、${formatShiftTime(shift)}の詳細`}
                onClick={() => onSelect(shift)}
              >
                {formatShiftTime(shift)}
              </button>
            ))}
          </span>
        </li>
      ))}
    </ul>
  );
}

function DayCell({
  cell,
  shifts,
  userId,
  today,
  selected,
  onSelect,
}: {
  cell: CalendarDay;
  shifts: Shift[];
  userId: number;
  today: string;
  selected: boolean;
  onSelect: () => void;
}) {
  const people = groupByUser(shifts).length;
  const own = shifts.some((shift) => shift.user.id === userId);
  const isToday = cell.date === today;
  const label = [
    formatDateWithWeekday(cell.date),
    isToday && '今日',
    cell.inPeriod
      ? `${people}人、シフト${shifts.length}件`
      : '対象期間に含まれない日',
    own && '自分のシフトあり',
  ]
    .filter(Boolean)
    .join('、');
  return (
    <button
      type="button"
      className="calendar-day"
      aria-label={label}
      aria-pressed={selected}
      aria-current={isToday ? 'date' : undefined}
      disabled={!cell.inPeriod}
      onClick={onSelect}
    >
      <span className="calendar-day-number">{cell.day}</span>
      {shifts.length > 0 && (
        <span className="calendar-day-count">
          {people}人
          <br />
          {shifts.length}件
        </span>
      )}
      {own && <span className="own-label">自分</span>}
    </button>
  );
}

function ShiftCalendar({
  period,
  shifts,
  userId,
  onSelect,
}: {
  period: Period;
  shifts: Shift[];
  userId: number;
  onSelect: (shift: Shift) => void;
}) {
  const today = dateInJapan(new Date());
  const [day, setDay] = useState(() => initialDay(period, today));
  // 選んだ日は、常に表示中の月に含まれる
  const month = day.slice(0, 7);
  const months = monthsInPeriod(period);
  const index = months.indexOf(month);
  const dayShifts = shifts.filter((shift) => shift.work_date === day);

  const monthButton = (label: string, target: string | undefined) => (
    <button
      type="button"
      className="btn"
      disabled={!target}
      onClick={() => {
        if (target) setDay(initialDay(period, today, target));
      }}
    >
      {label}
    </button>
  );

  return (
    <>
      <div className="month-bar">
        {monthButton('前月', months[index - 1])}
        <h2 aria-live="polite">
          {Number(month.slice(0, 4))}年{Number(month.slice(5))}月
        </h2>
        {monthButton('翌月', months[index + 1])}
      </div>
      <div className="calendar">
        {[...'日月火水木金土'].map((weekday) => (
          <span key={weekday} className="calendar-weekday" aria-hidden="true">
            {weekday}
          </span>
        ))}
        {monthGrid(period, month).map((cell, position) =>
          cell ? (
            <DayCell
              key={cell.date}
              cell={cell}
              shifts={shifts.filter((shift) => shift.work_date === cell.date)}
              userId={userId}
              today={today}
              selected={cell.date === day}
              onSelect={() => setDay(cell.date)}
            />
          ) : (
            <span key={`blank-${position}`} />
          ),
        )}
      </div>
      <section className="selected-day" aria-live="polite">
        <h3>{formatDateWithWeekday(day)}</h3>
        {dayShifts.length > 0 ? (
          <DayShifts shifts={dayShifts} userId={userId} onSelect={onSelect} />
        ) : (
          <p>この日の公開済みシフトはありません。</p>
        )}
      </section>
    </>
  );
}

function ShiftList({
  shifts,
  userId,
  onSelect,
}: {
  shifts: Shift[];
  userId: number;
  onSelect: (shift: Shift) => void;
}) {
  return [...new Set(shifts.map((shift) => shift.work_date))].map((date) => (
    <section key={date} className="selected-day">
      <h3>{formatDateWithWeekday(date)}</h3>
      <DayShifts
        shifts={shifts.filter((shift) => shift.work_date === date)}
        userId={userId}
        onSelect={onSelect}
      />
    </section>
  ));
}

function ShiftDialog({
  id,
  userId,
  organizationUnit,
  onClose,
}: {
  id: number;
  userId: number;
  organizationUnit: OrganizationUnit;
  onClose: () => void;
}) {
  const [result, setResult] = useState<LoadResult<Shift> | null>(null);

  useEffect(() => {
    let active = true;
    void fetchShift(id).then((next) => {
      if (active) setResult(next);
    });
    return () => {
      active = false;
    };
  }, [id]);

  const shift = result?.kind === 'loaded' ? result.value : null;
  return (
    <Dialog title="シフトの詳細" onClose={onClose}>
      {result === null && <p>読み込み中です。</p>}
      {result?.kind === 'failed' && <p>{result.message}</p>}
      {shift && (
        <dl className="definition-list">
          <dt>従業員名</dt>
          <dd>{shift.user.name}</dd>
          <dt>所属単位</dt>
          <dd>{organizationUnit.name}</dd>
          <dt>勤務日</dt>
          <dd>{formatDateWithWeekday(shift.work_date)}</dd>
          <dt>開始時刻</dt>
          <dd>{formatShiftTime(shift).split('–')[0]}</dd>
          <dt>終了時刻</dt>
          <dd>{formatShiftTime(shift).split('–')[1]}</dd>
          <dt>状態</dt>
          <dd>{SHIFT_STATUS_LABELS[shift.status]}</dd>
        </dl>
      )}
      <div className="dialog-actions">
        <button type="button" className="btn" onClick={onClose}>
          閉じる
        </button>
        {shift &&
          canRequestReschedule(shift, userId, dateInJapan(new Date())) && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                window.location.hash = `/emp/shift-change?shift=${shift.id}`;
              }}
            >
              シフト日時変更を申請する
            </button>
          )}
      </div>
    </Dialog>
  );
}

/** 選んだ対象期間のシフト。対象期間ごとに描画し直す。 */
function PeriodShifts({
  target,
  userId,
  organizationUnit,
}: {
  target: ShiftPreferencePeriod;
  userId: number;
  organizationUnit: OrganizationUnit;
}) {
  const period = targetPeriod(target);
  const { from, to } = period;
  const [result, setResult] = useState<LoadResult<Shift[]> | null>(null);
  const [mode, setMode] = useState<(typeof MODES)[number][0]>('calendar');
  const [selected, setSelected] = useState<Shift | null>(null);

  useEffect(() => {
    let active = true;
    void fetchUnitShifts({ from, to }).then((next) => {
      if (active) setResult(next);
    });
    return () => {
      active = false;
    };
  }, [from, to]);

  if (!result) return <p className="card">読み込み中です。</p>;
  if (result.kind === 'failed') return <p className="card">{result.message}</p>;
  const shifts = result.value;
  return (
    <section className="card shifts-card">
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
      {shifts.length === 0 && <p>この対象期間の公開済みシフトはありません。</p>}
      {mode === 'calendar' ? (
        <ShiftCalendar
          period={period}
          shifts={shifts}
          userId={userId}
          onSelect={setSelected}
        />
      ) : (
        <ShiftList shifts={shifts} userId={userId} onSelect={setSelected} />
      )}
      {selected && (
        <ShiftDialog
          id={selected.id}
          userId={userId}
          organizationUnit={organizationUnit}
          onClose={() => setSelected(null)}
        />
      )}
    </section>
  );
}

interface EmployeeShiftsProps {
  /** ログインしているユーザーの ID。自分のシフトを見分けるのに使う。 */
  userId: number;
  organizationUnit: OrganizationUnit | null;
}

/** 従業員のシフト画面 (UC-308)。 */
export function EmployeeShifts({
  userId,
  organizationUnit,
}: EmployeeShiftsProps) {
  const [periods, setPeriods] = useState<LoadResult<
    ShiftPreferencePeriod[]
  > | null>(null);
  const [periodId, setPeriodId] = useState('');
  const hasOrganizationUnit = organizationUnit !== null;

  useEffect(() => {
    if (!hasOrganizationUnit) return;
    let active = true;
    void fetchPeriods().then((next) => {
      if (active) setPeriods(next);
    });
    return () => {
      active = false;
    };
  }, [hasOrganizationUnit]);

  if (!organizationUnit) {
    return (
      <p className="card">
        所属が設定されていないため、シフトを表示できません。
      </p>
    );
  }
  if (!periods) return <p className="card">読み込み中です。</p>;
  if (periods.kind === 'failed') {
    return <p className="card">{periods.message}</p>;
  }
  if (periods.value.length === 0) {
    return <p className="card">対象期間が登録されていません。</p>;
  }
  const target = periods.value.find(({ id }) => String(id) === periodId);
  return (
    <div className="stack">
      <section className="card">
        <label className="field">
          対象期間
          <select
            value={periodId}
            onChange={(event) => setPeriodId(event.target.value)}
          >
            <option value="" disabled>
              対象期間を選択してください
            </option>
            {periods.value.map((period) => (
              <option key={period.id} value={period.id}>
                {formatPeriod(targetPeriod(period))}
              </option>
            ))}
          </select>
        </label>
      </section>
      {target && (
        <PeriodShifts
          key={target.id}
          target={target}
          userId={userId}
          organizationUnit={organizationUnit}
        />
      )}
    </div>
  );
}
