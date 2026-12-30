import type { AttendanceCorrectionRequestStatus } from './api/generated/model';

/** 申請の処理状態。申請の種類にかかわらず値は同じである。 */
export type RequestStatus = AttendanceCorrectionRequestStatus;

/** 申請の一覧の条件。指定しない項目は空にする。 */
export interface RequestFilter {
  from: string;
  to: string;
  status: RequestStatus | '';
}

/** 条件の処理状態の選択肢。 */
export const FILTER_STATUSES: readonly RequestStatus[] = [
  'PENDING',
  'APPROVED',
  'REJECTED',
];

export const NO_FILTER: RequestFilter = { from: '', to: '', status: '' };

/** 条件の誤りの説明を返す。誤りが無ければ null (UC-310 Alt-3、UC-318 Alt-3)。 */
export function filterError({ from, to }: RequestFilter): string | null {
  return from && to && from > to
    ? '開始日には、終了日以前の日付を指定してください。'
    : null;
}

/** 条件を、一覧を取得する API のクエリにする。 */
export function filterParams(filter: RequestFilter) {
  return {
    period_start: filter.from || undefined,
    period_end: filter.to || undefined,
    statuses: filter.status ? [filter.status] : undefined,
  };
}
