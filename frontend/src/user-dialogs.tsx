import { useEffect, useState, type ReactNode } from 'react';
import type { OrganizationUnit, User } from './api/generated/model';
import type { LoadResult } from './attendance';
import { Dialog } from './dialog';
import { SubmitDialog } from './submit-dialog';
import { fetchUnits } from './units';
import { useLoaded } from './use-loaded';
import { UserInfoFields, UserInfoSummary } from './user-info-fields';
import {
  assignUnits,
  changeProfile,
  changeRoles,
  changeUnit,
  fetchLaterShiftCount,
  removeUser,
  rolesText,
  unitsText,
  userInfoError,
} from './users';

interface UserDialogProps {
  user: User;
  /** 保存、キャンセル、保存できないことの結果を渡す。 */
  onFinish: (message: string) => void;
}

/** ユーザー情報の変更 (UC-102)。 */
export function ProfileDialog({ user, onFinish }: UserDialogProps) {
  const [info, setInfo] = useState({
    name: user.name,
    username: user.username,
    password: '',
  });
  return (
    <SubmitDialog
      title="ユーザー情報を変更する"
      confirmTitle="ユーザー情報の変更確認"
      sendLabel="変更する"
      summary={<UserInfoSummary info={info} />}
      check={() => userInfoError(info, false)}
      send={() => changeProfile(user.id, info)}
      onSubmitted={() => onFinish('ユーザー情報を変更しました。')}
      onCancel={() => onFinish('ユーザー情報の変更をキャンセルしました。')}
      onReject={onFinish}
    >
      <UserInfoFields
        info={info}
        passwordLabel="新しいパスワード（変更しない場合は空欄）"
        passwordRequired={false}
        onChange={setInfo}
      />
    </SubmitDialog>
  );
}

/** 変更前と変更後を並べた確認の内容。 */
function Change({
  user,
  label,
  before,
  after,
}: {
  user: User;
  label: string;
  before: string;
  after: string;
}) {
  return (
    <dl className="definition-list">
      <dt>ユーザー</dt>
      <dd>{user.name}</dd>
      <dt>変更前の{label}</dt>
      <dd>{before}</dd>
      <dt>変更後の{label}</dt>
      <dd>{after}</dd>
    </dl>
  );
}

/** 権限の変更 (UC-104)。 */
export function RolesDialog({ user, onFinish }: UserDialogProps) {
  const [roles, setRoles] = useState({
    is_master_data_manager: user.is_master_data_manager,
    is_attendance_manager: user.is_attendance_manager,
  });
  const choices = [
    ['is_master_data_manager', 'マスタ管理者'],
    ['is_attendance_manager', '勤怠管理者'],
  ] as const;
  return (
    <SubmitDialog
      title="ユーザーの権限を変更する"
      confirmTitle="権限の変更確認"
      sendLabel="変更する"
      summary={
        <>
          <Change
            user={user}
            label="権限"
            before={rolesText(user)}
            after={rolesText(roles)}
          />
          {!roles.is_attendance_manager && user.managed_units.length > 0 && (
            <p>管理先の割り当ても外れます：{unitsText(user.managed_units)}</p>
          )}
        </>
      }
      check={() => null}
      send={() => changeRoles(user.id, roles)}
      onSubmitted={() => onFinish('権限を変更しました。')}
      onCancel={() => onFinish('権限の変更をキャンセルしました。')}
      onReject={onFinish}
    >
      <p>現在の権限：{rolesText(user)}</p>
      {choices.map(([key, label]) => (
        <label key={key} className="check-field">
          <input
            type="checkbox"
            checked={roles[key]}
            onChange={(event) =>
              setRoles({ ...roles, [key]: event.target.checked })
            }
          />
          {label}
        </label>
      ))}
    </SubmitDialog>
  );
}

/** 所属単位の一覧を取得してから表示する。 */
function WithUnits({
  onClose,
  children,
}: {
  onClose: () => void;
  children: (units: OrganizationUnit[]) => ReactNode;
}) {
  const units = useLoaded(fetchUnits);
  if (units?.kind === 'loaded') return children(units.value);
  return (
    <Dialog title="所属単位" onClose={onClose}>
      <p>{units ? units.message : '読み込み中です。'}</p>
      <div className="dialog-actions">
        <button type="button" className="btn" onClick={onClose}>
          閉じる
        </button>
      </div>
    </Dialog>
  );
}

