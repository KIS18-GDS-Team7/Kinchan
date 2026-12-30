import {
  listMyAttendanceCorrectionRequests,
  listMyShiftPreferences,
} from './api/generated/kinchan';

/**
 * 自分の未処理の申請の件数を返す。取得できなければ null。
 * 件数を取得できなくても、画面には一覧へのリンクを表示する。
 */
async function countPending(
  list: () => Promise<{ status: number; data: unknown }>,
): Promise<number | null> {
  try {
    const { status, data } = await list();
    return status === 200 && Array.isArray(data) ? data.length : null;
  } catch {
    return null;
  }
}

/** 自分の未処理の勤怠修正申請の件数を取得する。 */
export function fetchPendingCorrectionCount(): Promise<number | null> {
  return countPending(() =>
    listMyAttendanceCorrectionRequests({ statuses: ['PENDING'] }),
  );
}

/** 自分の未処理のシフト希望の件数を取得する。 */
export function fetchPendingPreferenceCount(): Promise<number | null> {
  return countPending(() => listMyShiftPreferences({ statuses: ['PENDING'] }));
}
