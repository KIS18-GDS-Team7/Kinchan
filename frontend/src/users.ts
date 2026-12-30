import {
  changeUserRoles,
  createUser,
  deleteUser,
  getUser,
  getUserShiftsAfterTodayCount,
  listUsers,
  setManagedUnits,
  setUserOrganizationUnit,
  updateUserProfile,
} from './api/generated/kinchan';
import type {
  ErrorResponse,
  OrganizationUnit,
  User,
} from './api/generated/model';
import type { LoadResult } from './attendance';
import type { SubmitOutcome } from './correction';
import { submit } from './submission';

/** 権限の条件。空なら絞らない。none は、権限を持たないユーザー。 */
export type RoleFilter = '' | 'master' | 'attendance' | 'none';

/** ユーザーの一覧の条件。 */
export interface UserSearch {
  name: string;
  username: string;
  role: RoleFilter;
  unit: number | null;
  includeDeleted: boolean;
}

export const INITIAL_SEARCH: UserSearch = {
  name: '',
  username: '',
  role: '',
  unit: null,
  includeDeleted: false,
};

/** ユーザー情報の入力。 */
export interface UserInfo {
  name: string;
  username: string;
  /** 変更で空なら、パスワードは変更しない (UC-102 Alt-3)。 */
  password: string;
}

export type Roles = Pick<
  User,
  'is_master_data_manager' | 'is_attendance_manager'
>;

const PERMISSION = 'マスタ管理者権限';
const DUPLICATED_MESSAGE =
  '同じユーザーIDのユーザーが登録されています。別のユーザーIDを入力してください。';

/** 権限を表示する文言にする。 */
export function rolesText(roles: Roles): string {
  return (
    [
      roles.is_master_data_manager && 'マスタ管理者',
      roles.is_attendance_manager && '勤怠管理者',
    ]
      .filter(Boolean)
      .join('、') || 'なし'
  );
}

/** 所属単位の名称を並べる。 */
export function unitsText(units: OrganizationUnit[]): string {
  return units.map(({ name }) => name).join('、') || 'なし';
}

const ROLE_PARAMS: Readonly<Record<RoleFilter, Partial<Roles>>> = {
  '': {},
  master: { is_master_data_manager: true },
  attendance: { is_attendance_manager: true },
  none: { is_master_data_manager: false, is_attendance_manager: false },
};

/** 条件を API のクエリにする。 */
export function searchParams(search: UserSearch) {
  return {
    name: search.name.trim() || undefined,
    username: search.username.trim() || undefined,
    organization_unit: search.unit ?? undefined,
    include_deleted: search.includeDeleted || undefined,
    ...ROLE_PARAMS[search.role],
  };
}

/** ユーザー情報の誤りを返す。誤りが無ければ null (UC-101 Alt-1、UC-102 Alt-1)。 */
export function userInfoError(
  { name, username, password }: UserInfo,
  passwordRequired: boolean,
): string | null {
  const length = [...name.trim()].length;
  if (length < 1 || length > 30) {
    return '氏名を1〜30文字で入力してください。';
  }
  if (!/^[A-Za-z0-9._-]{4,20}$/.test(username)) {
    return 'ユーザーIDを、半角英数字と . _ - の4〜20文字で入力してください。';
  }
  if (!password && !passwordRequired) return null;
  return password.length >= 8 &&
    /[A-Za-z]/.test(password) &&
    /[0-9]/.test(password)
    ? null
    : 'パスワードを、英字と数字を含む8文字以上で入力してください。';
}

/** 条件に合うユーザーの一覧を取得する (UC-107)。 */
export async function fetchUsers(
  search: UserSearch,
): Promise<LoadResult<User[]>> {
  try {
    const response = await listUsers(searchParams(search));
    if (response.status === 200) {
      return { kind: 'loaded', value: response.data };
    }
  } catch {
    // 応答が 200 以外の場合と同じ扱いにする
  }
  return { kind: 'failed', message: 'ユーザーを取得できませんでした。' };
}