/** 所属の設定 (UC-105) と変更 (UC-106)。 */
export function UnitDialog({ user, onFinish }: UserDialogProps) {
  const current = user.organization_unit;
  const [unitId, setUnitId] = useState(current?.id ?? null);
  const action = current ? '変更' : '設定';
  const cancel = () => onFinish(`所属の${action}をキャンセルしました。`);
  return (
    <WithUnits onClose={cancel}>
      {(units) => (
        <SubmitDialog
          title={`ユーザーの所属を${action}する`}
          confirmTitle={`所属の${action}確認`}
          sendLabel={`${action}する`}
          summary={
            <Change
              user={user}
              label="所属"
              before={current?.name ?? '未設定'}
              after={units.find(({ id }) => id === unitId)?.name ?? ''}
            />
          }
          check={() =>
            unitId === null ? '所属単位を選択してください。' : null
          }
          send={() => changeUnit(user.id, unitId ?? 0)}
          onSubmitted={() => onFinish(`所属を${action}しました。`)}
          onCancel={cancel}
          onReject={onFinish}
        >
          <p>現在の所属：{current?.name ?? '未設定'}</p>
          <label className="field">
            所属単位
            <select
              required
              value={unitId ?? ''}
              onChange={(event) => setUnitId(Number(event.target.value))}
            >
              <option value="" disabled>
                選択してください
              </option>
              {units.map((unit) => (
                <option key={unit.id} value={unit.id}>
                  {unit.name}
                </option>
              ))}
            </select>
          </label>
        </SubmitDialog>
      )}
    </WithUnits>
  );
}

/** 管理先の割り当て (UC-109)。 */
export function ManagedUnitsDialog({ user, onFinish }: UserDialogProps) {
  const [selected, setSelected] = useState(
    () => new Set(user.managed_units.map(({ id }) => id)),
  );
  const cancel = () => onFinish('管理先の割り当てをキャンセルしました。');
  return (
    <WithUnits onClose={cancel}>
      {(units) => {
        const chosen = units.filter(({ id }) => selected.has(id));
        return (
          <SubmitDialog
            title="勤怠管理者に管理先を割り当てる"
            confirmTitle="管理先の割り当て確認"
            sendLabel="割り当てる"
            summary={
              <Change
                user={user}
                label="管理先"
                before={unitsText(user.managed_units)}
                after={unitsText(chosen)}
              />
            }
            check={() =>
              chosen.length === 0 ? '管理先を1つ以上選択してください。' : null
            }
            send={() =>
              assignUnits(
                user.id,
                chosen.map(({ id }) => id),
              )
            }
            onSubmitted={() => onFinish('管理先を割り当てました。')}
            onCancel={cancel}
            onReject={onFinish}
          >
            <p>現在の管理先：{unitsText(user.managed_units)}</p>
            {units.map((unit) => (
              <label key={unit.id} className="check-field">
                <input
                  type="checkbox"
                  checked={selected.has(unit.id)}
                  onChange={(event) => {
                    const next = new Set(selected);
                    if (event.target.checked) next.add(unit.id);
                    else next.delete(unit.id);
                    setSelected(next);
                  }}
                />
                {unit.name}
              </label>
            ))}
          </SubmitDialog>
        );
      }}
    </WithUnits>
  );
}

/** ユーザーの削除の確認 (UC-103)。 */
export function DeleteUserDialog({ user, onFinish }: UserDialogProps) {
  const [count, setCount] = useState<LoadResult<number> | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cancel = () => {
    if (!busy) onFinish('ユーザーの削除をキャンセルしました。');
  };

  useEffect(() => {
    let active = true;
    void fetchLaterShiftCount(user.id).then((result) => {
      if (active) setCount(result);
    });
    return () => {
      active = false;
    };
  }, [user.id]);

  async function remove() {
    setBusy(true);
    setError(null);
    const outcome = await removeUser(user.id);
    setBusy(false);
    if (outcome.kind === 'submitted') onFinish('ユーザーを削除しました。');
    else if (outcome.kind === 'rejected') onFinish(outcome.message);
    else setError(outcome.message);
  }

  return (
    <Dialog title="ユーザーの削除確認" onClose={cancel}>
      {!count && <p>読み込み中です。</p>}
      {count?.kind === 'failed' && <p>{count.message}</p>}
      {count?.kind === 'loaded' && (
        <>
          <p>
            このユーザーを削除しますか？勤務日が翌日以降のシフトも削除し、管理先の割り当てを外します。
          </p>
          <dl className="definition-list">
            <dt>氏名</dt>
            <dd>{user.name}</dd>
            <dt>ユーザーID</dt>
            <dd>{user.username}</dd>
            <dt>翌日以降のシフト</dt>
            <dd>{count.value} 件</dd>
            <dt>割り当てが外れる管理先</dt>
            <dd>{unitsText(user.managed_units)}</dd>
          </dl>
        </>
      )}
      <p className="form-error" role="alert">
        {error}
      </p>
      <div className="dialog-actions">
        <button type="button" className="btn" disabled={busy} onClick={cancel}>
          キャンセル
        </button>
        {count?.kind === 'loaded' && (
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy}
            onClick={() => void remove()}
          >
            削除する
          </button>
        )}
      </div>
    </Dialog>
  );
}
