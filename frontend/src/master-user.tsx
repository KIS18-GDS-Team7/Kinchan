import { useEffect, useState } from 'react';
import type { User } from './api/generated/model';
import type { LoadResult } from './attendance';
import {
  DeleteUserDialog,
  ManagedUnitsDialog,
  ProfileDialog,
  RolesDialog,
  UnitDialog,
} from './user-dialogs';
import { fetchUser, rolesText, unitsText } from './users';

const DIALOGS = {
  profile: ProfileDialog,
  roles: RolesDialog,
  unit: UnitDialog,
  managedUnits: ManagedUnitsDialog,
  delete: DeleteUserDialog,
} as const;
type Operation = keyof typeof DIALOGS;

/** ユーザーに対してできる操作を返す。削除済みユーザーには何もできない。 */
export function availableOperations(
  user: User,
  ownId: number,
): Array<[Operation, string]> {
  if (user.deleted_at !== null) return [];
  const isOwn = user.id === ownId;
  return [
    ['profile', 'ユーザー情報を編集する'],
    ...(isOwn
      ? []
      : [['roles', '権限を変更する'] satisfies [Operation, string]]),
    ['unit', user.organization_unit ? '所属を変更する' : '所属を設定する'],
    ...(user.is_attendance_manager
      ? [['managedUnits', '管理先を割り当てる'] satisfies [Operation, string]]
      : []),
    ...(isOwn
      ? []
      : [['delete', 'ユーザーを削除する'] satisfies [Operation, string]]),
  ];
}

/** マスタ管理者のユーザー詳細画面 (UC-102〜UC-107・UC-109)。ユーザーごとに描画し直す。 */
export function MasterUser({
  userId,
  ownId,
  initialNotice,
}: {
  /** 表示するユーザーの ID。URL で指定されていなければ null。 */
  userId: number | null;
  /** ログインしているユーザーの ID。 */
  ownId: number;
  initialNotice: string | null;
}) {
  const [user, setUser] = useState<LoadResult<User> | null>(
    userId === null
      ? { kind: 'failed', message: 'ユーザーが指定されていません。' }
      : null,
  );
  const [version, setVersion] = useState(0);
  const [operation, setOperation] = useState<Operation | null>(null);
  const [notice, setNotice] = useState(initialNotice);

  useEffect(() => {
    if (userId === null) return;
    let active = true;
    void fetchUser(userId).then((result) => {
      if (active) setUser(result);
    });
    return () => {
      active = false;
    };
  }, [userId, version]);

  const OperationDialog = operation && DIALOGS[operation];
  return (
    <div className="stack">
      <div role="status">{notice && <p className="card">{notice}</p>}</div>
      <section className="card">
        {!user && <p>読み込み中です。</p>}
        {user?.kind === 'failed' && <p>{user.message}</p>}
        {user?.kind === 'loaded' && (
          <>
            <h2>ユーザー情報</h2>
            <dl className="definition-list">
              <dt>氏名</dt>
              <dd>{user.value.name}</dd>
              <dt>ユーザーID</dt>
              <dd>{user.value.username}</dd>
              <dt>権限</dt>
              <dd>{rolesText(user.value)}</dd>
              <dt>所属</dt>
              <dd>{user.value.organization_unit?.name ?? '未設定'}</dd>
              <dt>管理先</dt>
              <dd>{unitsText(user.value.managed_units)}</dd>
              <dt>削除済み</dt>
              <dd>{user.value.deleted_at === null ? 'いいえ' : 'はい'}</dd>
            </dl>
            <div className="row-actions row-actions-start user-operations">
              {availableOperations(user.value, ownId).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  className="btn"
                  onClick={() => {
                    setNotice(null);
                    setOperation(key);
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          </>
        )}
      </section>
      <div>
        <button
          type="button"
          className="btn"
          onClick={() => {
            window.location.hash = '/adm/users';
          }}
        >
          一覧に戻る
        </button>
      </div>
      {OperationDialog && user?.kind === 'loaded' && (
        <OperationDialog
          user={user.value}
          onFinish={(message) => {
            setOperation(null);
            setNotice(message);
            setVersion((current) => current + 1);
          }}
        />
      )}
    </div>
  );
}
