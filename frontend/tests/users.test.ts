import { afterEach, describe, expect, it, vi } from 'vitest';
import type { User } from '../src/api/generated/model';
import { availableOperations } from '../src/master-user';
import {
  assignUnits,
  changeProfile,
  changeRoles,
  changeUnit,
  fetchLaterShiftCount,
  fetchUser,
  findUserId,
  INITIAL_SEARCH,
  registerUser,
  removeUser,
  rolesText,
  searchParams,
  unitsText,
  userInfoError,
} from '../src/users';

const INFO = { name: '氏名', username: 'user.1', password: 'passw0rd' };
const USER: User = {
  id: 2,
  name: '氏名',
  username: 'user.1',
  deleted_at: null,
  organization_unit: null,
  is_master_data_manager: false,
  is_attendance_manager: false,
  managed_units: [],
};

function stub(status: number, body: unknown = null) {
  const calls: Array<{ url: string; method?: string; body?: unknown }> = [];
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
    calls.push({
      url: url.replace('/api/v1', ''),
      method: init?.method,
      body: init?.body ? JSON.parse(init.body as string) : undefined,
    });
    return Promise.resolve(
      status === 204 || status === 201
        ? new Response(null, { status })
        : Response.json(body, { status }),
    );
  });
  return calls;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('userInfoError', () => {
  it.each([
    [{}, null],
    [{ name: 'あ'.repeat(30) }, null],
    [{ name: ' ' }, '氏名'],
    [{ name: 'あ'.repeat(31) }, '氏名'],
    [{ username: 'abc' }, 'ユーザーID'],
    [{ username: 'a'.repeat(21) }, 'ユーザーID'],
    [{ username: 'user 1' }, 'ユーザーID'],
    [{ username: 'ユーザー' }, 'ユーザーID'],
    [{ password: 'passw0r' }, 'パスワード'],
    [{ password: 'password' }, 'パスワード'],
    [{ password: '12345678' }, 'パスワード'],
    [{ password: '' }, 'パスワード'],
  ])('%o を検査する', (change, expected) => {
    const error = userInfoError({ ...INFO, ...change }, true);
    if (expected === null) expect(error).toBeNull();
    else expect(error).toContain(expected);
  });

  it('変更では、パスワードが空でもよい。入力した場合は検査する', () => {
    expect(userInfoError({ ...INFO, password: '' }, false)).toBeNull();
    expect(userInfoError({ ...INFO, password: 'short' }, false)).toContain(
      'パスワード',
    );
  });
});

describe('searchParams', () => {
  it('指定していない条件は渡さない', () => {
    const params = searchParams({ ...INITIAL_SEARCH, name: ' ' });
    expect(Object.values(params).every((value) => value === undefined)).toBe(
      true,
    );
  });

  it('権限「なし」は、どちらの権限も持たないことを条件にする', () => {
    expect(searchParams({ ...INITIAL_SEARCH, role: 'none' })).toMatchObject({
      is_master_data_manager: false,
      is_attendance_manager: false,
    });
    expect(
      searchParams({ ...INITIAL_SEARCH, role: 'attendance' }),
    ).not.toHaveProperty('is_master_data_manager');
  });
});

describe('rolesText・unitsText', () => {
  it('名称を並べ、無ければ「なし」にする', () => {
    expect(rolesText(USER)).toBe('なし');
    expect(
      rolesText({ is_master_data_manager: true, is_attendance_manager: true }),
    ).toBe('マスタ管理者、勤怠管理者');
    expect(unitsText([])).toBe('なし');
    expect(
      unitsText([
        { id: 1, name: 'A' },
        { id: 2, name: 'B' },
      ]),
    ).toBe('A、B');
  });
});

