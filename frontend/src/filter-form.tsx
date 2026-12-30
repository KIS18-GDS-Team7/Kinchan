import { useState, type SubmitEvent } from 'react';
import { REQUEST_STATUS_LABELS } from './attendance';
import {
  filterError,
  NO_FILTER,
  type RequestFilter,
  type RequestStatus,
} from './request-filter';

const FILTER_STATUSES: RequestStatus[] = ['PENDING', 'APPROVED', 'REJECTED'];

/** 申請の一覧の条件 (期間、処理状態) を入力するフォーム。 */
export function FilterForm({
  onSubmit,
}: {
  onSubmit: (filter: RequestFilter) => void;
}) {
  const [filter, setFilter] = useState(NO_FILTER);
  const [error, setError] = useState<string | null>(null);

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
          onChange={(event) =>
            setFilter({ ...filter, from: event.target.value })
          }
        />
      </label>
      <label className="field">
        終了日
        <input
          type="date"
          value={filter.to}
          onChange={(event) => setFilter({ ...filter, to: event.target.value })}
        />
      </label>
      <label className="field">
        処理状態
        <select
          value={filter.status}
          onChange={(event) =>
            setFilter({
              ...filter,
              status: event.target.value as RequestFilter['status'],
            })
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
      <button type="submit" className="btn btn-primary">
        表示する
      </button>
      <p className="form-error" role="alert">
        {error}
      </p>
    </form>
  );
}
