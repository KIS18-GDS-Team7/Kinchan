import { useEffect, useState } from 'react';
import type { OrganizationUnit, Shift } from './api/generated/model';
import type { LoadResult } from './attendance';
import { formatDateWithWeekday } from './calendar';
import { Dialog } from './dialog';
import { formatShiftTime } from './punch';
import { removeShift, ROSTER_STATUS_LABELS } from './roster';
import { fetchShift } from './shifts';

function ShiftSummary({
  shift,
  unit,
}: {
  shift: Shift;
  unit: OrganizationUnit;
}) {
  const [start, end] = formatShiftTime(shift).split('–');
  return (
    <dl className="definition-list">
      <dt>従業員名</dt>
      <dd>{shift.user.name}</dd>
      <dt>所属単位</dt>
      <dd>{unit.name}</dd>
      <dt>勤務日</dt>
      <dd>{formatDateWithWeekday(shift.work_date)}</dd>
      <dt>開始時刻</dt>
      <dd>{start}</dd>
      <dt>終了時刻</dt>
      <dd>{end}</dd>
      <dt>状態</dt>
      <dd>{ROSTER_STATUS_LABELS[shift.status]}</dd>
    </dl>
  );
}

function DeleteDialog({
  shift,
  unit,
  onFinish,
}: {
  shift: Shift;
  unit: OrganizationUnit;
  onFinish: (message: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cancel = () => {
    if (!busy) onFinish('シフトの削除をキャンセルしました。');
  };

  async function remove() {
    setBusy(true);
    setError(null);
    const outcome = await removeShift(shift.id);
    setBusy(false);
    if (outcome.kind === 'submitted') onFinish('シフトを削除しました。');
    else if (outcome.kind === 'rejected') onFinish(outcome.message);
    else setError(outcome.message);
  }

  return (
    <Dialog title="シフトの削除確認" onClose={cancel}>
      <p>このシフトを削除しますか？削除したシフトは元に戻せません。</p>
      <ShiftSummary shift={shift} unit={unit} />
      <p className="form-error" role="alert">
        {error}
      </p>
      <div className="dialog-actions">
        <button type="button" className="btn" disabled={busy} onClick={cancel}>
          キャンセル
        </button>
        <button
          type="button"
          className="btn btn-primary"
          disabled={busy}
          onClick={() => void remove()}
        >
          削除する
        </button>
      </div>
    </Dialog>
  );
}

/** 変更または削除できない理由を返す。どちらもできるなら null (UC-202 Alt-1、UC-203 Alt-1)。 */
function restriction(shift: Shift): string | null {
  if (shift.deleted_at !== null) return 'このシフトは削除されています。';
  if (shift.is_worked) return '勤務済みのシフトは、変更も削除もできません。';
  return shift.is_in_progress ? '勤務中のシフトは、削除できません。' : null;
}

/** 管理先の従業員のシフトの詳細 (UC-202・UC-203)。 */
export function ManagedShiftDialog({
  id,
  unit,
  onClose,
  onEdit,
  onFinish,
}: {
  id: number;
  unit: OrganizationUnit;
  onClose: () => void;
  onEdit: (shift: Shift) => void;
  /** 削除の結果を渡す。 */
  onFinish: (message: string) => void;
}) {
  const [result, setResult] = useState<LoadResult<Shift> | null>(null);
  const [deleting, setDeleting] = useState(false);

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
  if (shift && deleting) {
    return <DeleteDialog shift={shift} unit={unit} onFinish={onFinish} />;
  }
  const editable = shift && shift.deleted_at === null && !shift.is_worked;
  return (
    <Dialog title="シフトの詳細" onClose={onClose}>
      {result === null && <p>読み込み中です。</p>}
      {result?.kind === 'failed' && <p>{result.message}</p>}
      {shift && (
        <>
          <ShiftSummary shift={shift} unit={unit} />
          <p>{restriction(shift)}</p>
        </>
      )}
      <div className="dialog-actions">
        <button type="button" className="btn" onClick={onClose}>
          閉じる
        </button>
        {editable && !shift.is_in_progress && (
          <button
            type="button"
            className="btn"
            onClick={() => setDeleting(true)}
          >
            削除する
          </button>
        )}
        {editable && (
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => onEdit(shift)}
          >
            変更する
          </button>
        )}
      </div>
    </Dialog>
  );
}