/** ユーザーを取得する。 */
export async function fetchUser(id: number): Promise<LoadResult<User>> {
  try {
    const response = await getUser(id);
    if (response.status === 200) {
      return { kind: 'loaded', value: response.data };
    }
    if (response.status === 404) {
      return { kind: 'failed', message: '指定されたユーザーはいません。' };
    }
  } catch {
    // 応答が 200 以外の場合と同じ扱いにする
  }
  return { kind: 'failed', message: 'ユーザーを取得できませんでした。' };
}

/** 登録したユーザーの ID を、ユーザーID で探して返す。登録の応答には ID が無い。 */
export async function findUserId(username: string): Promise<number | null> {
  const result = await fetchUsers({ ...INITIAL_SEARCH, username });
  return result.kind === 'loaded'
    ? (result.value.find((user) => user.username === username)?.id ?? null)
    : null;
}

/** 勤務日が翌日以降のシフトの件数を取得する。 */
export async function fetchLaterShiftCount(
  id: number,
): Promise<LoadResult<number>> {
  try {
    const response = await getUserShiftsAfterTodayCount(id);
    if (response.status === 200) {
      return { kind: 'loaded', value: response.data.count };
    }
  } catch {
    // 応答が 200 以外の場合と同じ扱いにする
  }
  return {
    kind: 'failed',
    message:
      '翌日以降のシフトの件数を取得できなかったため、ユーザーを削除できません。',
  };
}

function userError(
  label: string,
  { code }: Partial<ErrorResponse>,
): SubmitOutcome | null {
  switch (code) {
    case 'INVALID_INPUT':
      return { kind: 'invalid', message: '入力した内容に誤りがあります。' };
    case 'USERNAME_DUPLICATED':
      return { kind: 'invalid', message: DUPLICATED_MESSAGE };
    case 'SELF_TARGET':
      return {
        kind: 'rejected',
        message: `対象が自分自身であるため、${label}はできません。`,
      };
    case 'NOT_ATTENDANCE_MANAGER':
      return {
        kind: 'rejected',
        message: `対象のユーザーが勤怠管理者権限を持たないため、${label}はできません。`,
      };
    case 'NOT_FOUND':
      return {
        kind: 'rejected',
        message: `対象が見つからないか、ユーザーが削除済みであるため、${label}はできません。`,
      };
    default:
      return null;
  }
}

function submitUser(
  label: string,
  send: () => Promise<{ status: number; data: unknown }>,
): Promise<SubmitOutcome> {
  return submit(label, PERMISSION, send, (error) => userError(label, error));
}

/** ユーザーを登録する (UC-101)。 */
export function registerUser(info: UserInfo): Promise<SubmitOutcome> {
  return submitUser('ユーザーの登録', () =>
    createUser({ ...info, name: info.name.trim() }),
  );
}

/** ユーザー情報を変更する (UC-102)。 */
export function changeProfile(
  id: number,
  { name, username, password }: UserInfo,
): Promise<SubmitOutcome> {
  return submitUser('ユーザー情報の変更', () =>
    updateUserProfile(id, {
      name: name.trim(),
      username,
      ...(password && { password }),
    }),
  );
}

/** 権限を変更する (UC-104)。 */
export function changeRoles(id: number, roles: Roles): Promise<SubmitOutcome> {
  return submitUser('権限の変更', () => changeUserRoles(id, roles));
}

/** 所属を設定または変更する (UC-105・UC-106)。 */
export function changeUnit(id: number, unitId: number): Promise<SubmitOutcome> {
  return submitUser('所属の変更', () =>
    setUserOrganizationUnit(id, { organization_unit: unitId }),
  );
}

/** 管理先を割り当てる (UC-109)。 */
export function assignUnits(
  id: number,
  unitIds: number[],
): Promise<SubmitOutcome> {
  return submitUser('管理先の割り当て', () =>
    setManagedUnits(id, { organization_units: unitIds }),
  );
}

/** ユーザーを削除する (UC-103)。 */
export function removeUser(id: number): Promise<SubmitOutcome> {
  return submitUser('ユーザーの削除', () => deleteUser(id));
}
