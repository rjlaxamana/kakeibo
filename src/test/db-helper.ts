import { db, ensureDatabaseSeeded, resetSeedPromiseForTests } from '@/db/database';

export async function resetTestDatabase(): Promise<void> {
  resetSeedPromiseForTests();
  await db.open();
  await Promise.all([
    db.transactions.clear(),
    db.categories.clear(),
    db.recurringRules.clear(),
    db.limits.clear(),
    db.dailyAnalysis.clear(),
    db.settings.clear(),
  ]);
  await ensureDatabaseSeeded();
}
