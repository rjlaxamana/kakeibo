import { useEffect, useState } from 'react';
import type { AppSettings } from '@/db/types';
import { AnalysisTab } from '@/features/analysis/AnalysisTab';
import { HomeTab } from '@/features/home/HomeTab';
import { SettingsTab } from '@/features/settings/SettingsTab';
import { subscribeToast, type ToastMessage } from '@/lib/toast';

export type AppTabId = 'home' | 'analysis' | 'settings';

interface AppShellProps {
  settings: AppSettings;
}

export function AppShell({ settings }: AppShellProps) {
  const [activeTab, setActiveTab] = useState<AppTabId>('home');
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

  return (
    <>
      <div className="scr">
        {activeTab === 'home' && <HomeTab onNavigateTab={setActiveTab} />}
        {activeTab === 'analysis' && <AnalysisTab settings={settings} />}
        {activeTab === 'settings' && <SettingsTab settings={settings} />}
      </div>

      <div className="tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'home'}
          className={`tb${activeTab === 'home' ? ' on' : ''}`}
          onClick={() => setActiveTab('home')}
        >
          <div className="ti">🏠</div>
          <div className="tl">Home</div>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'analysis'}
          className={`tb${activeTab === 'analysis' ? ' on' : ''}`}
          onClick={() => setActiveTab('analysis')}
        >
          <div className="ti">📊</div>
          <div className="tl">Analysis</div>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'settings'}
          className={`tb${activeTab === 'settings' ? ' on' : ''}`}
          onClick={() => setActiveTab('settings')}
        >
          <div className="ti">⚙️</div>
          <div className="tl">Settings</div>
        </button>
      </div>

      <div className={`toast${toast ? ' on' : ''}${toast?.kind === 'error' ? ' err' : ''}`}>
        {toast?.text}
      </div>
    </>
  );
}
