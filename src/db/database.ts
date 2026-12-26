import Dexie, { type Table } from 'dexie';
import {
  areBackupHooksSuspended,
  scheduleBackupSnapshot,
  tryAutoRecoverFromLocalBackup,
  withBackupHooksSuspended,
} from './persistence';
import { DEFAULT_EXPENSE_CATEGORIES, DEFAULT_INCOME_CATEGORIES, DEFAULT_SETTINGS } from './seed';
import type {
  AppSettings,
  CategoryRecord,
  ChartRangeSetting,
  DailyAnalysisRecord,
  LimitRecord,
  NotificationOptions,
  RecurringRuleRecord,
  SettingRecord,
  TransactionRecord,
} from './types';

export class KakeiboDB extends Dexie {
  transactions!: Table<TransactionRecord, string>;
  categories!: Table<CategoryRecord, string>;
  recurringRules!: Table<RecurringRuleRecord, string>;
  limits!: Table<LimitRecord, string>;
  dailyAnalysis!: Table<DailyAnalysisRecord, string>;
  settings!: Table<SettingRecord, string>;

  constructor(name = 'kakeibo_v2') {
    super(name);
    this.version(1).stores({
      transactions:
        'id, date, type, currency, categoryId, recurringRuleId, notionPageId, [type+date]',
      categories: 'id, type, sortOrder',
      recurringRules: 'id, type, enabled, categoryId',
      limits: 'id, scope, categoryId, period, enabled',
      dailyAnalysis: 'id',
      settings: 'key',
    });

    const scheduleIfActive = () => {
      if (!areBackupHooksSuspended()) {
        scheduleBackupSnapshot(this);
      }
    };

    const persistedTables = [
      this.transactions,
      this.categories,
      this.recurringRules,
      this.limits,
      this.settings,
    ];

    for (const table of persistedTables) {
      table.hook('creating', scheduleIfActive);
      table.hook('updating', scheduleIfActive);
      table.hook('deleting', scheduleIfActive);
    }
  }
}

function resolveDbName(): string {
  if (typeof window !== 'undefined' && /^\/[^/]+\/develop(?:\/|$)/.test(window.location.pathname)) {
    return 'kakeibo_v2_develop';
  }
  return 'kakeibo_v2';
}

export const db = new KakeiboDB(resolveDbName());

let initPromise: Promise<void> | null = null;

export async function ensureDatabaseSeeded(): Promise<void> {
  if (!initPromise) {
    initPromise = (async () => {
      await tryAutoRecoverFromLocalBackup(db);

      await withBackupHooksSuspended(async () => {
        const catCount = await db.categories.count();
        if (catCount === 0) {
          await db.categories.bulkPut([
            ...DEFAULT_EXPENSE_CATEGORIES,
            ...DEFAULT_INCOME_CATEGORIES,
          ]);
        }

        const existingKeys = new Set((await db.settings.toArray()).map((s) => s.key));
        const toInsert: SettingRecord[] = [];
        (Object.keys(DEFAULT_SETTINGS) as (keyof AppSettings)[]).forEach((key) => {
          if (!existingKeys.has(key)) {
            toInsert.push({ key, value: DEFAULT_SETTINGS[key] });
          }
        });
        if (toInsert.length > 0) {
          await db.settings.bulkPut(toInsert);
        }
      });

      if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
        try {
          await navigator.storage.persist();
        } catch {
          // Ignore storage persist rejections in restricted environments
        }
      }
    })().catch((err) => {
      initPromise = null;
      throw err;
    });
  }
  return initPromise;
}

export function resetSeedPromiseForTests(): void {
  initPromise = null;
}

export async function getSetting<K extends keyof AppSettings>(key: K): Promise<AppSettings[K]> {
  const row = await db.settings.get(key);
  if (!row) return DEFAULT_SETTINGS[key];
  return row.value as AppSettings[K];
}

export async function setSetting<K extends keyof AppSettings>(
  key: K,
  value: AppSettings[K],
): Promise<void> {
  await db.settings.put({ key, value });
}

export function resolveSettingsFromRows(rows: SettingRecord[] | undefined): AppSettings {
  if (!rows) return DEFAULT_SETTINGS;
  const map = new Map(rows.map((r) => [r.key, r.value]));
  const rawNotif = map.get('notifications') as Partial<NotificationOptions> | undefined;
  const rawChartRange = map.get('chartRange') as Partial<ChartRangeSetting> | undefined;
  return {
    currency: (map.get('currency') as string) ?? DEFAULT_SETTINGS.currency,
    notifications: {
      ...DEFAULT_SETTINGS.notifications,
      ...(rawNotif ?? {}),
    },
    theme: (map.get('theme') as AppSettings['theme']) ?? DEFAULT_SETTINGS.theme,
    chartRange: {
      ...DEFAULT_SETTINGS.chartRange,
      ...(rawChartRange ?? {}),
    },
  };
}

export async function getAllSettings(): Promise<AppSettings> {
  const rows = await db.settings.toArray();
  return resolveSettingsFromRows(rows);
}

export async function updateCategory(
  categoryId: string,
  updates: Pick<CategoryRecord, 'name' | 'icon' | 'color'>,
): Promise<void> {
  await db.categories.update(categoryId, {
    name: updates.name.trim(),
    icon: updates.icon.trim() || '📦',
    color: updates.color,
  });
}

export async function deleteCategoryWithData(categoryId: string): Promise<{
  deletedTransactions: number;
  deletedLimits: number;
  deletedRecurring: number;
}> {
  return db.transaction(
    'rw',
    [db.categories, db.transactions, db.limits, db.recurringRules],
    async () => {
      const deletedTransactions = await db.transactions
        .where('categoryId')
        .equals(categoryId)
        .delete();
      const deletedLimits = await db.limits.where('categoryId').equals(categoryId).delete();
      const deletedRecurring = await db.recurringRules
        .where('categoryId')
        .equals(categoryId)
        .delete();
      await db.categories.delete(categoryId);
      return { deletedTransactions, deletedLimits, deletedRecurring };
    },
  );
}
