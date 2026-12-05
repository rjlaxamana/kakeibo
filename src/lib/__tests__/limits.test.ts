import { beforeEach, describe, expect, it, vi } from 'vitest';
import { db, setSetting } from '@/db/database';
import { checkAndNotifyLimits, evaluateLimit, getPeriodRange } from '@/lib/limits';
import * as notif from '@/lib/notifications';
import { resetTestDatabase } from '@/test/db-helper';

describe('usage limits & notification options', () => {
  beforeEach(async () => {
    await resetTestDatabase();
  });

  it('computes Monday-Sunday weekly range and monthly range accurately', () => {
    const week = getPeriodRange('weekly', '2026-12-05');
    expect(week.start).toBe('2026-11-30');
    expect(week.end).toBe('2026-12-06');

    const month = getPeriodRange('monthly', '2026-02-15');
    expect(month.start).toBe('2026-02-01');
    expect(month.end).toBe('2026-02-28');
  });

  it('tracks JPY limits, deduplicates alerts per period, and respects notification toggles', async () => {
    const spy = vi.spyOn(notif, 'sendLocalNotification').mockResolvedValue(false);

    await db.limits.add({
      id: 'lim-1',
      name: 'Monthly Overall',
      scope: 'overall',
      period: 'monthly',
      amount: 10000,
      currency: 'JPY',
      warnPercent: 80,
      enabled: true,
    });

    const now = new Date().toISOString();
    await db.transactions.add({
      id: 'tx-1',
      type: 'expense',
      amount: 8500,
      currency: 'JPY',
      categoryId: 'necessities',
      note: 'Groceries',
      date: '2026-12-05',
      createdAt: now,
      updatedAt: now,
    });

    await checkAndNotifyLimits('2026-12-05');
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0]?.[0]).toBe('Approaching spending limit');

    // Second check in same period does not re-notify
    await checkAndNotifyLimits('2026-12-05');
    expect(spy).toHaveBeenCalledTimes(1);

    // Disable limitReached notification and cross 100%
    await setSetting('notifications', {
      osEnabled: false,
      limitWarning: true,
      limitReached: false,
      recurringAutoLog: true,
    });

    await db.transactions.add({
      id: 'tx-2',
      type: 'expense',
      amount: 2000,
      currency: 'JPY',
      categoryId: 'eating-out',
      note: 'Dinner',
      date: '2026-12-05',
      createdAt: now,
      updatedAt: now,
    });

    await checkAndNotifyLimits('2026-12-05');
    expect(spy).toHaveBeenCalledTimes(1);

    const lim = (await db.limits.get('lim-1'))!;
    const txs = await db.transactions.toArray();
    const ev = evaluateLimit(lim, txs, '2026-12-05');
    expect(ev.status).toBe('reached');
    expect(ev.spent).toBe(10500);

    spy.mockRestore();
  });
});
