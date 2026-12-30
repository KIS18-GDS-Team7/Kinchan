import { useEffect, useState } from 'react';
import type {
  OrganizationUnit,
  ShiftPreference,
  ShiftPreferencePeriod,
} from './api/generated/model';
import type { LoadResult } from './attendance';
import {
  dateInJapan,
  formatDateTime,
  formatDateWithWeekday,
  formatPeriod,
} from './calendar';
import { PeriodSelect } from './period-select';
import { PreferenceForm } from './preference-form';
import { formatShiftTime } from './punch';
import { RequestDialog } from './request-dialog';
import {
  defaultPeriod,
  fetchPreference,
  fetchPreferences,
  PREFERENCE_STATUS_LABELS,
  withdrawPreference,
} from './shift-preference';
import { fetchPeriods, targetPeriod } from './shifts';

const OUTSIDE_ACCEPTANCE_MESSAGE = 'シフト希望の受付期間外です。';

function formatPreferenceTime(preference: ShiftPreference): string {
  return formatShiftTime({
    start_time: preference.preferred_start_time,
    end_time: preference.preferred_end_time,
  });
}

function PreferenceSummary({
  preference,
  period,
  userName,
  organizationUnit,
}: {
  preference: ShiftPreference;
  /** 希望日を含む対象期間。取得できなければ null。 */
  period: ShiftPreferencePeriod | null;
  userName: string;
  organizationUnit: OrganizationUnit | null;
}) {
  const [start, end] = formatPreferenceTime(preference).split('–');
  return (
    <dl className="definition-list">
      <dt>従業員</dt>
      <dd>{userName}</dd>
      <dt>所属単位</dt>
      <dd>{organizationUnit?.name ?? '未設定'}</dd>
      <dt>希望日</dt>
      <dd>{formatDateWithWeekday(preference.preferred_date)}</dd>
      <dt>処理状態</dt>
      <dd>{PREFERENCE_STATUS_LABELS[preference.status]}</dd>
      <dt>送信日時</dt>
      <dd>
        {preference.submitted_at
          ? formatDateTime(new Date(preference.submitted_at))
          : '未送信'}
      </dd>
      {preference.status === 'REJECTED' && (
        <>
          <dt>却下理由</dt>
          <dd className="multiline">{preference.rejection_reason}</dd>
        </>
      )}
      <dt>対象期間</dt>
      <dd>
        {period ? formatPeriod(targetPeriod(period)) : '取得できませんでした。'}
      </dd>
      <dt>希望開始時刻</dt>
      <dd>{start}</dd>
      <dt>希望終了時刻</dt>
      <dd>{end}</dd>
    </dl>
  );
}

/** 自分のシフト希望の詳細と、取り下げの確認。 */
export function PreferenceDialog({
  id,
  period,
  userName,
  organizationUnit,
  onClose,
  onFinish,
}: {
  id: number;
  /** 希望日を含む対象期間。取得できなければ null。 */
  period: ShiftPreferencePeriod | null;
  userName: string;
  organizationUnit: OrganizationUnit | null;
  onClose: () => void;
  onFinish: (message: string | null) => void;
}) {
  const [detail, setDetail] = useState<LoadResult<ShiftPreference> | null>(
    null,
  );

  useEffect(() => {
    let active = true;
    void fetchPreference(id).then((result) => {
      if (active) setDetail(result);
    });
    return () => {
      active = false;
    };
  }, [id]);

  return (
    <RequestDialog
      label="シフト希望"
      detail={
        detail?.kind === 'loaded'
          ? {
              kind: 'loaded',
              value: {
                status: detail.value.status,
                summary: (
                  <PreferenceSummary
                    preference={detail.value}
                    period={period}
                    userName={userName}
                    organizationUnit={organizationUnit}
                  />
                ),
              },
            }
          : detail
      }
      withdraw={() => withdrawPreference(id)}
      onClose={onClose}
      onFinish={onFinish}
    />
  );
}

