import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ManagedUser } from '../src/api/generated/model';
import { decide, insertTemplate } from '../src/decision';
import {
  changeFilter,
  managedFilterParams,
  managedUserName,
  PENDING_FILTER,
  selectableUsers,
} from '../src/managed';
import {
  approveCorrection,
  fetchManagedCorrection,
  fetchManagedCorrections,
  formatDifference,
  rejectCorrection,
} from '../src/managed-corrections';

const user = (id: number, unit: number, deleted = false): ManagedUser => ({
  id,
  name: `従業員${id}`,
  attendance_status: 'OFF_DUTY',
  deleted_at: deleted ? '2026-12-01T00:00:00+09:00' : null,
  organization_unit: { id: unit, name: `所属${unit}` },
});
const USERS = [user(1, 1), user(2, 2), user(3, 1, true)];

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('管理先の条件', () => {
  it('最初は「未処理」だけで絞る', () => {
    expect(managedFilterParams(PENDING_FILTER)).toEqual({
      statuses: ['PENDING'],
    });
  });

  it('指定した条件をクエリにする', () => {
    expect(
      managedFilterParams({
        from: '2026-12-01',
        to: '2026-12-31',
        status: '',
        unit: 2,
        user: 3,
        includeDeleted: true,
      }),
    ).toEqual({
      period_start: '2026-12-01',
      period_end: '2026-12-31',
      organization_unit: 2,
      users: [3],
      include_deleted: true,
    });
  });

  it('従業員の選択肢を、管理先と削除済みを含めるかで絞る', () => {
    const ids = (unit: number | null, includeDeleted: boolean) =>
      selectableUsers(USERS, { unit, includeDeleted }).map(({ id }) => id);
    expect(ids(null, false)).toEqual([1, 2]);
    expect(ids(1, false)).toEqual([1]);
    expect(ids(1, true)).toEqual([1, 3]);
  });

  it('選択肢から外れた従業員の選択を外す', () => {
    const filter = { ...PENDING_FILTER, user: 1 };
    expect(changeFilter(filter, { unit: 1 }, USERS).user).toBe(1);
    expect(changeFilter(filter, { unit: 2 }, USERS).user).toBeNull();
    const deleted = { ...PENDING_FILTER, user: 3, includeDeleted: true };
    expect(
      changeFilter(deleted, { includeDeleted: false }, USERS).user,
    ).toBeNull();
  });

  it('削除済みユーザーの氏名に、削除済みと付ける', () => {
    expect(USERS.map((each) => managedUserName(each, USERS))).toEqual([
      '従業員1',
      '従業員2',
      '従業員3（削除済み）',
    ]);
  });
});

describe('insertTemplate', () => {
  it('入力済みの却下理由を残して挿入する', () => {
    expect(insertTemplate(' ', '定型文')).toBe('定型文');
    expect(insertTemplate('理由\n', '定型文')).toBe('理由\n定型文');
  });
});

describe('decide', () => {
  it.each([
    [400, 'INVALID_INPUT', 'invalid', '却下理由'],
    [409, 'NOT_PENDING', 'rejected', '未処理'],
    [409, 'PUNCHES_INCONSISTENT', 'rejected', '整合していない'],
    [409, 'SHIFT_WORKED', 'rejected', '勤務済み'],
    [409, 'SHIFT_DELETED', 'rejected', '削除済み'],
    [409, 'WORK_DATE_IN_PAST', 'rejected', '当日より前'],
    [409, 'OUTSIDE_SHIFT_PREFERENCE_PERIOD', 'rejected', '対象期間'],
    [409, 'SHIFT_OVERLAPPING', 'rejected', '重複'],
    [404, 'NOT_FOUND', 'rejected', '管理先'],
    [403, 'FORBIDDEN', 'rejected', '権限'],
    [401, 'UNAUTHENTICATED', 'rejected', 'ログイン'],
    [500, 'INTERNAL_ERROR', 'failed', '保存に失敗'],
  ])('%i %s を %s として返す', async (status, code, kind, text) => {
    const outcome = await decide('申請', '承認', () =>
      Promise.resolve({ status, data: { code, message: '' } }),
    );
    expect(outcome).toMatchObject({
      kind,
      message: expect.stringContaining(text) as string,
    });
  });

  it('通信に失敗したら、完了している場合があることを返す', async () => {
    expect(
      await decide('申請', '却下', () => Promise.reject(new Error('network'))),
    ).toEqual({
      kind: 'failed',
      message: expect.stringContaining('却下が完了している場合') as string,
    });
  });
});

