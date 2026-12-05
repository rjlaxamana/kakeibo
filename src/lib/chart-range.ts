import type { ChartRangeSetting } from '@/db/types';
import { getTodayLocalDateStr } from './currencies';

const YM_RE = /^\d{4}-\d{2}$/;

export function filterMonthsByChartRange(
  sortedMonths: string[],
  range: ChartRangeSetting,
  todayStr = getTodayLocalDateStr(),
): string[] {
  if (range.mode === 'all_time') {
    return sortedMonths;
  }

  if (range.mode === 'custom') {
    const rawStart = range.startMonth && YM_RE.test(range.startMonth) ? range.startMonth : '';
    const rawEnd = range.endMonth && YM_RE.test(range.endMonth) ? range.endMonth : '';
    let start = rawStart;
    let end = rawEnd;
    if (start && end && start > end) {
      [start, end] = [end, start];
    }
    return sortedMonths.filter((ym) => {
      if (start && ym < start) return false;
      if (end && ym > end) return false;
      return true;
    });
  }

  const currentYear = todayStr.slice(0, 4);
  return sortedMonths.filter((ym) => ym.startsWith(`${currentYear}-`));
}
