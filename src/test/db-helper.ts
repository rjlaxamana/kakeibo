import { db, ensureDatabaseSeeded, resetSeedPromiseForTests } from '@/db/database';
import { clearLocalBackup, withBackupHooksSuspended } from '@/db/persistence';

export async function resetTestDatabase(): Promise<void> {
  resetSeedPromiseForTests();
  await clearLocalBackup(db.name);
  await db.open();
  await withBackupHooksSuspended(async () => {
    await Promise.all([
      db.transactions.clear(),
      db.categories.clear(),
      db.recurringRules.clear(),
      db.limits.clear(),
      db.dailyAnalysis.clear(),
      db.settings.clear(),
    ]);
  });
  await ensureDatabaseSeeded();
}