/** 対象期間の自分のシフト希望 (UC-311・UC-315)。対象期間ごとに描画し直す。 */
function PeriodPreferences({
  period,
  userName,
  organizationUnit,
  onNoticeChange,
}: {
  period: ShiftPreferencePeriod;
  userName: string;
  organizationUnit: OrganizationUnit;
  onNoticeChange: (notice: string | null) => void;
}) {
  const { from, to } = targetPeriod(period);
  const [result, setResult] = useState<LoadResult<ShiftPreference[]> | null>(
    null,
  );
  // 取り下げの後に取得し直すための番号
  const [revision, setRevision] = useState(0);
  const [selectedId, setSelectedId] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    void fetchPreferences({ from, to }).then((next) => {
      if (active) setResult(next);
    });
    return () => {
      active = false;
    };
  }, [from, to, revision]);

  return (
    <>
      <div aria-live="polite">
        {result === null && <p className="card">読み込み中です。</p>}
        {result?.kind === 'failed' && <p className="card">{result.message}</p>}
        {result?.kind === 'loaded' && result.value.length === 0 && (
          <p className="card">この対象期間のシフト希望はありません。</p>
        )}
        {result?.kind === 'loaded' && result.value.length > 0 && (
          <ul className="plain-list day-list">
            {result.value.map((preference) => {
              const date = formatDateWithWeekday(preference.preferred_date);
              return (
                <li key={preference.id} className="card">
                  <div className="day-head">
                    <h2>{date}</h2>
                    <button
                      type="button"
                      className="btn"
                      aria-label={`${date}の${PREFERENCE_STATUS_LABELS[preference.status]}のシフト希望の詳細`}
                      onClick={() => {
                        onNoticeChange(null);
                        setSelectedId(preference.id);
                      }}
                    >
                      詳細
                    </button>
                  </div>
                  <dl className="definition-list">
                    <dt>希望時刻</dt>
                    <dd>{formatPreferenceTime(preference)}</dd>
                    <dt>処理状態</dt>
                    <dd>{PREFERENCE_STATUS_LABELS[preference.status]}</dd>
                  </dl>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      {selectedId !== null && (
        <PreferenceDialog
          id={selectedId}
          period={period}
          userName={userName}
          organizationUnit={organizationUnit}
          onClose={() => setSelectedId(null)}
          onFinish={(message) => {
            setSelectedId(null);
            onNoticeChange(message);
            setRevision(revision + 1);
          }}
        />
      )}
    </>
  );
}

interface ScreenProps {
  user: { name: string };
  organizationUnit: OrganizationUnit;
  /** URL で指定された対象期間の ID。 */
  periodId: number | null;
  onNoticeChange: (notice: string | null) => void;
}

/** 対象期間を取得し、選択した対象期間の一覧または入力を表示する。 */
function PreferenceScreen({
  user,
  organizationUnit,
  entering,
  periodId,
  onNoticeChange,
}: ScreenProps & { entering: boolean }) {
  const [periods, setPeriods] = useState<LoadResult<
    ShiftPreferencePeriod[]
  > | null>(null);
  const [selectedId, setSelectedId] = useState(periodId);

  useEffect(() => {
    let active = true;
    void fetchPeriods().then((next) => {
      if (active) setPeriods(next);
    });
    return () => {
      active = false;
    };
  }, []);

  if (!periods) return <p className="card">読み込み中です。</p>;
  if (periods.kind === 'failed') {
    return <p className="card">{periods.message}</p>;
  }
  if (periods.value.length === 0) {
    return <p className="card">対象期間が登録されていません。</p>;
  }
  // 入力できるのは、受付期間中の対象期間だけ
  const choices = entering
    ? periods.value.filter((period) => period.is_accepting)
    : periods.value;
  const period =
    choices.find(({ id }) => id === selectedId) ??
    defaultPeriod(choices, dateInJapan(new Date()));
  if (!period) {
    return (
      <section className="card">
        <p>{OUTSIDE_ACCEPTANCE_MESSAGE}</p>
        <a href="#/emp/hopes">シフト希望一覧</a>
      </section>
    );
  }
  return (
    <>
      <section className="card stack">
        <PeriodSelect
          periods={choices}
          value={period.id}
          onChange={(id) => {
            onNoticeChange(null);
            setSelectedId(id);
          }}
        />
        {!entering &&
          (period.is_accepting ? (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                onNoticeChange(null);
                window.location.hash = `/emp/hope?period=${period.id}`;
              }}
            >
              シフト希望を入力する
            </button>
          ) : (
            <p>{OUTSIDE_ACCEPTANCE_MESSAGE}</p>
          ))}
      </section>
      {entering ? (
        <PreferenceForm
          key={period.id}
          target={period}
          onFinish={(message) => {
            onNoticeChange(message);
            // 「戻る」で送信済みの入力に戻らないよう、履歴を置き換える
            window.location.replace(`#/emp/hopes?period=${period.id}`);
          }}
        />
      ) : (
        <PeriodPreferences
          key={period.id}
          period={period}
          userName={user.name}
          organizationUnit={organizationUnit}
          onNoticeChange={onNoticeChange}
        />
      )}
    </>
  );
}

/** 従業員のシフト希望一覧画面 (UC-311・UC-315) と、シフト希望提出画面 (UC-307)。 */
export function EmployeeShiftPreferences({
  organizationUnit,
  entering,
  periodId,
  user,
}: Omit<ScreenProps, 'organizationUnit' | 'onNoticeChange'> & {
  organizationUnit: OrganizationUnit | null;
  /** シフト希望提出画面を表示するか。 */
  entering: boolean;
}) {
  // 提出画面での結果を移動先の一覧に表示するため、2 つの画面の外で持つ
  const [notice, setNotice] = useState<string | null>(null);

  if (!organizationUnit) {
    return (
      <p className="card">
        所属が設定されていないため、シフト希望を表示できません。
      </p>
    );
  }
  return (
    <div className="stack">
      <div role="status">
        {!entering && notice && <p className="card">{notice}</p>}
      </div>
      <PreferenceScreen
        key={`${entering}-${periodId}`}
        user={user}
        organizationUnit={organizationUnit}
        entering={entering}
        periodId={periodId}
        onNoticeChange={setNotice}
      />
    </div>
  );
}
