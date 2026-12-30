import { useEffect, useState } from 'react';
import type { LoadResult } from './attendance';
import { dateInJapan } from './calendar';
import {
  fetchCorrectionTarget,
  NOT_PENDING_MESSAGE,
  PENDING_MESSAGE,
  submitCorrection,
  targetDateError,
  type CorrectionTarget,
} from './correction';
import { CorrectionForm } from './correction-form';
import { SCREENS } from './navigation';

/** 送信または変更できないときに表示する。 */
function Notice({ message }: { message: string }) {
  return (
    <section className="card">
      <p role="status">{message}</p>
      <ul className="plain-list">
        {['/emp/attendance', '/emp/corrections'].map((path) => (
          <li key={path}>
            <a href={`#${path}`}>{SCREENS[path]?.title}</a>
          </li>
        ))}
      </ul>
    </section>
  );
}

interface EmployeeCorrectionProps {
  /** 対象日。URL で指定されていなければ空。 */
  date: string;
  /** 変更する勤怠修正申請の ID。新しく送信するときは null。 */
  requestId: number | null;
  hasOrganizationUnit: boolean;
  /** 送信またはキャンセルの完了を渡す。 */
  onComplete: (message: string) => void;
}

/** 従業員の勤怠修正申請画面 (UC-306)。対象日と勤怠修正申請ごとに描画し直す。 */
export function EmployeeCorrection({
  date,
  requestId,
  hasOrganizationUnit,
  onComplete,
}: EmployeeCorrectionProps) {
  const [blocked] = useState(() =>
    hasOrganizationUnit
      ? targetDateError(date, dateInJapan(new Date()))
      : '所属が設定されていないため、勤怠修正を申請できません。',
  );
  const [target, setTarget] = useState<LoadResult<CorrectionTarget> | null>(
    null,
  );
  const [rejected, setRejected] = useState<string | null>(null);

  useEffect(() => {
    if (blocked) return;
    let active = true;
    void fetchCorrectionTarget(date).then((result) => {
      if (active) setTarget(result);
    });
    return () => {
      active = false;
    };
  }, [blocked, date]);

  const message = blocked ?? rejected;
  if (message) return <Notice message={message} />;
  if (!target) return <p className="card">読み込み中です。</p>;
  if (target.kind === 'failed') return <Notice message={target.message} />;
  const { punches, pendingRequest } = target.value;
  if (requestId === null && pendingRequest) {
    return <Notice message={PENDING_MESSAGE} />;
  }
  if (requestId !== null && pendingRequest?.id !== requestId) {
    return <Notice message={NOT_PENDING_MESSAGE} />;
  }
  return (
    <CorrectionForm
      date={date}
      punches={punches}
      initial={
        pendingRequest && {
          punches: pendingRequest.corrected_punches,
          reason: pendingRequest.request_reason,
        }
      }
      reasonLabel="申請理由"
      confirmTitle="勤怠修正申請の送信確認"
      sendLabel="送信する"
      send={(inputs, reason) =>
        submitCorrection(date, inputs, reason, requestId)
      }
      onSent={() => onComplete('勤怠修正申請を送信しました。')}
      onCancel={() => onComplete('勤怠修正申請をキャンセルしました。')}
      onReject={setRejected}
    />
  );
}
