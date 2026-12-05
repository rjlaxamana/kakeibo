import { db, getAllSettings } from '@/db/database';
import type {
  AnalysisTone,
  CategoryRecord,
  DailyAnalysisRecord,
  LimitRecord,
  RecurringRuleRecord,
  TransactionRecord,
} from '@/db/types';
import { DEFAULT_CURRENCY, formatMoney, getTodayLocalDateStr } from './currencies';
import { evaluateAllLimits } from './limits';

export const DEFAULT_AI_PROXY_URL = 'https://kakeibo-ai.reiviennelaxamana.workers.dev';

const PENDING_TTL_MS = 24 * 60 * 60 * 1000;

function getPendingRefreshKey(): string {
  return `${db.name}_ai_pending_refresh`;
}

let inFlightAnalysis: Promise<DailyAnalysisRecord | null> | null = null;
let inFlightForced = false;
let analysisEpoch = 0;
let generating = false;
const loadingListeners = new Set<() => void>();

function notifyLoadingListeners(): void {
  for (const listener of loadingListeners) {
    listener();
  }
}

export function subscribeAiAnalysisLoading(listener: () => void): () => void {
  loadingListeners.add(listener);
  return () => {
    loadingListeners.delete(listener);
  };
}

export function getAiAnalysisLoading(): boolean {
  return generating;
}

function markPendingRefresh(): void {
  try {
    localStorage.setItem(getPendingRefreshKey(), String(Date.now()));
  } catch {
    // Ignore storage errors in restricted environments
  }
}

function clearPendingRefresh(): void {
  try {
    localStorage.removeItem(getPendingRefreshKey());
  } catch {
    // Ignore storage errors
  }
}

export function cancelPendingAiRefresh(): void {
  analysisEpoch++;
  clearPendingRefresh();
}

export function hasPendingAiRefresh(): boolean {
  try {
    const raw = localStorage.getItem(getPendingRefreshKey());
    if (!raw) return false;
    const ts = Number(raw);
    if (!Number.isFinite(ts) || Date.now() - ts > PENDING_TTL_MS) {
      localStorage.removeItem(getPendingRefreshKey());
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

class AiHttpError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AiHttpError';
  }
}

export function getConfiguredAiProxyUrl(): string {
  const configured = (import.meta.env.VITE_AI_PROXY_URL as string | undefined)?.trim();
  return configured || DEFAULT_AI_PROXY_URL;
}

export interface SpendingSnapshot {
  today: string;
  baseCurrency: string;
  monthToDate: {
    expense: number;
    income: number;
    net: number;
    transactionCount: number;
  };
  last30DaysByCategory: Array<{ category: string; amount: number; count: number }>;
  recentTransactions: Array<{
    date: string;
    type: string;
    category: string;
    amountFormatted: string;
    note: string;
  }>;
  activeLimits: Array<{
    name: string;
    period: string;
    percentUsed: number;
    status: string;
    spentFormatted: string;
    limitFormatted: string;
  }>;
  monthlyRecurringBaseline: {
    fixedExpenses: number;
    fixedIncome: number;
  };
}

export function buildSpendingSnapshot(params: {
  transactions: TransactionRecord[];
  categories: CategoryRecord[];
  limits: LimitRecord[];
  recurringRules: RecurringRuleRecord[];
  currency?: string;
  todayStr?: string;
}): SpendingSnapshot {
  const {
    transactions,
    categories,
    limits,
    recurringRules,
    currency = DEFAULT_CURRENCY,
    todayStr = getTodayLocalDateStr(),
  } = params;

  const catMap = new Map(categories.map((c) => [c.id, c]));
  const currentMonth = todayStr.slice(0, 7);

  const thirtyDaysAgoDt = new Date(`${todayStr}T00:00:00`);
  thirtyDaysAgoDt.setDate(thirtyDaysAgoDt.getDate() - 30);
  const thirtyDaysAgo = getTodayLocalDateStr(thirtyDaysAgoDt);

  let mtdExpense = 0;
  let mtdIncome = 0;
  let mtdCount = 0;
  const catBuckets = new Map<string, { amount: number; count: number }>();

  for (const tx of transactions) {
    if (tx.date.startsWith(currentMonth)) {
      mtdCount++;
      if (tx.type === 'expense') mtdExpense += tx.amount;
      else mtdIncome += tx.amount;
    }
    if (tx.type === 'expense' && tx.date >= thirtyDaysAgo && tx.date <= todayStr) {
      const catName = catMap.get(tx.categoryId)?.name ?? 'Others';
      const prev = catBuckets.get(catName) ?? { amount: 0, count: 0 };
      catBuckets.set(catName, { amount: prev.amount + tx.amount, count: prev.count + 1 });
    }
  }

  const last30DaysByCategory = Array.from(catBuckets.entries())
    .map(([category, v]) => ({
      category,
      amount: Math.round(v.amount),
      count: v.count,
    }))
    .sort((a, b) => b.amount - a.amount);

  const recentTransactions = [...transactions]
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))
    .slice(0, 15)
    .map((tx) => ({
      date: tx.date,
      type: tx.type,
      category: catMap.get(tx.categoryId)?.name ?? 'Others',
      amountFormatted: formatMoney(tx.amount, currency),
      note: tx.note,
    }));

  const evaluatedLimits = evaluateAllLimits(
    limits.filter((l) => l.enabled),
    transactions,
    todayStr,
  ).map((ev) => ({
    name: ev.limit.name,
    period: ev.limit.period,
    percentUsed: Math.round(ev.percent),
    status: ev.status,
    spentFormatted: formatMoney(ev.spent, currency),
    limitFormatted: formatMoney(ev.limit.amount, currency),
  }));

  let fixedExpenses = 0;
  let fixedIncome = 0;
  for (const r of recurringRules) {
    if (!r.enabled || r.frequency !== 'monthly') continue;
    if (r.type === 'expense') fixedExpenses += r.amount;
    else fixedIncome += r.amount;
  }

  return {
    today: todayStr,
    baseCurrency: currency,
    monthToDate: {
      expense: Math.round(mtdExpense),
      income: Math.round(mtdIncome),
      net: Math.round(mtdIncome - mtdExpense),
      transactionCount: mtdCount,
    },
    last30DaysByCategory,
    recentTransactions,
    activeLimits: evaluatedLimits,
    monthlyRecurringBaseline: {
      fixedExpenses: Math.round(fixedExpenses),
      fixedIncome: Math.round(fixedIncome),
    },
  };
}

