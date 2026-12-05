export type TransactionType = 'expense' | 'income';

export type LimitScope = 'overall' | 'category';
export type LimitPeriod = 'daily' | 'weekly' | 'monthly';

export type RecurringFrequency = 'monthly' | 'weekly' | 'biweekly' | 'yearly';

export type ThemeMode = 'dark' | 'light' | 'system';

export type ChartRangeMode = 'current_year' | 'all_time' | 'custom';

export interface ChartRangeSetting {
  mode: ChartRangeMode;
  startMonth?: string; // YYYY-MM
  endMonth?: string; // YYYY-MM
}

export interface TransactionRecord {
  id: string;
  type: TransactionType;
  amount: number;
  currency: string;
  categoryId: string;
  note: string;
  date: string; // YYYY-MM-DD
  recurringRuleId?: string;
  notionPageId?: string;
  createdAt: string; // ISO
  updatedAt: string; // ISO
}

export interface CategoryRecord {
  id: string;
  type: TransactionType;
  name: string;
  icon: string;
  color: string;
  sortOrder: number;
}

export interface RecurringRuleRecord {
  id: string;
  name: string;
  type: TransactionType;
  amount: number;
  currency: string;
  categoryId: string;
  note: string;
  frequency: RecurringFrequency;
  dayOfMonth?: number; // 1-31 for monthly
  dayOfWeek?: number; // 0-6 (Sun-Sat) for weekly/biweekly
  startDate: string; // YYYY-MM-DD
  lastAppliedDate?: string; // YYYY-MM-DD
  enabled: boolean;
}

export interface LimitRecord {
  id: string;
  name: string;
  scope: LimitScope;
  categoryId?: string;
  period: LimitPeriod;
  amount: number;
  currency: string;
  warnPercent: number;
  enabled: boolean;
  lastWarnPeriod?: string;
  lastReachedPeriod?: string;
}

export type AnalysisTone = 'on_track' | 'caution' | 'over_budget';

export interface DailyAnalysisRecord {
  id: 'current';
  date: string; // YYYY-MM-DD
  baseCurrency: string;
  headline: string;
  shortNotification: string;
  summary: string;
  highlights: string[];
  actionableTips: string[];
  tone: AnalysisTone;
  generatedAt: string; // ISO
}

export interface SettingRecord {
  key: string;
  value: unknown;
}

export interface NotificationOptions {
  osEnabled: boolean;
  limitWarning: boolean;
  limitReached: boolean;
  recurringAutoLog: boolean;
}

export interface AppSettings {
  currency: string;
  notifications: NotificationOptions;
  theme: ThemeMode;
  chartRange: ChartRangeSetting;
}
