import { useEffect, useState } from 'react';
import type { OrganizationUnit } from './api/generated/model';
import type { LoadResult } from './attendance';
import { SubmitDialog } from './submit-dialog';
import { fetchUnits, registerUnit, unitNameError } from './units';

function UnitDialog({
  units,
  onFinish,
}: {
  units: OrganizationUnit[];
  onFinish: (message: string) => void;
}) {
  const [name, setName] = useState('');
  return (
    <SubmitDialog
      title="所属追加"
      confirmTitle="所属単位の登録確認"
      sendLabel="登録する"
      summary={
        <dl className="definition-list">
          <dt>所属単位名</dt>
          <dd>{name.trim()}</dd>
        </dl>
      }
      check={() => unitNameError(name, units)}
      send={() => registerUnit(name)}
      onSubmitted={() => onFinish('所属単位を登録しました。')}
      onCancel={() => onFinish('所属単位の登録をキャンセルしました。')}
      onReject={onFinish}
    >
      <label className="field">
        所属単位名
        <input
          type="text"
          required
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
      </label>
    </SubmitDialog>
  );
}

/** マスタ管理者の所属一覧画面 (UC-108)。 */
export function MasterUnits() {
  const [units, setUnits] = useState<LoadResult<OrganizationUnit[]> | null>(
    null,
  );
  const [version, setVersion] = useState(0);
  const [adding, setAdding] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void fetchUnits().then((result) => {
      if (active) setUnits(result);
    });
    return () => {
      active = false;
    };
  }, [version]);

  if (!units) return <p className="card">読み込み中です。</p>;
  if (units.kind === 'failed') return <p className="card">{units.message}</p>;
  return (
    <div className="stack">
      <div role="status">{notice && <p className="card">{notice}</p>}</div>
      <div className="row-actions row-actions-start">
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => {
            setNotice(null);
            setAdding(true);
          }}
        >
          所属追加
        </button>
      </div>
      <section className="card">
        <h2>所属一覧</h2>
        {units.value.length === 0 ? (
          <p>所属単位は登録されていません。</p>
        ) : (
          <ul className="plain-list">
            {units.value.map((unit) => (
              <li key={unit.id}>{unit.name}</li>
            ))}
          </ul>
        )}
      </section>
      {adding && (
        <UnitDialog
          units={units.value}
          onFinish={(message) => {
            setAdding(false);
            setNotice(message);
            setVersion((current) => current + 1);
          }}
        />
      )}
    </div>
  );
}
