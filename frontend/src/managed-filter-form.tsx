import { useState, type SubmitEvent } from 'react';
import { REQUEST_STATUS_LABELS } from './attendance';
import {
  changeFilter,
  PENDING_FILTER,
  type ManagedDirectory,
  type ManagedFilter,
} from './managed';
import { ManagedUserFields } from './managed-user-fields';
import { FILTER_STATUSES, filterError } from './request-filter';

/** 管理先の申請の一覧の条件を入力するフォーム。最初は「未処理」を選ぶ。 */
export function ManagedFilterForm({
  directory,
  onSubmit,
}: {
  directory: ManagedDirectory;
  onSubmit: (filter: ManagedFilter) => void;
}) {
  const [filter, setFilter] = useState(PENDING_FILTER);
  const [error, setError] = useState<string | null>(null);
  const change = (next: Partial<ManagedFilter>) =>
    setFilter(changeFilter(filter, next, directory.users));

  function handleSubmit(event: SubmitEvent) {
    event.preventDefault();
    const nextError = filterError(filter);
    setError(nextError);
    if (!nextError) onSubmit({ ...filter });
  }

  return (
    <form className="card period-form" noValidate onSubmit={handleSubmit}>
      <label className="field">
        開始日
        <input
          type="date"
          value={filter.from}
          onChange={(event) => change({ from: event.target.value })}
        />
      </label>
      <label className="field">
        終了日
        <input
          type="date"
          value={filter.to}
          onChange={(event) => change({ to: event.target.value })}
        />
      </label>
      <label className="field">
        処理状態
        <select
          value={filter.status}
          onChange={(event) =>
            change({ status: event.target.value as ManagedFilter['status'] })
          }
        >
          <option value="">すべて</option>
          {FILTER_STATUSES.map((status) => (
            <option key={status} value={status}>
              {REQUEST_STATUS_LABELS[status]}
            </option>
          ))}
        </select>
      </label>
      <ManagedUserFields
        directory={directory}
        filter={filter}
        onChange={change}
      />
      <button type="submit" className="btn btn-primary">
        表示する
      </button>
      <p className="form-error" role="alert">
        {error}
      </p>
    </form>
  );
}
