import { afterEach, describe, expect, it, vi } from 'vitest';
import { PENDING_FILTER } from '../src/managed';
import {
  approveShiftChange,
  fetchManagedShiftChange,
  fetchManagedShiftChanges,
  rejectShiftChange,
} from '../src/managed-shift-changes';

const REQUEST = '/shift-reschedule-requests/5';
const OVERLAPPING = `${REQUEST}/overlapping-shifts`;
const LIST = '/managed/shift-reschedule-requests';

const shift = {
  id: 8,
  user: { id: 2, name: '従業員2' },
  work_date: '2026-12-01',
  start_time: '09:00',
  end_time: '18:00',
  status: 'PUBLISHED',
};
const request = {
  id: 5,
  shift: 8,
  submitted_at: '2026-11-20T09:00:00+09:00',
  shift_change_history: null,
};

/** 応答を返す。Response はそのまま、それ以外は 200 の JSON で返す。 */
function stubApi(api: Record<string, unknown>) {
  const calls: { url: string; body: unknown }[] = [];
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
    calls.push({ url, body: init?.body });
    const path = (url.split('?')[0] ?? '').replace('/api/v1', '');
    const found = api[path];
    if (found instanceof Response) return Promise.resolve(found);
    return Promise.resolve(
      found === undefined
        ? Response.json({ code: 'NOT_FOUND', message: '' }, { status: 404 })
        : Response.json(found),
    );
  });
  return calls;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('fetchManagedShiftChanges', () => {
  it('送信日時の新しい順に、対象のシフトと従業員を合わせて返す', async () => {
    const calls = stubApi({
      [LIST]: [
        request,
        { ...request, id: 6, submitted_at: '2026-11-21T09:00:00+09:00' },
      ],
      '/shifts/8': shift,
    });
    expect(await fetchManagedShiftChanges(PENDING_FILTER)).toMatchObject({
      kind: 'loaded',
      value: [
        { request: { id: 6 }, before: shift, user: { id: 2 } },
        { request: { id: 5 }, before: shift, user: { id: 2 } },
      ],
    });
    expect(calls[0]?.url).toContain('statuses=PENDING');
    // 同じシフトは 1 回だけ取得する
    expect(calls).toHaveLength(2);
  });

  it('承認済の申請では、記録された変更前の値を使う', async () => {
    stubApi({
      [LIST]: [
        {
          ...request,
          shift_change_history: {
            previous_work_date: '2026-11-30',
            previous_start_time: '10:00',
            previous_end_time: '19:00',
          },
        },
      ],
      '/shifts/8': shift,
    });
    expect(await fetchManagedShiftChanges(PENDING_FILTER)).toMatchObject({
      value: [
        {
          before: {
            work_date: '2026-11-30',
            start_time: '10:00',
            end_time: '19:00',
          },
          user: { id: 2 },
        },
      ],
    });
  });

  it('対象のシフトを取得できない申請も、一覧から除かない', async () => {
    stubApi({ [LIST]: [request] });
    expect(await fetchManagedShiftChanges(PENDING_FILTER)).toMatchObject({
      kind: 'loaded',
      value: [{ request: { id: 5 }, before: null, user: null }],
    });
  });
});

describe('fetchManagedShiftChange', () => {
  it('重複するシフトを合わせて返す', async () => {
    stubApi({
      [REQUEST]: request,
      [OVERLAPPING]: [{ ...shift, id: 9 }],
      '/shifts/8': shift,
    });
    expect(await fetchManagedShiftChange(5)).toMatchObject({
      kind: 'loaded',
      value: { user: { id: 2 }, before: shift, overlapping: [{ id: 9 }] },
    });
  });

  it('重複を判定できない場合は、重複なしにせず理由を返す', async () => {
    stubApi({ [REQUEST]: request, '/shifts/8': shift });
    expect(await fetchManagedShiftChange(5)).toMatchObject({ kind: 'failed' });
  });

  it('対象のシフトを取得できない場合は、詳細を返さない', async () => {
    stubApi({ [REQUEST]: request, [OVERLAPPING]: [] });
    expect(await fetchManagedShiftChange(5)).toMatchObject({ kind: 'failed' });
  });
});

describe('シフト日時変更申請の承認・却下', () => {
  const conflict = (code: string) =>
    Response.json({ code, message: '' }, { status: 409 });

  it('承認と却下を送る', async () => {
    const calls = stubApi({
      [`${REQUEST}/approve`]: new Response(null, { status: 204 }),
      [`${REQUEST}/reject`]: new Response(null, { status: 204 }),
    });
    expect(await approveShiftChange(5)).toEqual({ kind: 'done' });
    expect(await rejectShiftChange(5, ' 理由 ')).toEqual({ kind: 'done' });
    expect(JSON.parse(calls[1]?.body as string)).toEqual({
      rejection_reason: '理由',
    });
  });

  it('重複で承認できない場合は、重複するシフトを付けて返す', async () => {
    stubApi({
      [`${REQUEST}/approve`]: conflict('SHIFT_OVERLAPPING'),
      [OVERLAPPING]: [shift, { ...shift, id: 9, status: 'DRAFT' }],
    });
    expect(await approveShiftChange(5)).toMatchObject({
      kind: 'rejected',
      message:
        '変更後の日時が、登録済みのシフトと重複しているため、シフト日時変更申請を承認できません。重複しているシフト：2026/12/01（火） 09:00–18:00、2026/12/01（火） 09:00–18:00（下書き）',
    });
  });

  it('重複するシフトを取得できなくても、承認できないことを返す', async () => {
    stubApi({ [`${REQUEST}/approve`]: conflict('SHIFT_OVERLAPPING') });
    expect(await approveShiftChange(5)).toMatchObject({
      kind: 'rejected',
      message: expect.stringContaining('重複しているため') as string,
    });
  });
});
