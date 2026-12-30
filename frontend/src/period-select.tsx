import type { ShiftPreferencePeriod } from './api/generated/model';
import { formatPeriod } from './calendar';
import { targetPeriod } from './shifts';

/** 対象期間のプルダウン。value が空なら、選択を促す項目を表示する。 */
export function PeriodSelect({
  periods,
  value,
  onChange,
}: {
  periods: ShiftPreferencePeriod[];
  value: number | null;
  onChange: (id: number) => void;
}) {
  return (
    <label className="field">
      対象期間
      <select
        value={value ?? ''}
        onChange={(event) => onChange(Number(event.target.value))}
      >
        {value === null && (
          <option value="" disabled>
            対象期間を選択してください
          </option>
        )}
        {periods.map((period) => (
          <option key={period.id} value={period.id}>
            {formatPeriod(targetPeriod(period))}
          </option>
        ))}
      </select>
    </label>
  );
}
