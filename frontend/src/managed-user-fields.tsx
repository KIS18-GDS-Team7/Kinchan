import type { ReactNode } from 'react';
import {
  managedUserName,
  selectableUsers,
  type ManagedDirectory,
  type UserFilter,
} from './managed';

/** 管理先・従業員・削除済みを含めるかの入力欄。 */
export function ManagedUserFields({
  directory: { units, users },
  filter,
  onChange,
}: {
  directory: ManagedDirectory;
  filter: UserFilter;
  onChange: (change: Partial<UserFilter>) => void;
}): ReactNode {
  return (
    <>
      <label className="field">
        管理先
        <select
          value={filter.unit ?? ''}
          onChange={(event) =>
            onChange({ unit: Number(event.target.value) || null })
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
      <label className="field">
        従業員
        <select
          value={filter.user ?? ''}
          onChange={(event) =>
            onChange({ user: Number(event.target.value) || null })
          }
        >
          <option value="">すべて</option>
          {selectableUsers(users, filter).map((user) => (
            <option key={user.id} value={user.id}>
              {managedUserName(user, users)}
            </option>
          ))}
        </select>
      </label>
      <label className="check-field">
        <input
          type="checkbox"
          checked={filter.includeDeleted}
          onChange={(event) =>
            onChange({ includeDeleted: event.target.checked })
          }
        />
        削除済みを含める
      </label>
    </>
  );
}
