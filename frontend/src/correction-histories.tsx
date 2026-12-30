import type { AttendanceCorrectionHistory } from './api/generated/model';
import { formatDateTime } from './calendar';
import { PunchList } from './punch-list';

/** 勤怠記録の修正履歴の一覧。 */
export function CorrectionHistories({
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
