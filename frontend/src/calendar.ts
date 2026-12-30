/** 期間。開始日と終了日は `YYYY-MM-DD` で、どちらもその日を含む。 */
export interface Period {
  from: string;
  to: string;
}

export interface CalendarDay {
  date: string;
  day: number;
  inPeriod: boolean;
}

// 端末のタイムゾーンで曜日や日付がずれないよう、日付だけの計算は UTC で行う
function parseDate(date: string): Date {
  return new Date(`${date}T00:00:00Z`);
}

/** 実在する日付の `YYYY-MM-DD` か。 */
export function isValidDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = parseDate(value);
  return !Number.isNaN(date.getTime()) && formatDate(date) === value;
}

function formatDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function lastDateOfMonth(month: string): string {
  const date = parseDate(`${month}-01`);
  date.setUTCMonth(date.getUTCMonth() + 1, 0);
  return formatDate(date);
}

/** 月の初日から末日までの期間を返す。 */
export function monthPeriod(month: string): Period {
  return { from: `${month}-01`, to: lastDateOfMonth(month) };
}

/** 日付を `YYYY/MM/DD（曜日）` にする。 */
export function formatDateWithWeekday(date: string): string {
  const weekday = '日月火水木金土'.charAt(parseDate(date).getUTCDay());
  return `${date.replaceAll('-', '/')}（${weekday}）`;
}

/** 期間を `YYYY/MM/DD–YYYY/MM/DD` にする。 */
export function formatPeriod({ from, to }: Period): string {
  return `${from.replaceAll('-', '/')}–${to.replaceAll('-', '/')}`;
}

/** 期間にかかる月を `YYYY-MM` で返す。 */
export function monthsInPeriod(period: Period): string[] {
  const months: string[] = [];
  const last = period.to.slice(0, 7);
  const date = parseDate(`${period.from.slice(0, 7)}-01`);
  while (formatDate(date).slice(0, 7) <= last) {
    months.push(formatDate(date).slice(0, 7));
    date.setUTCMonth(date.getUTCMonth() + 1);
  }
  return months;
}

/** 期間に含まれる日付を返す。 */
export function datesInPeriod(period: Period): string[] {
  const dates: string[] = [];
  const date = parseDate(period.from);
  while (formatDate(date) <= period.to) {
    dates.push(formatDate(date));
    date.setUTCDate(date.getUTCDate() + 1);
  }
  return dates;
}

/** 日付に日数を足す。負の日数なら前の日付を返す。 */
export function addDays(date: string, days: number): string {
  const result = parseDate(date);
  result.setUTCDate(result.getUTCDate() + days);
  return formatDate(result);
}

/** 日曜始まりの月のカレンダーを返す。前後の月にあたるマスは null。 */
export function monthGrid(
  period: Period,
  month: string,
): Array<CalendarDay | null> {
  const first = `${month}-01`;
  const cells: Array<CalendarDay | null> = Array.from(
    { length: parseDate(first).getUTCDay() },
    () => null,
  );
  for (const date of datesInPeriod(monthPeriod(month))) {
    cells.push({
      date,
      day: Number(date.slice(8)),
      inPeriod: date >= period.from && date <= period.to,
    });
  }
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
}

/** 最初に選ぶ日を返す。今日が範囲内なら今日、範囲外なら範囲の最初の日。 */
export function initialDay(
  period: Period,
  today: string,
  month?: string,
): string {
  let { from, to } = period;
  if (month) {
    const first = `${month}-01`;
    const last = lastDateOfMonth(month);
    if (first > from) from = first;
    if (last < to) to = last;
  }
  return today >= from && today <= to ? today : from;
}

const JAPAN_DATE_TIME = new Intl.DateTimeFormat('ja-JP', {
  timeZone: 'Asia/Tokyo',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

/** 日時を、日本時間の `YYYY/MM/DD HH:MM:SS` にする。 */
export function formatDateTime(date: Date): string {
  return JAPAN_DATE_TIME.format(date);
}

/** 日時にあたる日本時間の日付を `YYYY-MM-DD` で返す。 */
export function dateInJapan(date: Date): string {
  return formatDateTime(date).slice(0, 10).replaceAll('/', '-');
}
