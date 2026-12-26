import type { KakeiboDB } from './database';
import type {
  CategoryRecord,
  LimitRecord,
  RecurringRuleRecord,
  SettingRecord,
  TransactionRecord,
} from './types';

export interface KakeiboBackupPayload {
  schemaVersion: 1;
  dbName: string;
  exportedAt: string;
  transactions: TransactionRecord[];
  categories: CategoryRecord[];
  recurringRules: RecurringRuleRecord[];
  limits: LimitRecord[];
  settings: SettingRecord[];
}

interface MirrorReadResult {
  payload: KakeiboBackupPayload | null;
  errored: boolean;
}

const BACKUP_KEY_PREFIX = 'kakeibo_backup_v1:';
const BACKUP_CACHE_NAME = 'kakeibo-data-backup-v1';
const BACKUP_DEBOUNCE_MS = 250;
const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;
const VALID_FREQUENCIES = new Set(['monthly', 'weekly', 'biweekly', 'yearly']);
const VALID_LIMIT_SCOPES = new Set(['overall', 'category']);
const VALID_LIMIT_PERIODS = new Set(['daily', 'weekly', 'monthly']);

let pendingTimer: ReturnType<typeof setTimeout> | null = null;
let suspendDepth = 0;
let backupGeneration = 0;
let writeQueue: Promise<boolean> = Promise.resolve(true);
let recoveryReadErrored = false;

export function getBackupStorageKey(dbName: string): string {
  return `${BACKUP_KEY_PREFIX}${dbName}`;
}

function getBackupCacheUrl(dbName: string): string {
  return `https://kakeibo.local/__backup__/${encodeURIComponent(dbName)}.json`;
}

function getOpfsFileName(dbName: string): string {
  const safe = dbName.replace(/[^a-zA-Z0-9_-]/g, '_');
  return `kakeibo-backup-${safe}.json`;
}

export function areBackupHooksSuspended(): boolean {
  return suspendDepth > 0;
}

export async function withBackupHooksSuspended<T>(fn: () => Promise<T>): Promise<T> {
  suspendDepth += 1;
  try {
    return await fn();
  } finally {
    suspendDepth = Math.max(0, suspendDepth - 1);
  }
}

function isObjectRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseTimestampMs(iso: string): number {
  if (!iso) return Number.NEGATIVE_INFINITY;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : Number.NEGATIVE_INFINITY;
}

