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

export const GEMINI_MODEL = 'gemini-4-hydrogen';

const AI_SYSTEM_INSTRUCTION = [
  'You are a supportive, respectful personal finance coach for 家計簿.',
  'STRICT GUARDRAILS:',
  '- Always use gentle, suggestive language (e.g., "Consider...", "You might try...", "It could help to...").',
  '- Never shame, scold, guilt-trip, insult, or judge the user for their spending.',
  '- Never give harmful, extreme, or unsafe advice (e.g., skipping meals, avoiding medical care, taking high-risk debt, or self-harm).',
  '- Keep suggestions practical, encouraging, and focused strictly on everyday budgeting habits.',
].join('\n');

const GEMINI_SAFETY_SETTINGS = [
  { category: 'HARM_CATEGORY_HARASSMENT', threshold: 'BLOCK_LOW_AND_ABOVE' },
  { category: 'HARM_CATEGORY_HATE_SPEECH', threshold: 'BLOCK_LOW_AND_ABOVE' },
  { category: 'HARM_CATEGORY_SEXUALLY_EXPLICIT', threshold: 'BLOCK_LOW_AND_ABOVE' },
  { category: 'HARM_CATEGORY_DANGEROUS_CONTENT', threshold: 'BLOCK_LOW_AND_ABOVE' },
];

export function getConfiguredGeminiApiKey(): string {
  return (import.meta.env.VITE_GEMINI_API_KEY as string | undefined)?.trim() ?? '';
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

interface GeminiJsonResponse {
  headline?: string;
  shortNotification?: string;
  summary?: string;
  highlights?: string[];
  actionableTips?: string[];
  tone?: AnalysisTone;
}

export async function generateDailyAnalysis(params: {
  apiKey: string;
  model: string;
  snapshot: SpendingSnapshot;
  fetchImpl?: typeof fetch;
}): Promise<DailyAnalysisRecord> {
  const { apiKey, model, snapshot, fetchImpl = fetch } = params;
  const trimmedKey = apiKey.trim();
  if (!trimmedKey) {
    throw new Error('Gemini API key is required.');
  }

  const prompt = [
    `Analyze the user's spending snapshot (amounts are in ${snapshot.baseCurrency}) and offer gentle, supportive habit suggestions.`,
    `Use suggestive, encouraging phrasing only—never harsh commands or judgment.`,
    `Return ONLY valid JSON with these exact keys:`,
    `- "headline": short 4-8 word title for today's check-in`,
    `- "shortNotification": max 110 characters gentle summary`,
    `- "summary": 2-3 supportive sentences explaining their current pace, category mix, and cash flow`,
    `- "highlights": array of 2-4 neutral observations with concrete numbers`,
    `- "actionableTips": array of 2-3 gentle, suggestive next-24-hour ideas`,
    `- "tone": one of "on_track" | "caution" | "over_budget"`,
    ``,
    `Snapshot JSON:`,
    JSON.stringify(snapshot),
  ].join('\n');

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(trimmedKey)}`;

  const res = await fetchImpl(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: AI_SYSTEM_INSTRUCTION }] },
      safetySettings: GEMINI_SAFETY_SETTINGS,
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: {
        responseMimeType: 'application/json',
        temperature: 0.4,
      },
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Gemini API error (${res.status}): ${errText.slice(0, 140) || res.statusText}`);
  }

  const data = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
  if (!rawText) {
    throw new Error('Gemini returned an empty response.');
  }

  const cleaned = rawText
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/, '')
    .trim();

  const rawParsed: unknown = JSON.parse(cleaned);
  const parsed = (
    rawParsed && typeof rawParsed === 'object' ? rawParsed : {}
  ) as GeminiJsonResponse;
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

export async function ensureTodaysAnalysis(params?: {
  force?: boolean;
  todayStr?: string;
  apiKey?: string;
  fetchImpl?: typeof fetch;
}): Promise<DailyAnalysisRecord | null> {
  const {
    force = false,
    todayStr = getTodayLocalDateStr(),
    apiKey = getConfiguredGeminiApiKey(),
    fetchImpl,
  } = params ?? {};

  const settings = await getAllSettings();
  if (!apiKey.trim()) {
    return null;
  }

  const existing = await db.dailyAnalysis.get('current');
  if (!force && existing && existing.date === todayStr) {
    return existing;
  }

  const [transactions, categories, limits, recurringRules] = await Promise.all([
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
    apiKey,
    model: GEMINI_MODEL,
    snapshot,
    fetchImpl,
  });

  // Always overwrite single row id='current' — zero historical logs retained
  await db.dailyAnalysis.put(record);
  return record;
}
