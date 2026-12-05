import { setSetting } from '@/db/database';
import type { AppSettings, ThemeMode } from '@/db/types';
import { AiNotificationsSection } from './AiNotificationsSection';
import { CategoriesSection } from './CategoriesSection';
import { ChartRangeSection } from './ChartRangeSection';
import { DataSection } from './DataSection';
import { LimitsSection } from './LimitsSection';
import { RecurringSection } from './RecurringSection';

interface SettingsTabProps {
  settings: AppSettings;
}

export function SettingsTab({ settings }: SettingsTabProps) {
  return (
    <div>
      <div className="ph">
        <div className="pht">Settings</div>
      </div>

      <div className="sw-wrap">
        <LimitsSection />
        <CategoriesSection />
        <RecurringSection />
        <ChartRangeSection settings={settings} />
        <AiNotificationsSection settings={settings} />
        <DataSection />

        <div className="set-card">
          <div className="set-head">
            <span className="set-title">Theme</span>
          </div>
          <div className="av-tog" style={{ margin: 0 }}>
            {(['dark', 'light', 'system'] as ThemeMode[]).map((mode) => (
              <button
                key={mode}
                type="button"
                className={`av-btn${settings.theme === mode ? ' on' : ''}`}
                onClick={() => setSetting('theme', mode)}
              >
                {mode[0]!.toUpperCase() + mode.slice(1)}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