export function parseBackupPayload(raw: string): KakeiboBackupPayload | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isObjectRecord(parsed)) return null;
    if (parsed.schemaVersion !== 1) return null;
    if (
      !Array.isArray(parsed.transactions) ||
      !Array.isArray(parsed.categories) ||
      !Array.isArray(parsed.recurringRules) ||
      !Array.isArray(parsed.limits) ||
      !Array.isArray(parsed.settings)
    ) {
      return null;
    }

    const transactions = parsed.transactions.filter(
      (item): item is TransactionRecord =>
        isObjectRecord(item) &&
        typeof item.id === 'string' &&
        (item.type === 'expense' || item.type === 'income') &&
        typeof item.amount === 'number' &&
        Number.isFinite(item.amount) &&
        item.amount >= 0 &&
        typeof item.currency === 'string' &&
        typeof item.categoryId === 'string' &&
        typeof item.note === 'string' &&
        typeof item.date === 'string' &&
        DATE_KEY_RE.test(item.date) &&
        typeof item.createdAt === 'string' &&
        typeof item.updatedAt === 'string',
    );

    const categories = parsed.categories.filter(
      (item): item is CategoryRecord =>
        isObjectRecord(item) &&
        typeof item.id === 'string' &&
        (item.type === 'expense' || item.type === 'income') &&
        typeof item.name === 'string' &&
        typeof item.icon === 'string' &&
        typeof item.color === 'string' &&
        typeof item.sortOrder === 'number' &&
        Number.isFinite(item.sortOrder),
    );

    const recurringRules = parsed.recurringRules.filter(
      (item): item is RecurringRuleRecord =>
        isObjectRecord(item) &&
        typeof item.id === 'string' &&
        typeof item.name === 'string' &&
        (item.type === 'expense' || item.type === 'income') &&
        typeof item.amount === 'number' &&
        Number.isFinite(item.amount) &&
        item.amount >= 0 &&
        typeof item.currency === 'string' &&
        typeof item.categoryId === 'string' &&
        typeof item.note === 'string' &&
        typeof item.frequency === 'string' &&
        VALID_FREQUENCIES.has(item.frequency) &&
        typeof item.startDate === 'string' &&
        DATE_KEY_RE.test(item.startDate) &&
        typeof item.enabled === 'boolean',
    );

    const limits = parsed.limits.filter(
      (item): item is LimitRecord =>
        isObjectRecord(item) &&
        typeof item.id === 'string' &&
        typeof item.name === 'string' &&
        typeof item.scope === 'string' &&
        VALID_LIMIT_SCOPES.has(item.scope) &&
        typeof item.period === 'string' &&
        VALID_LIMIT_PERIODS.has(item.period) &&
        typeof item.amount === 'number' &&
        Number.isFinite(item.amount) &&
        item.amount >= 0 &&
        typeof item.currency === 'string' &&
        typeof item.warnPercent === 'number' &&
        Number.isFinite(item.warnPercent) &&
        typeof item.enabled === 'boolean',
    );

    const settings = parsed.settings.filter(
      (item): item is SettingRecord =>
        isObjectRecord(item) && typeof item.key === 'string' && 'value' in item,
    );

    return {
      schemaVersion: 1,
      dbName: typeof parsed.dbName === 'string' ? parsed.dbName : 'kakeibo_v2',
      exportedAt: typeof parsed.exportedAt === 'string' ? parsed.exportedAt : '',
      transactions,
      categories,
      recurringRules,
      limits,
      settings,
    };
  } catch {
    return null;
  }
}

export async function createBackupPayload(database: KakeiboDB): Promise<KakeiboBackupPayload> {
  const [transactions, categories, recurringRules, limits, settings] = await database.transaction(
    'r',
    [
      database.transactions,
      database.categories,
      database.recurringRules,
      database.limits,
      database.settings,
    ],
    () =>
      Promise.all([
        database.transactions.toArray(),
        database.categories.toArray(),
        database.recurringRules.toArray(),
        database.limits.toArray(),
        database.settings.toArray(),
      ]),
  );

  return {
    schemaVersion: 1,
    dbName: database.name,
    exportedAt: new Date().toISOString(),
    transactions,
    categories,
    recurringRules,
    limits,
    settings,
  };
}

function writeLocalStorageMirror(dbName: string, json: string): boolean {
  if (typeof localStorage === 'undefined') return false;
  try {
    localStorage.setItem(getBackupStorageKey(dbName), json);
    return true;
  } catch {
    return false;
  }
}

function readLocalStorageMirror(dbName: string): MirrorReadResult {
  if (typeof localStorage === 'undefined') return { payload: null, errored: false };
  try {
    const raw = localStorage.getItem(getBackupStorageKey(dbName));
    return { payload: raw ? parseBackupPayload(raw) : null, errored: false };
  } catch {
    return { payload: null, errored: true };
  }
}

async function writeOpfsMirror(dbName: string, json: string): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.storage?.getDirectory) return false;
  let writable: FileSystemWritableFileStream | null = null;
  try {
    const root = await navigator.storage.getDirectory();
    const handle = await root.getFileHandle(getOpfsFileName(dbName), { create: true });
    if (typeof handle.createWritable !== 'function') return false;
    writable = await handle.createWritable();
    await writable.write(json);
    await writable.close();
    writable = null;
    return true;
  } catch {
    if (writable) {
      await writable.abort().catch(() => {});
    }
    return false;
  }
}

