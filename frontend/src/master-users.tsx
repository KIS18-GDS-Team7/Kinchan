import { useEffect, useState, type SubmitEvent } from 'react';
import type { OrganizationUnit, User } from './api/generated/model';
import type { LoadResult } from './attendance';
import { fetchUnits } from './units';
import { useLoaded } from './use-loaded';
import {
  fetchUsers,
  rolesText,
  unitsText,
  type RoleFilter,
  type UserSearch,
} from './users';

function SearchForm({
  initial,
  units,
  onSubmit,
}: {
  initial: UserSearch;
  units: OrganizationUnit[];
  onSubmit: (search: UserSearch) => void;
}) {
  const [search, setSearch] = useState(initial);

  return (
    <form
      className="card period-form"
      role="search"
      onSubmit={(event: SubmitEvent) => {
        event.preventDefault();
        onSubmit({ ...search });
      }}
    >
      <label className="field">
        氏名
        <input
          type="search"
          value={search.name}
          onChange={(event) =>
            setSearch({ ...search, name: event.target.value })
          }
        />
      </label>
      <label className="field">
        ユーザーID
        <input
          type="search"
          autoCapitalize="none"
          value={search.username}
          onChange={(event) =>
            setSearch({ ...search, username: event.target.value })
          }
        />
      </label>
      <label className="field">
        権限
        <select
          value={search.role}
          onChange={(event) =>
            setSearch({ ...search, role: event.target.value as RoleFilter })
          }
        >
          <option value="">すべて</option>
          <option value="master">マスタ管理者</option>
          <option value="attendance">勤怠管理者</option>
          <option value="none">なし</option>
        </select>
      </label>
      <label className="field">
        所属
        <select
          value={search.unit ?? ''}
          onChange={(event) =>
            setSearch({ ...search, unit: Number(event.target.value) || null })
          }
        >
          <option value="">すべて</option>
          {units.map((unit) => (
            <option key={unit.id} value={unit.id}>
              {unit.name}
            </option>
          ))}
        </select>
      </label>
      <label className="check-field">
        <input
          type="checkbox"
          checked={search.includeDeleted}
          onChange={(event) =>
            setSearch({ ...search, includeDeleted: event.target.checked })
          }
        />
        削除済みを含める
      </label>
      <button type="submit" className="btn btn-primary">
        検索する
      </button>
    </form>
  );
}

function UserList({ users }: { users: User[] }) {
  if (users.length === 0) {
    return <p className="card">条件に合うユーザーはいません。</p>;
  }
  return (
    <ul className="plain-list day-list">
      {users.map((user) => {
        const action = user.deleted_at === null ? '編集する' : '表示する';
        return (
          <li key={user.id} className="card">
            <div className="day-head">
              <h2>
                {user.name}
                {user.deleted_at !== null && '（削除済み）'}
              </h2>
              <button
                type="button"
                className="btn"
                aria-label={`${user.name}を${action}`}
                onClick={() => {
                  window.location.hash = `/adm/user?id=${user.id}`;
                }}
              >
                {action}
              </button>
            </div>
            <dl className="definition-list">
              <dt>ユーザーID</dt>
              <dd>{user.username}</dd>
              <dt>権限</dt>
              <dd>{rolesText(user)}</dd>
              <dt>所属</dt>
              <dd>{user.organization_unit?.name ?? '未設定'}</dd>
              <dt>管理先</dt>
              <dd>{unitsText(user.managed_units)}</dd>
            </dl>
          </li>
        );
      })}
    </ul>
  );
}

/** マスタ管理者のユーザー一覧画面 (UC-107)。 */
export function MasterUsers({
  search,
  notice,
  onSearchChange,
}: {
  /** ユーザー詳細画面から戻っても同じ条件で表示するため、画面の外で持つ。 */
  search: UserSearch;
  notice: string | null;
  onSearchChange: (search: UserSearch) => void;
}) {
  const units = useLoaded(fetchUnits);
  // 取得した条件も持ち、別の条件の結果を表示しないようにする
  const [loaded, setLoaded] = useState<{
    search: UserSearch;
    result: LoadResult<User[]>;
  } | null>(null);

  useEffect(() => {
    let active = true;
    void fetchUsers(search).then((result) => {
      if (active) setLoaded({ search, result });
    });
    return () => {
      active = false;
    };
  }, [search]);

  if (!units) return <p className="card">読み込み中です。</p>;
  if (units.kind === 'failed') return <p className="card">{units.message}</p>;
  const result = loaded?.search === search ? loaded.result : null;
  return (
    <div className="stack">
      <div role="status">{notice && <p className="card">{notice}</p>}</div>
      <div className="row-actions row-actions-start">
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => {
            window.location.hash = '/adm/users-new';
          }}
        >
          ユーザーを登録する
        </button>
        <button
          type="button"
          className="btn"
          onClick={() => {
            window.location.hash = '/adm/units';
          }}
        >
          所属一覧
        </button>
      </div>
      <SearchForm
        initial={search}
        units={units.value}
        onSubmit={onSearchChange}
      />
      <div aria-live="polite">
        {result === null && <p className="card">読み込み中です。</p>}
        {result?.kind === 'failed' && <p className="card">{result.message}</p>}
        {result?.kind === 'loaded' && <UserList users={result.value} />}
      </div>
    </div>
  );
}