interface WorkerAnalysisResponse {
  headline?: unknown;
  shortNotification?: unknown;
  summary?: unknown;
  highlights?: unknown;
  actionableTips?: unknown;
  tone?: unknown;
  error?: unknown;
}

export async function generateDailyAnalysis(params: {
  proxyUrl: string;
  snapshot: SpendingSnapshot;
  fetchImpl?: typeof fetch;
}): Promise<DailyAnalysisRecord> {
  const { proxyUrl, snapshot, fetchImpl = fetch } = params;
  const trimmedUrl = proxyUrl.trim();
  if (!trimmedUrl) {
    throw new Error('AI proxy URL is required.');
  }

  const res = await fetchImpl(trimmedUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ snapshot }),
    keepalive: true,
  });

  const rawBody: unknown = await res.json().catch(() => ({}));
  const parsed = (rawBody && typeof rawBody === 'object' ? rawBody : {}) as WorkerAnalysisResponse;

  if (!res.ok) {
    const errMsg =
      typeof parsed.error === 'string' && parsed.error.trim()
        ? parsed.error.trim()
        : `AI service error (${res.status})`;
    throw new AiHttpError(errMsg);
  }

  const tone: AnalysisTone =
    parsed.tone === 'caution' || parsed.tone === 'over_budget' ? parsed.tone : 'on_track';

  const toStringList = (val: unknown, max: number): string[] =>
    Array.isArray(val)
      ? val
          .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
          .slice(0, max)
      : [];

  return {
    id: 'current',
    date: snapshot.today,
    baseCurrency: snapshot.baseCurrency,
    headline:
      typeof parsed.headline === 'string' && parsed.headline.trim()
        ? parsed.headline.trim()
        : 'Daily Spending Check-In',
    shortNotification:
      typeof parsed.shortNotification === 'string' && parsed.shortNotification.trim()
        ? parsed.shortNotification.trim().slice(0, 140)
        : 'Your daily 家計簿 spending check-in is ready.',
    summary:
      typeof parsed.summary === 'string' && parsed.summary.trim()
        ? parsed.summary.trim()
        : 'No summary returned.',
    highlights: toStringList(parsed.highlights, 5),
    actionableTips: toStringList(parsed.actionableTips, 4),
    tone,
    generatedAt: new Date().toISOString(),
  };
}

export function ensureTodaysAnalysis(params?: {
  force?: boolean;
  todayStr?: string;
  proxyUrl?: string;
  fetchImpl?: typeof fetch;
}): Promise<DailyAnalysisRecord | null> {
  const {
    force = false,
    todayStr = getTodayLocalDateStr(),
    proxyUrl = getConfiguredAiProxyUrl(),
    fetchImpl,
  } = params ?? {};

  if (inFlightAnalysis && (inFlightForced || !force)) {
    return inFlightAnalysis;
  }

  if (!proxyUrl.trim()) {
    return Promise.resolve(null);
  }

  const effectiveForce = force || hasPendingAiRefresh();
  const runEpoch = analysisEpoch;
  if (effectiveForce) {
    generating = true;
    markPendingRefresh();
    notifyLoadingListeners();
  }

  let run: Promise<DailyAnalysisRecord | null> | null = null;
  run = (async () => {
    try {
      if (!effectiveForce) {
        const existing = await db.dailyAnalysis.get('current');
        if (existing && existing.date === todayStr) {
          return existing;
        }
        generating = true;
        markPendingRefresh();
        notifyLoadingListeners();
      }

      const [settings, transactions, categories, limits, recurringRules] = await Promise.all([
        getAllSettings(),
        db.transactions.toArray(),
        db.categories.toArray(),
        db.limits.toArray(),
        db.recurringRules.toArray(),
      ]);

      const snapshot = buildSpendingSnapshot({
        transactions,
        categories,
        limits,
        recurringRules,
        currency: settings.currency,
        todayStr,
      });

      const record = await generateDailyAnalysis({
        proxyUrl,
        snapshot,
        fetchImpl,
      });

      if (runEpoch !== analysisEpoch) {
        return null;
      }

      // Always overwrite single row id='current' — zero historical logs retained
      await db.dailyAnalysis.put(record);
      clearPendingRefresh();
      return record;
    } catch (err) {
      if (err instanceof AiHttpError) {
        clearPendingRefresh();
      }
      throw err;
    } finally {
      if (inFlightAnalysis === run) {
        inFlightAnalysis = null;
        inFlightForced = false;
      }
      if (generating && !inFlightAnalysis) {
        generating = false;
        notifyLoadingListeners();
      }
    }
  })();

  inFlightAnalysis = run;
  inFlightForced = effectiveForce;
  return run;
}