async function readOpfsMirror(dbName: string): Promise<MirrorReadResult> {
  if (typeof navigator === 'undefined' || !navigator.storage?.getDirectory) {
    return { payload: null, errored: false };
  }
  try {
    const root = await navigator.storage.getDirectory();
    const handle = await root.getFileHandle(getOpfsFileName(dbName));
    const file = await handle.getFile();
    const raw = await file.text();
    return { payload: parseBackupPayload(raw), errored: false };
  } catch (err) {
    const name = err instanceof Error ? err.name : '';
    if (name === 'NotFoundError') {
      return { payload: null, errored: false };
    }
    return { payload: null, errored: true };
  }
}

async function deleteOpfsMirror(dbName: string): Promise<void> {
  if (typeof navigator === 'undefined' || !navigator.storage?.getDirectory) return;
  try {
    const root = await navigator.storage.getDirectory();
    await root.removeEntry(getOpfsFileName(dbName));
  } catch {
    // Ignore missing entry or unsupported environment
  }
}

async function writeCacheMirror(dbName: string, json: string): Promise<boolean> {
  if (typeof caches === 'undefined') return false;
  try {
    const cache = await caches.open(BACKUP_CACHE_NAME);
    const res = new Response(json, {
      headers: { 'content-type': 'application/json; charset=utf-8' },
    });
    await cache.put(getBackupCacheUrl(dbName), res);
    return true;
  } catch {
    return false;
  }
}

async function readCacheMirror(dbName: string): Promise<MirrorReadResult> {
  if (typeof caches === 'undefined') return { payload: null, errored: false };
  try {
    const cache = await caches.open(BACKUP_CACHE_NAME);
    const res = await cache.match(getBackupCacheUrl(dbName));
    if (!res) return { payload: null, errored: false };
    const raw = await res.text();
    return { payload: parseBackupPayload(raw), errored: false };
  } catch {
    return { payload: null, errored: true };
  }
}

async function deleteCacheMirror(dbName: string): Promise<void> {
  if (typeof caches === 'undefined') return;
  try {
    const cache = await caches.open(BACKUP_CACHE_NAME);
    await cache.delete(getBackupCacheUrl(dbName));
  } catch {
    // Ignore unsupported or restricted cache errors
  }
}

function hasUserActivityData(payload: KakeiboBackupPayload): boolean {
  return (
    payload.transactions.length > 0 ||
    payload.recurringRules.length > 0 ||
    payload.limits.length > 0
  );
}

export function saveBackupMirrors(database: KakeiboDB, force = false): Promise<boolean> {
  const gen = backupGeneration;
  const run = async (): Promise<boolean> => {
    if (gen !== backupGeneration) return false;
    try {
      const payload = await createBackupPayload(database);
      if (gen !== backupGeneration) return false;

      // Avoid overwriting intact mirrors with an empty DB if startup mirror reads errored
      if (recoveryReadErrored && !force && !hasUserActivityData(payload)) {
        return false;
      }

      const json = JSON.stringify(payload);
      const lsOk = writeLocalStorageMirror(database.name, json);
      const [opfsOk, cacheOk] = await Promise.all([
        writeOpfsMirror(database.name, json),
        writeCacheMirror(database.name, json),
      ]);
      if (hasUserActivityData(payload) || force) {
        recoveryReadErrored = false;
      }
      return lsOk || opfsOk || cacheOk;
    } catch {
      return false;
    }
  };

  writeQueue = writeQueue.then(run, run);
  return writeQueue;
}

export function cancelScheduledBackupSnapshot(): void {
  if (pendingTimer !== null) {
    clearTimeout(pendingTimer);
    pendingTimer = null;
  }
}

export function scheduleBackupSnapshot(database: KakeiboDB): void {
  if (suspendDepth > 0) return;
  cancelScheduledBackupSnapshot();
  pendingTimer = setTimeout(() => {
    pendingTimer = null;
    void saveBackupMirrors(database);
  }, BACKUP_DEBOUNCE_MS);
}

