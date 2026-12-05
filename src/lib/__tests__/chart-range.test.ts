import { describe, expect, it } from 'vitest';
import { filterMonthsByChartRange } from '@/lib/chart-range';

describe('filterMonthsByChartRange', () => {
  const months = ['2024-11', '2024-12', '2025-01', '2025-06', '2026-01', '2026-05', '2026-12'];

  it('defaults to current year only', () => {
    expect(filterMonthsByChartRange(months, { mode: 'current_year' }, '2026-12-05')).toEqual([
      '2026-01',
      '2026-05',
      '2026-12',
    ]);
  });

  it('returns all months for all_time', () => {
    expect(filterMonthsByChartRange(months, { mode: 'all_time' }, '2026-12-05')).toEqual(months);
  });

  it('filters by custom start and end months (and handles reversed bounds)', () => {
    expect(
      filterMonthsByChartRange(
        months,
        { mode: 'custom', startMonth: '2025-01', endMonth: '2026-05' },
        '2026-12-05',
      ),
    ).toEqual(['2025-01', '2025-06', '2026-01', '2026-05']);

    expect(
      filterMonthsByChartRange(
        months,
        { mode: 'custom', startMonth: '2026-05', endMonth: '2025-01' },
        '2026-12-05',
      ),
    ).toEqual(['2025-01', '2025-06', '2026-01', '2026-05']);
  });
});
