import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Notification } from '../src/api/generated/model';
import {
  fetchNotifications,
  fetchRelatedTarget,
  targetRef,
} from '../src/notifications';

const ME = 7;
const own = { user: { id: ME, name: '' } };
const other = { user: { id: 8, name: '' } };

afterEach(() => {
  vi.unstubAllGlobals();
});

/** パス (`/api/v1` より後) ごとの応答を返す。応答が無いパスは 404 にする。 */
function stubApi(responses: Record<string, unknown>) {
  vi.stubGlobal('fetch', (url: string) => {
    const path = (url.split('?')[0] ?? '').replace('/api/v1', '');
    return Promise.resolve(
      path in responses
        ? Response.json(responses[path])
        : Response.json({ code: 'NOT_FOUND', message: '' }, { status: 404 }),
    );
  });
}

describe('fetchNotifications', () => {
  it('作成日時の新しい順に返す', async () => {
    stubApi({
      '/me/notifications': [
        { id: 1, created_at: '2026-12-01T09:00:00+09:00' },
        { id: 2, created_at: '2026-12-02T09:00:00+09:00' },
        { id: 3, created_at: '2026-12-02T09:00:00+09:00' },
      ],
    });
    const result = await fetchNotifications();
    expect(
      result.kind === 'loaded' && result.value.map(({ id }) => id),
    ).toEqual([3, 2, 1]);
  });

  it('取得できない場合は、通知なしにせず理由を返す', async () => {
    vi.stubGlobal('fetch', () => Promise.reject(new Error('network')));
    expect(await fetchNotifications()).toMatchObject({ kind: 'failed' });
  });
});

describe('targetRef', () => {
  const notification = {
    id: 1,
    content: '',
    created_at: '',
    target_type: null,
    target_id: null,
  } satisfies Notification;

  it('関連する対象が無ければ null を返す', () => {
    expect(targetRef(notification)).toBeNull();
    expect(
      targetRef({ ...notification, target_type: 'SHIFT', target_id: 5 }),
    ).toEqual({ type: 'SHIFT', id: 5 });
  });
});

describe('fetchRelatedTarget', () => {
  const PERIOD = {
    id: 1,
    target_start_date: '2026-12-01',
    target_end_date: '2026-12-31',
  };
  const PERIODS = '/me/organization-unit/shift-preference-periods';

  it('自分のシフト希望を、希望日を含む対象期間と返す', async () => {
    stubApi({
      '/shift-preferences/5': { ...own, preferred_date: '2026-12-31' },
      [PERIODS]: [PERIOD],
    });
    expect(
      await fetchRelatedTarget({ type: 'SHIFT_PREFERENCE', id: 5 }, ME),
    ).toEqual({
      kind: 'loaded',
      value: { type: 'SHIFT_PREFERENCE', id: 5, period: PERIOD },
    });
  });

  it('対象期間を取得できなくても、シフト希望は返す', async () => {
    stubApi({
      '/shift-preferences/5': { ...own, preferred_date: '2026-12-31' },
    });
    expect(
      await fetchRelatedTarget({ type: 'SHIFT_PREFERENCE', id: 5 }, ME),
    ).toMatchObject({ kind: 'loaded', value: { period: null } });
  });

  it('自分の申請は、申請として返す', async () => {
    stubApi({
      '/attendance-correction-requests/5': {
        ...own,
        target_date: '2026-12-01',
      },
      '/shift-reschedule-requests/6': { shift: 9 },
      '/shifts/9': own,
    });
    expect(
      await fetchRelatedTarget(
        { type: 'ATTENDANCE_CORRECTION_REQUEST', id: 5 },
        ME,
      ),
    ).toMatchObject({ value: { id: 5, date: '2026-12-01' } });
    expect(
      await fetchRelatedTarget({ type: 'SHIFT_RESCHEDULE_REQUEST', id: 6 }, ME),
    ).toMatchObject({ value: { type: 'SHIFT_RESCHEDULE_REQUEST', id: 6 } });
  });

  it.each([
    ['SHIFT_PREFERENCE', '/mgr/hopes?request=5'],
    ['ATTENDANCE_CORRECTION_REQUEST', '/mgr/corrections?request=5'],
    ['SHIFT_RESCHEDULE_REQUEST', '/mgr/shift-changes?request=5'],
  ] as const)(
    '管理先の従業員の %s は、勤怠管理者の画面 %s を返す',
    async (type, path) => {
      stubApi({
        '/shift-preferences/5': other,
        '/attendance-correction-requests/5': other,
        '/shift-reschedule-requests/5': { shift: 9 },
        '/shifts/9': other,
      });
      expect(await fetchRelatedTarget({ type, id: 5 }, ME)).toEqual({
        kind: 'loaded',
        value: { type: 'MANAGED', path },
      });
    },
  );

  it('勤怠記録を、同じ日のシフトと申請を合わせて返す', async () => {
    const record = { id: 5, target_date: '2026-12-01', punches: [] };
    stubApi({
      '/attendance-records/5': record,
      '/attendance-records/6': { ...record, id: 6 },
      '/me/attendance-records': [record],
      '/me/shifts': [],
      '/me/attendance-correction-requests': [],
    });
    expect(
      await fetchRelatedTarget({ type: 'ATTENDANCE_RECORD', id: 5 }, ME),
    ).toMatchObject({ value: { day: { date: '2026-12-01', record } } });
    // 同じ日の、別の従業員の勤怠記録
    expect(
      await fetchRelatedTarget({ type: 'ATTENDANCE_RECORD', id: 6 }, ME),
    ).toMatchObject({ kind: 'failed' });
  });

  it.each([
    ['SHIFT', 'シフト'],
    ['SHIFT_PREFERENCE', 'シフト希望'],
    ['ATTENDANCE_CORRECTION_REQUEST', '勤怠修正申請'],
    ['SHIFT_RESCHEDULE_REQUEST', 'シフト日時変更申請'],
    ['ATTENDANCE_RECORD', '勤怠記録'],
  ] as const)('%s が範囲から外れていれば、理由を返す', async (type, label) => {
    stubApi({});
    expect(await fetchRelatedTarget({ type, id: 5 }, ME)).toEqual({
      kind: 'failed',
      message: `関連する${label}を取得できませんでした。`,
    });
  });
});