describe('availableOperations', () => {
  const keys = (user: User, ownId = 1) =>
    availableOperations(user, ownId).map(([key]) => key);

  it('自分自身の権限の変更と削除、勤怠管理者でないユーザーへの割り当ては出さない', () => {
    expect(keys(USER)).toEqual(['profile', 'roles', 'unit', 'delete']);
    expect(keys({ ...USER, is_attendance_manager: true }, 2)).toEqual([
      'profile',
      'unit',
      'managedUnits',
    ]);
  });

  it('削除済みユーザーには何も出さない', () => {
    expect(keys({ ...USER, deleted_at: '2026-12-01T00:00:00+09:00' })).toEqual(
      [],
    );
  });

  it('所属の有無で名称を変える', () => {
    const label = (user: User) =>
      availableOperations(user, 1).find(([key]) => key === 'unit')?.[1];
    expect(label(USER)).toBe('所属を設定する');
    expect(label({ ...USER, organization_unit: { id: 1, name: 'A' } })).toBe(
      '所属を変更する',
    );
  });
});

describe('ユーザーの取得', () => {
  it('ユーザーID が全体で一致するユーザーの ID を返す', async () => {
    stub(200, [{ ...USER, id: 8, username: 'user.10' }, USER]);
    expect(await findUserId('user.1')).toBe(2);
    stub(200, [{ ...USER, id: 8, username: 'user.10' }]);
    expect(await findUserId('user.1')).toBeNull();
    stub(500, {});
    expect(await findUserId('user.1')).toBeNull();
  });

  it('無いユーザーと、取得の失敗を分ける', async () => {
    stub(404, { code: 'NOT_FOUND', message: '' });
    expect(await fetchUser(9)).toEqual({
      kind: 'failed',
      message: '指定されたユーザーはいません。',
    });
    stub(500, {});
    expect(await fetchUser(9)).toEqual({
      kind: 'failed',
      message: 'ユーザーを取得できませんでした。',
    });
  });

  it('翌日以降のシフトの件数を返す', async () => {
    stub(200, { count: 3 });
    expect(await fetchLaterShiftCount(2)).toEqual({ kind: 'loaded', value: 3 });
  });
});

describe('ユーザーの保存', () => {
  it('登録では前後の空白を除いた氏名を渡す', async () => {
    const calls = stub(201);
    expect(await registerUser({ ...INFO, name: ' 氏名 ' })).toEqual({
      kind: 'submitted',
    });
    expect(calls[0]).toMatchObject({ url: '/users', body: INFO });
  });

  it('変更でパスワードが空なら、パスワードを渡さない', async () => {
    const calls = stub(204);
    await changeProfile(2, { ...INFO, password: '' });
    expect(calls[0]?.body).toEqual({ name: '氏名', username: 'user.1' });
  });

  it('それぞれの API を呼ぶ', async () => {
    const calls = stub(204);
    const roles = {
      is_master_data_manager: false,
      is_attendance_manager: true,
    };
    await changeRoles(2, roles);
    await changeUnit(2, 5);
    await assignUnits(2, [5, 6]);
    await removeUser(2);
    expect(calls).toMatchObject([
      { url: '/users/2/roles', method: 'PUT', body: roles },
      {
        url: '/users/2/organization-unit',
        method: 'PUT',
        body: { organization_unit: 5 },
      },
      {
        url: '/users/2/managed-units',
        method: 'PUT',
        body: { organization_units: [5, 6] },
      },
      { url: '/users/2', method: 'DELETE' },
    ]);
  });

  it.each([
    ['INVALID_INPUT', 'invalid', '誤り'],
    ['USERNAME_DUPLICATED', 'invalid', '同じユーザーID'],
    ['SELF_TARGET', 'rejected', '自分自身'],
    ['NOT_ATTENDANCE_MANAGER', 'rejected', '勤怠管理者権限を持たない'],
    ['NOT_FOUND', 'rejected', '削除済み'],
    ['FORBIDDEN', 'rejected', 'マスタ管理者権限が無い'],
    ['INTERNAL_ERROR', 'failed', '保存に失敗'],
  ])('%s は %s にする', async (code, kind, message) => {
    stub(409, { code, message: '' });
    const outcome = await changeProfile(2, INFO);
    expect(outcome.kind).toBe(kind);
    expect('message' in outcome && outcome.message).toContain(message);
  });
});
