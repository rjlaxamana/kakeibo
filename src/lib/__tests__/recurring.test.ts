import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/db/database';
import { getDueDatesForRule, processRecurringRules } from '@/lib/recurring';
import { resetTestDatabase } from '@/test/db-helper';

describe('recurring fixed income & expenses', () => {
  beforeEach(async () => {
    await resetTestDatabase();
  });

  it('clamps monthly dayOfMonth=31 cleanly for shorter months like February', () => {
    const due = getDueDatesForRule(
      {
        id: 'r1',
        name: 'End of Month Bill',
        type: 'expense',
        amount: 5000,
        currency: 'JPY',
        categoryId: 'bills',
        note: '',
        frequency: 'monthly',
        dayOfMonth: 31,
        startDate: '2026-01-31',
        enabled: true,
      },
      '2026-03-31',
    );
    expect(due).toEqual(['2026-01-31', '2026-02-28', '2026-03-31']);
  });

  it('processes due rules idempotently without duplicating transactions', async () => {
    await db.recurringRules.add({
      id: 'salary-rule',
      name: 'Monthly Scholarship',
      type: 'income',
      amount: 144000,
      currency: 'JPY',
      categoryId: 'scholarship',
      note: 'MEXT',
      frequency: 'monthly',
      dayOfMonth: 5,
      startDate: '2026-11-05',
      enabled: true,
    });

    const firstRun = await processRecurringRules('2026-12-05');
    expect(firstRun.appliedCount).toBe(2);

    const secondRun = await processRecurringRules('2026-12-05');
    expect(secondRun.appliedCount).toBe(0);

    const allTx = await db.transactions.toArray();
    expect(allTx).toHaveLength(2);
    expect(allTx.map((t) => t.date).sort()).toEqual(['2026-11-05', '2026-12-05']);
  });
});
