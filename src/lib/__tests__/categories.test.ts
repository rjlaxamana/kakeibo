import { beforeEach, describe, expect, it } from 'vitest';
import { db, deleteCategoryWithData, updateCategory } from '@/db/database';
import { resetTestDatabase } from '@/test/db-helper';

describe('categories CRUD & cascade behavior', () => {
  beforeEach(async () => {
    await resetTestDatabase();
  });

  it('retroactively updates category name and icon for existing transactions', async () => {
    const now = new Date().toISOString();
    await db.transactions.add({
      id: 'tx-1',
      type: 'expense',
      amount: 900,
      currency: 'JPY',
      categoryId: 'eating-out',
      note: 'Ramen',
      date: '2026-12-01',
      createdAt: now,
      updatedAt: now,
    });

    await updateCategory('eating-out', { name: 'Dining & Cafes', icon: '🍜', color: '#ff0000' });

    const tx = await db.transactions.get('tx-1');
    const updatedCat = await db.categories.get(tx!.categoryId);
    expect(updatedCat?.name).toBe('Dining & Cafes');
    expect(updatedCat?.icon).toBe('🍜');
  });

  it('atomically deletes category, its transactions, limits, and recurring rules', async () => {
    const now = new Date().toISOString();
    await db.transactions.bulkAdd([
      {
        id: 'tx-del-1',
        type: 'expense',
        amount: 500,
        currency: 'JPY',
        categoryId: 'travel',
        note: 'Shinkansen',
        date: '2026-12-02',
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'tx-keep-1',
        type: 'expense',
        amount: 300,
        currency: 'JPY',
        categoryId: 'bills',
        note: 'Water',
        date: '2026-12-02',
        createdAt: now,
        updatedAt: now,
      },
    ]);

    await db.limits.add({
      id: 'lim-travel',
      name: 'Travel Limit',
      scope: 'category',
      categoryId: 'travel',
      period: 'monthly',
      amount: 10000,
      currency: 'JPY',
      warnPercent: 80,
      enabled: true,
    });

    await db.recurringRules.add({
      id: 'rec-travel',
      name: 'Commuter Pass',
      type: 'expense',
      amount: 5000,
      currency: 'JPY',
      categoryId: 'travel',
      note: '',
      frequency: 'monthly',
      dayOfMonth: 1,
      startDate: '2026-12-01',
      enabled: true,
    });

    const result = await deleteCategoryWithData('travel');
    expect(result.deletedTransactions).toBe(1);
    expect(result.deletedLimits).toBe(1);
    expect(result.deletedRecurring).toBe(1);
    expect(await db.categories.get('travel')).toBeUndefined();
    expect(await db.transactions.get('tx-del-1')).toBeUndefined();
    expect(await db.transactions.get('tx-keep-1')).toBeDefined();
  });
});
