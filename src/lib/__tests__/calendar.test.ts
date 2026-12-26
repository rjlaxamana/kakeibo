import { describe, expect, it } from 'vitest';
import type { TransactionRecord } from '@/db/types';
import {
  buildMonthGrid,
  formatCalendarDayHeading,
  getMonthTotals,
  groupTransactionsByDate,
  parseDateKey,
} from '@/lib/calendar';

function makeTx(overrides: Partial<TransactionRecord> & { id: string }): TransactionRecord {
  return {
    type: 'expense',
    amount: 1000,
    currency: 'JPY',
    categoryId: 'necessities',
    note: '',
    date: '2026-12-24',
    createdAt: '2026-12-24T10:00:00.000Z',
    updatedAt: '2026-12-24T10:00:00.000Z',
    ...overrides,
  };
}

describe('calendar helpers', () => {
  it('builds a full 7-column month grid including leading and trailing days', () => {
    const cells = buildMonthGrid(2026, 11); // December 2026
    expect(cells.length % 7).toBe(0);
    const inMonth = cells.filter((c) => !c.other);
    expect(inMonth).toHaveLength(31);
    expect(inMonth[0]?.key).toBe('2026-12-01');
    expect(inMonth[30]?.key).toBe('2026-12-31');
  });

  it('groups transactions by date and computes day totals sorted newest first', () => {
    const txs = [
      makeTx({
        id: 'a',
        type: 'expense',
        amount: 600,
        date: '2026-12-24',
        createdAt: '2026-12-24T08:00:00.000Z',
      }),
      makeTx({
        id: 'b',
        type: 'income',
        amount: 5000,
        date: '2026-12-24',
        createdAt: '2026-12-24T12:00:00.000Z',
      }),
      makeTx({
        id: 'c',
        type: 'expense',
        amount: 1200,
        date: '2026-12-10',
        createdAt: '2026-12-10T09:00:00.000Z',
      }),
    ];

    const grouped = groupTransactionsByDate(txs);
    const dec24 = grouped.get('2026-12-24');
    expect(dec24).toBeDefined();
    expect(dec24?.transactions.map((t) => t.id)).toEqual(['b', 'a']);
    expect(dec24?.expenseTotal).toBe(600);
    expect(dec24?.incomeTotal).toBe(5000);
    expect(dec24?.hasExpense).toBe(true);
    expect(dec24?.hasIncome).toBe(true);
  });

  it('computes totals for a single month only', () => {
    const txs = [
      makeTx({ id: '1', type: 'expense', amount: 1500, date: '2026-12-02' }),
      makeTx({ id: '2', type: 'income', amount: 4000, date: '2026-12-15' }),
      makeTx({ id: '3', type: 'expense', amount: 9999, date: '2026-11-30' }),
    ];

    const totals = getMonthTotals(txs, 2026, 11);
    expect(totals).toEqual({
      expenseTotal: 1500,
      incomeTotal: 4000,
      net: 2500,
      count: 2,
    });
  });

  it('formats calendar day headings and rejects invalid rollover dates', () => {
    expect(formatCalendarDayHeading('2026-12-24')).toBe('Thu, Dec 24, 2026');
    expect(parseDateKey('2024-02-29')).toEqual({ year: 2024, monthIndex: 1, day: 29 });
    expect(parseDateKey('2026-02-29')).toBeNull();
    expect(parseDateKey('2026-02-31')).toBeNull();
    expect(formatCalendarDayHeading('2026-02-31')).toBe('2026-02-31');
  });

  it('handles leap-year February and year-boundary grids accurately', () => {
    const leapFeb = buildMonthGrid(2024, 1).filter((c) => !c.other);
    const nonLeapFeb = buildMonthGrid(2026, 1).filter((c) => !c.other);
    expect(leapFeb).toHaveLength(29);
    expect(nonLeapFeb).toHaveLength(28);

    const jan2026 = buildMonthGrid(2026, 0);
    expect(jan2026[0]?.key).toBe('2025-12-28');
    expect(jan2026[0]?.other).toBe(true);
  });
});
