import {
  fetchPendingCorrectionCount,
  fetchPendingPreferenceCount,
} from './employee-summary';
import { fetchPeriods } from './shifts';
import { useLoaded } from './use-loaded';

function RequestLink({
  path,
  label,
  count = null,
}: {
  path: string;
  label: string;
  /** 未処理の件数。取得していない、または取得できない場合は null。 */
  count?: number | null;
}) {
  return (
    <li>
      <a href={`#${path}`}>{label}</a>
      {count !== null && <span>未処理 {count} 件</span>}
    </li>
  );
}

/** 従業員の申請画面。 */
export function EmployeeRequests({
  hasOrganizationUnit,
}: {
  hasOrganizationUnit: boolean;
}) {
  const corrections = useLoaded(fetchPendingCorrectionCount);
  const preferences = useLoaded(fetchPendingPreferenceCount);
  const periods = useLoaded(fetchPeriods);

  if (!hasOrganizationUnit) {
    return (
      <p className="card">所属が設定されていないため、申請を表示できません。</p>
    );
  }
  return (
    <section className="card">
      <h2>申請</h2>
      <ul className="plain-list">
        <RequestLink
          path="/emp/corrections"
          label="勤怠修正申請一覧"
          count={corrections}
        />
        <RequestLink
          path="/emp/hopes"
          label="シフト希望一覧"
          count={preferences}
        />
        {periods?.kind === 'loaded' &&
          periods.value.some((period) => period.is_accepting) && (
            <RequestLink path="/emp/hope" label="シフト希望提出" />
          )}
        <RequestLink path="/emp/shift-change" label="シフト日時変更申請一覧" />
        <RequestLink path="/emp/attendance" label="勤怠修正申請を送信する" />
      </ul>
      <p>
        勤怠修正申請は、勤怠記録で日付を選んで送信します。シフト日時変更申請は、自分の公開済みシフトの詳細から送信します。
      </p>
    </section>
  );
}
