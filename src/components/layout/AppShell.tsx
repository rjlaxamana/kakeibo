import { useEffect, useState } from 'react';
import type { AppSettings } from '@/db/types';
import { AnalysisTab } from '@/features/analysis/AnalysisTab';
import { TransactionsCalendarPage } from '@/features/calendar/TransactionsCalendarPage';
import { HomeTab } from '@/features/home/HomeTab';
import { SettingsTab } from '@/features/settings/SettingsTab';
import { subscribeToast, type ToastMessage } from '@/lib/toast';

export type AppTabId = 'home' | 'analysis' | 'settings';
type AppViewId = AppTabId | 'calendar';

interface AppShellProps {
  settings: AppSettings;
}

export function AppShell({ settings }: AppShellProps) {
  const [activeView, setActiveView] = useState<AppViewId>('home');
  const [toast, setToast] = useState<ToastMessage | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    const apply = (mode: 'light' | 'dark') => {
      root.classList.toggle('light', mode === 'light');
    };

    if (settings.theme === 'system') {
      const mq = window.matchMedia('(prefers-color-scheme: dark)');
      apply(mq.matches ? 'dark' : 'light');
      const listener = (e: MediaQueryListEvent) => apply(e.matches ? 'dark' : 'light');
      mq.addEventListener('change', listener);
      return () => mq.removeEventListener('change', listener);
    }

    apply(settings.theme);
    return undefined;
  }, [settings.theme]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const unsub = subscribeToast((msg) => {
      setToast(msg);
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => setToast(null), 2800);
    });
    return () => {
      unsub();
      if (timer) clearTimeout(timer);
    };
  }, []);

  const isFullPage = activeView === 'calendar';

  return (
    <>
      <div className={`scr${isFullPage ? ' full' : ''}`}>
        {activeView === 'home' && (
          <HomeTab
            onNavigateTab={setActiveView}
            onOpenPastTransactions={() => setActiveView('calendar')}
          />
        )}
        {activeView === 'calendar' && (
          <TransactionsCalendarPage onBack={() => setActiveView('home')} />
        )}
        {activeView === 'analysis' && <AnalysisTab settings={settings} />}
        {activeView === 'settings' && <SettingsTab settings={settings} />}
      </div>

      {!isFullPage && (
        <div className="tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={activeView === 'home'}
            className={`tb${activeView === 'home' ? ' on' : ''}`}
            onClick={() => setActiveView('home')}
          >
            <div className="ti">🏠</div>
            <div className="tl">Home</div>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeView === 'analysis'}
            className={`tb${activeView === 'analysis' ? ' on' : ''}`}
            onClick={() => setActiveView('analysis')}
          >
            <div className="ti">📊</div>
            <div className="tl">Analysis</div>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeView === 'settings'}
            className={`tb${activeView === 'settings' ? ' on' : ''}`}
            onClick={() => setActiveView('settings')}
          >
            <div className="ti">⚙️</div>
            <div className="tl">Settings</div>
          </button>
        </div>
      )}

      <div
        className={`toast${toast ? ' on' : ''}${toast?.kind === 'error' ? ' err' : ''}${isFullPage ? ' full' : ''}`}
      >
        {toast?.text}
      </div>
    </>
  );
}
