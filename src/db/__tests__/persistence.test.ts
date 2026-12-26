import { beforeEach, describe, expect, it, vi } from 'vitest';
import { db, ensureDatabaseSeeded, resetSeedPromiseForTests } from '@/db/database';
import {
  clearLocalBackup,
  createBackupPayload,
  flushBackupSnapshot,
  getBackupStorageKey,
  parseBackupPayload,
  restoreFromBackupPayload,
  withBackupHooksSuspended,
} from '@/db/persistence';
import { resetTestDatabase } from '@/test/db-helper';

describe('local persistence and auto-recovery', () => {
  beforeEach(async () => {
    await resetTestDatabase();
  });

  it('auto-recovers past data from localStorage backup if IndexedDB is wiped', async () => {
    const now = new Date().toISOString();
    await db.transactions.add({
      id: 'tx-persist-1',
      type: 'expense',
      amount: 1200,
      currency: 'JPY',
      categoryId: 'necessities',
      note: 'Groceries',
      date: '2026-12-20',
      createdAt: now,
      updatedAt: now,
    });
    await db.limits.add({
      id: 'lim-1',
      name: 'Monthly cap',
      scope: 'overall',
      period: 'monthly',
      amount: 50000,
      currency: 'JPY',
      warnPercent: 80,
      enabled: true,
    });

    await flushBackupSnapshot(db);
    expect(localStorage.getItem(getBackupStorageKey(db.name))).toBeTruthy();

    // Simulate IndexedDB wipe across an update/redeploy while localStorage survives
    await withBackupHooksSuspended(async () => {
      await db.transactions.clear();
      await db.limits.clear();
      await db.categories.clear();
    });
    expect(await db.transactions.count()).toBe(0);

    resetSeedPromiseForTests();
    await ensureDatabaseSeeded();

    const recoveredTxs = await db.transactions.toArray();
    const recoveredLimits = await db.limits.toArray();
    expect(recoveredTxs).toHaveLength(1);
    expect(recoveredTxs[0]?.note).toBe('Groceries');
    expect(recoveredLimits).toHaveLength(1);
    expect(recoveredLimits[0]?.name).toBe('Monthly cap');
  });

  it('does not overwrite existing IndexedDB data when backup differs', async () => {
    const now = new Date().toISOString();
    await db.transactions.add({
      id: 'tx-old',
      type: 'expense',
      amount: 500,
      currency: 'JPY',
      categoryId: 'necessities',
      note: 'Old',
      date: '2026-12-10',
      createdAt: now,
      updatedAt: now,
    });
    await flushBackupSnapshot(db);

    await withBackupHooksSuspended(async () => {
      await db.transactions.add({
        id: 'tx-new',
        type: 'income',
        amount: 9000,
        currency: 'JPY',
        categoryId: 'baito',
        note: 'Newer',
        date: '2026-12-21',
        createdAt: now,
        updatedAt: now,
      });
    });

    resetSeedPromiseForTests();
    await ensureDatabaseSeeded();

    expect(await db.transactions.count()).toBe(2);
  });

  it('respects intentional clear when backup snapshot is flushed after clearing', async () => {
    const now = new Date().toISOString();
    await db.transactions.add({
      id: 'tx-clear-1',
      type: 'expense',
      amount: 300,
      currency: 'JPY',
      categoryId: 'necessities',
      note: 'Coffee',
      date: '2026-12-22',
      createdAt: now,
      updatedAt: now,
    });
    await flushBackupSnapshot(db);

    await db.transactions.clear();
    await flushBackupSnapshot(db);

    resetSeedPromiseForTests();
    await ensureDatabaseSeeded();

    expect(await db.transactions.count()).toBe(0);
  });

  it('validates and restores full JSON backup payloads in replace mode', async () => {
    expect(parseBackupPayload('not-json')).toBeNull();
    expect(parseBackupPayload(JSON.stringify({ schemaVersion: 99 }))).toBeNull();

    const now = new Date().toISOString();
    await db.transactions.add({
      id: 'tx-json-1',
      type: 'expense',
      amount: 2500,
      currency: 'JPY',
      categoryId: 'eating-out',
      note: 'Ramen',
      date: '2026-12-15',
      createdAt: now,
      updatedAt: now,
    });

    const payload = await createBackupPayload(db);
    const parsed = parseBackupPayload(JSON.stringify(payload));
    expect(parsed).not.toBeNull();

    await clearLocalBackup(db.name);
    await db.transactions.clear();
    expect(await db.transactions.count()).toBe(0);

    await restoreFromBackupPayload(db, parsed!, 'replace');
    const rows = await db.transactions.toArray();
    expect(rows).toHaveLength(1);
    expect(rows[0]?.note).toBe('Ramen');
  });

  it('auto-recovers from Cache Storage mirror even when localStorage is empty', async () => {
    const store = new Map<string, string>();
    const fakeCaches = {
      open: vi.fn(async () => ({
        put: vi.fn(async (url: string, res: Response) => {
          store.set(url, await res.text());
        }),
        match: vi.fn(async (url: string) => {
          const val = store.get(url);
          return val ? new Response(val) : undefined;
        }),
        delete: vi.fn(async (url: string) => store.delete(url)),
      })),
    };
    vi.stubGlobal('caches', fakeCaches);

    try {
      const now = new Date().toISOString();
      await db.transactions.add({
        id: 'tx-cache-1',
        type: 'expense',
        amount: 880,
        currency: 'JPY',
        categoryId: 'transport',
        note: 'Suica top-up',
        date: '2026-12-25',
        createdAt: now,
        updatedAt: now,
      });

      await flushBackupSnapshot(db);
      expect(store.size).toBe(1);

      // Wipe BOTH IndexedDB and localStorage — only Cache Storage mirror survives
      localStorage.removeItem(getBackupStorageKey(db.name));
      await withBackupHooksSuspended(async () => {
        await db.transactions.clear();
      });

      resetSeedPromiseForTests();
      await ensureDatabaseSeeded();

      const recovered = await db.transactions.toArray();
      expect(recovered).toHaveLength(1);
      expect(recovered[0]?.note).toBe('Suica top-up');
      // Recovery also heals localStorage mirror immediately
      expect(localStorage.getItem(getBackupStorageKey(db.name))).toBeTruthy();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('rejects malformed records and does not let missing exportedAt outrank valid mirrors', () => {
    const parsed = parseBackupPayload(
      JSON.stringify({
        schemaVersion: 1,
        transactions: [
          {
            id: 'bad-tx',
            type: 'expense',
            amount: 500,
            categoryId: 'necessities',
            date: '2026-12-24',
            // missing currency, note, createdAt, updatedAt
          },
        ],
        categories: [
          {
            id: 'bad-cat',
            type: 'expense',
            name: 'Missing sortOrder',
          },
        ],
        recurringRules: [],
        limits: [],
        settings: [{ key: 'missing-value' }],
      }),
    );

    expect(parsed).not.toBeNull();
    expect(parsed?.exportedAt).toBe('');
    expect(parsed?.transactions).toHaveLength(0);
    expect(parsed?.categories).toHaveLength(0);
    expect(parsed?.settings).toHaveLength(0);
  });

  it('does not overwrite mirrors with an empty DB when a mirror read errored on startup', async () => {
    const fakeCaches = {
      open: vi.fn(async () => {
        throw new Error('Transient cache read error');
      }),
    };
    vi.stubGlobal('caches', fakeCaches);

    try {
      await withBackupHooksSuspended(async () => {
        await db.transactions.clear();
      });

      resetSeedPromiseForTests();
      await ensureDatabaseSeeded();

      // Non-forced flush of empty DB after a mirror read error should be skipped
      const flushed = await flushBackupSnapshot(db);
      expect(flushed).toBe(false);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
