import { db } from '@/db/database';
import type { RecurringRuleRecord, TransactionRecord } from '@/db/types';
import { getTodayLocalDateStr } from './currencies';
import { checkAndNotifyLimits } from './limits';

function parseDateParts(dateStr: string): { y: number; m: number; d: number } {
  const [y, m, d] = dateStr.split('-').map(Number);
  return { y: y ?? 2026, m: m ?? 1, d: d ?? 1 };
}

function formatDateParts(y: number, m: number, d: number): string {
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function addDays(dateStr: string, days: number): string {
  const { y, m, d } = parseDateParts(dateStr);
  const dt = new Date(y, m - 1, d + days);
  return getTodayLocalDateStr(dt);
}

export function getDueDatesForRule(
  rule: RecurringRuleRecord,
  todayStr = getTodayLocalDateStr(),
): string[] {
  if (!rule.enabled) return [];
  if (!/^\d{4}-\d{2}-\d{2}$/.test(rule.startDate)) return [];
  if (rule.startDate > todayStr) return [];

  const afterDate = rule.lastAppliedDate ?? null;
  const dueDates: string[] = [];

  if (rule.frequency === 'monthly') {
    const start = parseDateParts(rule.startDate);
    const end = parseDateParts(todayStr);
    const targetDom = rule.dayOfMonth ?? start.d;

    let y = start.y;
    let m = start.m;

    while (y < end.y || (y === end.y && m <= end.m)) {
      const daysInMonth = new Date(y, m, 0).getDate();
      const clampedDay = Math.min(Math.max(1, targetDom), daysInMonth);
      const candidate = formatDateParts(y, m, clampedDay);

      if (
        candidate >= rule.startDate &&
        candidate <= todayStr &&
        (!afterDate || candidate > afterDate)
      ) {
        dueDates.push(candidate);
      }

      m++;
      if (m > 12) {
        m = 1;
        y++;
      }
    }
    return dueDates;
  }

  if (rule.frequency === 'yearly') {
    const start = parseDateParts(rule.startDate);
    const end = parseDateParts(todayStr);
    for (let y = start.y; y <= end.y; y++) {
      const daysInMonth = new Date(y, start.m, 0).getDate();
      const clampedDay = Math.min(start.d, daysInMonth);
      const candidate = formatDateParts(y, start.m, clampedDay);
      if (
        candidate >= rule.startDate &&
        candidate <= todayStr &&
        (!afterDate || candidate > afterDate)
      ) {
        dueDates.push(candidate);
      }
    }
    return dueDates;
  }

  // weekly or biweekly
  const stepDays = rule.frequency === 'biweekly' ? 14 : 7;
  const startParts = parseDateParts(rule.startDate);
  const startDt = new Date(startParts.y, startParts.m - 1, startParts.d);
  let cursor = rule.startDate;

  if (rule.dayOfWeek !== undefined && rule.dayOfWeek >= 0 && rule.dayOfWeek <= 6) {
    const diff = (rule.dayOfWeek - startDt.getDay() + 7) % 7;
    cursor = addDays(rule.startDate, diff);
  }

  while (cursor <= todayStr) {
    if (!afterDate || cursor > afterDate) {
      dueDates.push(cursor);
    }
    cursor = addDays(cursor, stepDays);
  }

  return dueDates;
}

let inFlightRecurring: Promise<{ appliedCount: number; ruleNames: string[] }> | null = null;

export function processRecurringRules(
  todayStr = getTodayLocalDateStr(),
): Promise<{ appliedCount: number; ruleNames: string[] }> {
  if (inFlightRecurring) return inFlightRecurring;
  inFlightRecurring = runProcessRecurringRules(todayStr).finally(() => {
    inFlightRecurring = null;
  });
  return inFlightRecurring;
}

async function runProcessRecurringRules(
  todayStr: string,
): Promise<{ appliedCount: number; ruleNames: string[] }> {
  const rules = await db.recurringRules.toArray();
  const enabledRules = rules.filter((r) => r.enabled);
  if (enabledRules.length === 0) return { appliedCount: 0, ruleNames: [] };

  const existingRecurringTxs = await db.transactions
    .filter((t) => Boolean(t.recurringRuleId))
    .toArray();
  const existingKeys = new Set(existingRecurringTxs.map((t) => `${t.recurringRuleId}:${t.date}`));

  const toInsert: TransactionRecord[] = [];
  const ruleUpdates: Array<{ id: string; lastAppliedDate: string }> = [];
  const appliedRuleNames = new Set<string>();
  let hasNewExpense = false;

  for (const rule of enabledRules) {
    const dueDates = getDueDatesForRule(rule, todayStr);
    if (dueDates.length === 0) continue;

    let latestApplied = rule.lastAppliedDate ?? '';
    for (const date of dueDates) {
      const dedupeKey = `${rule.id}:${date}`;
      if (!existingKeys.has(dedupeKey)) {
        const nowIso = new Date().toISOString();
        toInsert.push({
          id: crypto.randomUUID(),
          type: rule.type,
          amount: rule.amount,
          currency: rule.currency,
          categoryId: rule.categoryId,
          note: rule.note ? `${rule.name} — ${rule.note}` : rule.name,
          date,
          recurringRuleId: rule.id,
          createdAt: nowIso,
          updatedAt: nowIso,
        });
        existingKeys.add(dedupeKey);
        appliedRuleNames.add(rule.name);
        if (rule.type === 'expense') hasNewExpense = true;
      }
      if (date > latestApplied) latestApplied = date;
    }

    if (latestApplied && latestApplied !== rule.lastAppliedDate) {
      ruleUpdates.push({ id: rule.id, lastAppliedDate: latestApplied });
    }
  }

  if (toInsert.length > 0 || ruleUpdates.length > 0) {
    await db.transaction('rw', [db.transactions, db.recurringRules], async () => {
      if (toInsert.length > 0) {
        await db.transactions.bulkPut(toInsert);
      }
      for (const u of ruleUpdates) {
        await db.recurringRules.update(u.id, { lastAppliedDate: u.lastAppliedDate });
      }
    });
  }

  if (hasNewExpense) {
    await checkAndNotifyLimits(todayStr);
  }

  return {
    appliedCount: toInsert.length,
    ruleNames: Array.from(appliedRuleNames),
  };
}