export async function flushBackupSnapshot(database: KakeiboDB, force = false): Promise<boolean> {
  cancelScheduledBackupSnapshot();
  return saveBackupMirrors(database, force);
}

export async function clearLocalBackup(dbName: string): Promise<void> {
  backupGeneration += 1;
  recoveryReadErrored = false;
  cancelScheduledBackupSnapshot();
  await writeQueue.catch(() => {});
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.removeItem(getBackupStorageKey(dbName));
    } catch {
      // Ignore storage errors
    }
  }
  await Promise.all([deleteOpfsMirror(dbName), deleteCacheMirror(dbName)]);
}

function pickNewestBackup(
  candidates: Array<KakeiboBackupPayload | null>,
): KakeiboBackupPayload | null {
  const valid = candidates.filter((c): c is KakeiboBackupPayload => c !== null);
  if (valid.length === 0) return null;
  valid.sort((a, b) => parseTimestampMs(b.exportedAt) - parseTimestampMs(a.exportedAt));
  return valid[0] ?? null;
}

export async function restoreFromBackupPayload(
  database: KakeiboDB,
  payload: KakeiboBackupPayload,
  mode: 'if-empty' | 'replace',
): Promise<boolean> {
  if (mode === 'if-empty') {
    const [txCount, ruleCount, limitCount, catCount, settingsCount] = await Promise.all([
      database.transactions.count(),
      database.recurringRules.count(),
      database.limits.count(),
      database.categories.count(),
      database.settings.count(),
    ]);

    const dbHasActivity = txCount > 0 || ruleCount > 0 || limitCount > 0;
    if (dbHasActivity) return false;

    const payloadHasActivity = hasUserActivityData(payload);
    const dbCompletelyEmpty = catCount === 0 && settingsCount === 0;
    const payloadHasConfig = payload.categories.length > 0 || payload.settings.length > 0;

    if (!payloadHasActivity && !(dbCompletelyEmpty && payloadHasConfig)) {
      return false;
    }
  }

  await withBackupHooksSuspended(async () => {
    await database.transaction(
      'rw',
      [
        database.transactions,
        database.categories,
        database.recurringRules,
        database.limits,
        database.settings,
        database.dailyAnalysis,
      ],
      async () => {
        if (mode === 'replace') {
          await database.transactions.clear();
          await database.categories.clear();
          await database.recurringRules.clear();
          await database.limits.clear();
          await database.settings.clear();
          await database.dailyAnalysis.clear();
        }
        if (payload.categories.length > 0) {
          await database.categories.bulkPut(payload.categories);
        }
        if (payload.transactions.length > 0) {
          await database.transactions.bulkPut(payload.transactions);
        }
        if (payload.recurringRules.length > 0) {
          await database.recurringRules.bulkPut(payload.recurringRules);
        }
        if (payload.limits.length > 0) {
          await database.limits.bulkPut(payload.limits);
        }
        if (payload.settings.length > 0) {
          await database.settings.bulkPut(payload.settings);
        }
      },
    );
  });

  // Re-mirror so any missing/wiped layer is healed immediately
  await flushBackupSnapshot(database, true);
  return true;
}

export async function tryAutoRecoverFromLocalBackup(database: KakeiboDB): Promise<boolean> {
  const lsRes = readLocalStorageMirror(database.name);
  const [opfsRes, cacheRes] = await Promise.all([
    readOpfsMirror(database.name),
    readCacheMirror(database.name),
  ]);

  recoveryReadErrored = lsRes.errored || opfsRes.errored || cacheRes.errored;

  const newest = pickNewestBackup([lsRes.payload, opfsRes.payload, cacheRes.payload]);
  if (!newest) return false;
  return restoreFromBackupPayload(database, newest, 'if-empty');
}
