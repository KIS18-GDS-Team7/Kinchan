import type { Punch } from './api/generated/model';
import { formatPunchTime } from './attendance';
import { PUNCH_LABELS } from './punch';

/** 打刻の種類と打刻日時の一覧。date は打刻が属する勤怠記録の対象日。 */
export function PunchList({
  punches,
  date,
}: {
  punches: Punch[];
  date: string;
}) {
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
