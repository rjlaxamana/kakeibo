import { useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { AppShell } from '@/components/layout/AppShell';
import { db, ensureDatabaseSeeded, getAllSettings, resolveSettingsFromRows } from '@/db/database';
import { ensureTodaysAnalysis, hasPendingAiRefresh } from '@/lib/ai-analysis';
import { sendLocalNotification } from '@/lib/notifications';
import { processRecurringRules } from '@/lib/recurring';

export function App() {
  const [ready, setReady] = useState(false);
  const startupRan = useRef(false);

  const settingsRows = useLiveQuery(() => db.settings.toArray(), []);

  useEffect(() => {
    void ensureDatabaseSeeded()
      .then(() => setReady(true))
      .catch(() => setReady(true));
  }, []);

  const settings = resolveSettingsFromRows(settingsRows);

  useEffect(() => {
    if (!ready || startupRan.current) return;
    startupRan.current = true;

    void (async () => {
      try {
        const persisted = await getAllSettings();
        const recurringRes = await processRecurringRules();
        if (recurringRes.appliedCount > 0 && persisted.notifications.recurringAutoLog) {
          await sendLocalNotification(
            'Fixed auto-logged',
            recurringRes.ruleNames.join(', '),
            'recurring-autolog',
            'info',
            persisted.notifications.osEnabled,
          );
        }
      } catch {
        // Non-blocking on startup
      }
      try {
        await ensureTodaysAnalysis();
      } catch {
        // Non-blocking on startup if offline or rate-limited
      }
    })();
  }, [ready]);

  useEffect(() => {
    if (!ready) return;
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible' && hasPendingAiRefresh()) {
        void ensureTodaysAnalysis().catch(() => {
          // Non-blocking retry on foreground resume
        });
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, [ready]);

  if (!ready) {
    return (
      <div className="empty" style={{ paddingTop: '42vh' }}>
        <div className="et">家計簿</div>
      </div>
    );
  }

  return <AppShell settings={settings} />;
}

export default App;
