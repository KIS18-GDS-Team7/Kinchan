import {
  listManagedOrganizationUnits,
  listManagedUsers,
} from './api/generated/kinchan';
import type { ManagedUser, OrganizationUnit } from './api/generated/model';
import type { LoadResult } from './attendance';
import { filterParams, type RequestFilter } from './request-filter';

/** 勤怠管理者の管理先と、管理先の従業員。従業員は削除済みユーザーを含む。 */
export interface ManagedDirectory {
  units: OrganizationUnit[];
  users: ManagedUser[];
}

/** 対象の従業員の条件。指定しない管理先・従業員は null にする。 */
export interface UserFilter {
  unit: number | null;
  user: number | null;
  includeDeleted: boolean;
}

/** 管理先の申請の一覧の条件。 */
export interface ManagedFilter extends RequestFilter, UserFilter {}

export const PENDING_FILTER: ManagedFilter = {
  from: '',
  to: '',
  status: 'PENDING',
  unit: null,
  user: null,
  includeDeleted: false,
};

/** 条件を、管理先の一覧を取得する API のクエリにする。 */
export function managedFilterParams(filter: ManagedFilter) {
  return {
    ...filterParams(filter),
    organization_unit: filter.unit ?? undefined,
    users: filter.user === null ? undefined : [filter.user],
    include_deleted: filter.includeDeleted || undefined,
  };
}

/** 条件の従業員の選択肢を返す。選択中の管理先と、削除済みを含めるかで絞る。 */
export function selectableUsers(
  users: ManagedUser[],
  { unit, includeDeleted }: Pick<UserFilter, 'unit' | 'includeDeleted'>,
): ManagedUser[] {
  return users.filter(
    (user) =>
      (unit === null || user.organization_unit.id === unit) &&
      (includeDeleted || user.deleted_at === null),
  );
}

/** 条件を変える。選択肢から外れた従業員の選択は外す。 */
export function changeFilter<Filter extends UserFilter>(
  filter: Filter,
  change: Partial<Filter>,
  users: ManagedUser[],
): Filter {
  const next = { ...filter, ...change };
  return selectableUsers(users, next).some(({ id }) => id === next.user)
    ? next
    : { ...next, user: null };
}

/** 氏名を返す。削除済みユーザーなら、そのことを付ける。 */
export function managedUserName(
  user: Pick<ManagedUser, 'id' | 'name'>,
  users: ManagedUser[],
): string {
  return isDeletedUser(user.id, users) ? `${user.name}（削除済み）` : user.name;
}

/** 削除済みユーザーか。 */
export function isDeletedUser(id: number, users: ManagedUser[]): boolean {
  return users.some((user) => user.id === id && user.deleted_at !== null);
}

/** 管理先と、管理先の従業員を取得する。 */
export async function fetchManagedDirectory(): Promise<
  LoadResult<ManagedDirectory>
> {
  try {
    const [units, users] = await Promise.all([
      listManagedOrganizationUnits(),
      listManagedUsers({ include_deleted: true }),
    ]);
    if (units.status === 200 && users.status === 200) {
      return {
        kind: 'loaded',
        value: { units: units.data, users: users.data },
      };
    }
  } catch {
    // 応答が 200 以外の場合と同じ扱いにする
  }
  return { kind: 'failed', message: '管理先を取得できませんでした。' };
}
