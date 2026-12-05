import { db, getAllSettings } from '@/db/database';
import type { LimitPeriod, LimitRecord, TransactionRecord } from '@/db/types';
import { formatMoney, getTodayLocalDateStr } from './currencies';
import { sendLocalNotification } from './notifications';

export type LimitStatus = 'ok' | 'warning' | 'reached';

export interface EvaluatedLimit {
  limit: LimitRecord;
  periodKey: string;
  spent: number;
  remaining: number;
  percent: number;
  status: LimitStatus;
}

export function getPeriodRange(
  period: LimitPeriod,
  referenceDateStr: string,
): { start: string; end: string; key: string } {
  const [yStr, mStr, dStr] = referenceDateStr.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  const d = Number(dStr);

  if (period === 'daily') {
    return { start: referenceDateStr, end: referenceDateStr, key: referenceDateStr };
  }

  if (period === 'weekly') {
    const dt = new Date(y, m - 1, d);
    const dayOfWeek = dt.getDay();
    const diffToMon = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
    const mon = new Date(dt);
    mon.setDate(dt.getDate() + diffToMon);
    const sun = new Date(mon);
    sun.setDate(mon.getDate() + 6);
    const start = getTodayLocalDateStr(mon);
    const end = getTodayLocalDateStr(sun);
    return { start, end, key: `W:${start}` };
  }

  const lastDay = new Date(y, m, 0).getDate();
  const monthPrefix = `${yStr}-${mStr}`;
  return {
    start: `${monthPrefix}-01`,
    end: `${monthPrefix}-${String(lastDay).padStart(2, '0')}`,
    key: monthPrefix,
  };
}

export function evaluateLimit(
  limit: LimitRecord,
  transactions: TransactionRecord[],
  referenceDateStr = getTodayLocalDateStr(),
): EvaluatedLimit {
  const range = getPeriodRange(limit.period, referenceDateStr);
  let spent = 0;

  for (const tx of transactions) {
    if (tx.type !== 'expense') continue;
    if (tx.date < range.start || tx.date > range.end) continue;
    if (limit.scope === 'category' && tx.categoryId !== limit.categoryId) continue;
    spent += tx.amount;
  }

  const percent = limit.amount > 0 ? (spent / limit.amount) * 100 : 0;
  const remaining = Math.max(0, limit.amount - spent);
  let status: LimitStatus = 'ok';
  if (percent >= 100) {
    status = 'reached';
  } else if (percent >= limit.warnPercent) {
    status = 'warning';
  }

  return {
    limit,
    periodKey: range.key,
    spent,
    remaining,
    percent,
    status,
  };
}

export function evaluateAllLimits(
  limits: LimitRecord[],
  transactions: TransactionRecord[],
  referenceDateStr = getTodayLocalDateStr(),
): EvaluatedLimit[] {
  return limits.map((l) => evaluateLimit(l, transactions, referenceDateStr));
}

export async function checkAndNotifyLimits(
  referenceDateStr = getTodayLocalDateStr(),
): Promise<void> {
  const [limits, transactions, settings] = await Promise.all([
    db.limits.toArray(),
    db.transactions.toArray(),
    getAllSettings(),
  ]);

  const activeLimits = limits.filter((l) => l.enabled);
  if (activeLimits.length === 0) return;

  const { osEnabled, limitWarning, limitReached } = settings.notifications;

  for (const limit of activeLimits) {
    const ev = evaluateLimit(limit, transactions, referenceDateStr);
    if (ev.status === 'reached' && limit.lastReachedPeriod !== ev.periodKey) {
      await db.limits.update(limit.id, {
        lastReachedPeriod: ev.periodKey,
        lastWarnPeriod: ev.periodKey,
      });
      if (limitReached) {
        const msg = `${limit.name}: spent ${formatMoney(ev.spent, limit.currency)} of ${formatMoney(limit.amount, limit.currency)} (${Math.round(ev.percent)}%)`;
        await sendLocalNotification(
          'Spending limit reached',
          msg,
          `limit-${limit.id}`,
          'error',
          osEnabled,
        );
      }
    } else if (ev.status === 'warning' && limit.lastWarnPeriod !== ev.periodKey) {
      await db.limits.update(limit.id, { lastWarnPeriod: ev.periodKey });
      if (limitWarning) {
        const msg = `${limit.name}: ${Math.round(ev.percent)}% used (${formatMoney(ev.spent, limit.currency)} / ${formatMoney(limit.amount, limit.currency)})`;
        await sendLocalNotification(
          'Approaching spending limit',
          msg,
          `limit-${limit.id}`,
          'warning',
          osEnabled,
        );
      }
    }
  }
}
