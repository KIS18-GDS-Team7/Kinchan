import { describe, expect, it } from 'vitest';
import {
  addDays,
  dateInJapan,
  datesInPeriod,
  formatDateTime,
  formatDateWithWeekday,
  initialDay,
  isValidDate,
  monthGrid,
  monthPeriod,
  monthsInPeriod,
} from '../src/calendar';

describe('monthGrid', () => {
  it('曜日の列をそろえ、期間内の日だけを選択できるようにする', () => {
    const grid = monthGrid({ from: '2026-10-14', to: '2026-10-20' }, '2026-10');
    const indexOf = (date: string) =>
      grid.findIndex((cell) => cell?.date === date);
    expect(grid.length % 7).toBe(0);
    expect(indexOf('2026-10-01') % 7).toBe(4);
    expect(indexOf('2026-10-14') % 7).toBe(3);
    expect(grid.filter((cell) => cell?.inPeriod)).toHaveLength(7);
    expect(grid[indexOf('2026-10-13')]?.inPeriod).toBe(false);
    expect(grid[indexOf('2026-10-21')]?.inPeriod).toBe(false);
  });

  it('うるう年の 2 月を 29 日までにする', () => {
    const period = { from: '2028-02-01', to: '2028-02-29' };
    const days = monthGrid(period, '2028-02').filter((cell) => cell !== null);
    expect(days).toHaveLength(29);
    expect(days.at(-1)?.date).toBe('2028-02-29');
  });
});

describe('monthsInPeriod', () => {
  it('年をまたぐ期間の月を順に返す', () => {
    expect(monthsInPeriod({ from: '2027-12-20', to: '2028-03-02' })).toEqual([
      '2027-12',
      '2028-01',
      '2028-02',
      '2028-03',
    ]);
  });
});

describe('datesInPeriod', () => {
  it('開始日と終了日を含める', () => {
    expect(datesInPeriod({ from: '2026-12-31', to: '2027-01-02' })).toEqual([
      '2026-12-31',
      '2027-01-01',
      '2027-01-02',
    ]);
  });
});

describe('initialDay', () => {
  const period = { from: '2026-10-14', to: '2026-12-04' };

  it.each([
    ['期間内の今日', '2026-10-15', undefined, '2026-10-15'],
    ['期間の最終日', '2026-12-04', undefined, '2026-12-04'],
    ['期間より前', '2026-09-01', undefined, '2026-10-14'],
    ['期間より後', '2027-01-01', undefined, '2026-10-14'],
    ['今日と違う月', '2026-10-15', '2026-11', '2026-11-01'],
    ['表示中の月にある期間外の今日', '2026-12-05', '2026-12', '2026-12-01'],
  ])('%s', (_name, today, month, expected) => {
    expect(initialDay(period, today, month)).toBe(expected);
  });
});

describe('日本時間', () => {
  it('日付が日本時間の 0 時で変わる', () => {
    expect(dateInJapan(new Date('2026-12-30T14:59:59Z'))).toBe('2026-12-30');
    expect(dateInJapan(new Date('2026-12-30T15:00:00Z'))).toBe('2026-12-31');
  });

  it('日時を秒まで、0 時を 00 時として表示する', () => {
    expect(formatDateTime(new Date('2026-12-31T00:00:05+09:00'))).toBe(
      '2026/12/31 00:00:05',
    );
  });
});

describe('monthPeriod', () => {
  it.each([
    ['2026-12', '2026-12-31'],
    ['2027-02', '2027-02-28'],
    ['2028-02', '2028-02-29'],
  ])('%s の末日を %s にする', (month, to) => {
    expect(monthPeriod(month)).toEqual({ from: `${month}-01`, to });
  });
});

describe('formatDateWithWeekday', () => {
  it('曜日を付ける', () => {
    expect(formatDateWithWeekday('2026-12-30')).toBe('2026/12/30（水）');
  });
});

describe('isValidDate', () => {
  it.each([
    ['2028-02-29', true],
    ['2026-02-29', false],
    ['2026-13-01', false],
    ['2026-1-1', false],
    ['', false],
  ])('「%s」は %s', (value, expected) => {
    expect(isValidDate(value)).toBe(expected);
  });
});

describe('addDays', () => {
  it('月や年をまたいで日数を足す', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2028-03-01', -1)).toBe('2028-02-29');
  });
});