describe('勤怠修正申請の承認・却下', () => {
  it('承認と、前後の空白を除いた却下理由を送る', async () => {
    const fetchMock = vi.fn<typeof fetch>(() =>
      Promise.resolve(new Response(null, { status: 204 })),
    );
    vi.stubGlobal('fetch', fetchMock);
    expect(await approveCorrection(5)).toEqual({ kind: 'done' });
    expect(await rejectCorrection(5, ' 理由\n')).toEqual({ kind: 'done' });
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      '/api/v1/attendance-correction-requests/5/approve',
      '/api/v1/attendance-correction-requests/5/reject',
    ]);
    expect(JSON.parse(fetchMock.mock.calls[1]?.[1]?.body as string)).toEqual({
      rejection_reason: '理由',
    });
  });
});

describe('fetchManagedCorrections', () => {
  it('送信日時の新しい順に返す', async () => {
    vi.stubGlobal('fetch', () =>
      Promise.resolve(
        Response.json([
          { id: 1, submitted_at: '2026-12-01T09:00:00+09:00' },
          { id: 2, submitted_at: '2026-12-02T09:00:00+09:00' },
        ]),
      ),
    );
    const result = await fetchManagedCorrections(PENDING_FILTER);
    expect(
      result.kind === 'loaded' && result.value.map(({ id }) => id),
    ).toEqual([2, 1]);
  });
});

describe('fetchManagedCorrection', () => {
  const REQUEST = '/attendance-correction-requests/5';
  const responses: Record<string, unknown> = {
    [REQUEST]: { id: 5, user: { id: 3 }, target_date: '2026-12-01' },
    [`${REQUEST}/shift-comparison`]: {
      contradicts_shift: false,
      differences: [{ shift: 8 }, { shift: 8 }, { shift: 9 }],
    },
    '/managed/attendance-records': [{ punches: ['打刻'] }],
    '/shifts/8': { id: 8 },
  };
  function stubApi(api: Record<string, unknown>) {
    const urls: string[] = [];
    vi.stubGlobal('fetch', (url: string) => {
      urls.push(url);
      const path = (url.split('?')[0] ?? '').replace('/api/v1', '');
      return Promise.resolve(
        path in api
          ? Response.json(api[path])
          : Response.json({ code: 'NOT_FOUND', message: '' }, { status: 404 }),
      );
    });
    return urls;
  }

  it('申請した従業員の対象日の打刻と、比べたシフトを合わせて返す', async () => {
    const urls = stubApi(responses);
    expect(await fetchManagedCorrection(5)).toMatchObject({
      kind: 'loaded',
      // 取得できないシフト (9) があっても、詳細は返す
      value: { request: { id: 5 }, punches: ['打刻'], shifts: [{ id: 8 }] },
    });
    const query = urls.find((url) => url.includes('attendance-records'));
    expect(query).toContain('users=3');
    expect(query).toContain('include_deleted=true');
    expect(query).toContain('period_start=2026-12-01&period_end=2026-12-01');
    expect(urls.filter((url) => url.endsWith('/shifts/8'))).toHaveLength(1);
  });

  it('比較を取得できない場合は、矛盾なしにせず理由を返す', async () => {
    stubApi({ [REQUEST]: responses[REQUEST] });
    expect(await fetchManagedCorrection(5)).toMatchObject({ kind: 'failed' });
  });
});

describe('formatDifference', () => {
  it.each([
    [0, '差なし'],
    [5, '5分遅い'],
    [-3, '3分早い'],
  ])('%i を「%s」にする', (minutes, expected) => {
    expect(formatDifference(minutes)).toBe(expected);
  });
});
