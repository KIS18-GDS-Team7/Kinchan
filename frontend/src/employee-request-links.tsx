import {
  fetchPendingCorrectionCount,
  fetchPendingPreferenceCount,
} from './employee-summary';
import { fetchPeriods } from './shifts';
import { useLoaded } from './use-loaded';

/** 従業員の「申請」のドロップダウンの内容 (ADR-0068)。開くたびに取得する。 */
export function EmployeeRequestLinks({ onSelect }: { onSelect: () => void }) {
  const corrections = useLoaded(fetchPendingCorrectionCount);
  const preferences = useLoaded(fetchPendingPreferenceCount);
  const periods = useLoaded(fetchPeriods);
  const isAccepting =
    periods?.kind === 'loaded' &&
    periods.value.some((period) => period.is_accepting);

  const link = (path: string, label: string, count: number | null = null) => (
    <a href={`#${path}`} onClick={onSelect}>
      {label}
      {count !== null && <span>未処理 {count} 件</span>}
    </a>
  );
  return (
    <>
      {link('/emp/corrections', '勤怠修正申請一覧', corrections)}
      {link('/emp/hopes', 'シフト希望一覧', preferences)}
      {isAccepting && link('/emp/hope', 'シフト希望提出')}
      {link('/emp/shift-change', 'シフト日時変更申請一覧')}
      {link('/emp/attendance', '勤怠修正申請を送信する')}
    </>
  );
}
