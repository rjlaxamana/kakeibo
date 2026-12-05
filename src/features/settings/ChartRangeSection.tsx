import { setSetting } from '@/db/database';
import type { AppSettings, ChartRangeMode } from '@/db/types';
import { getTodayLocalDateStr } from '@/lib/currencies';

interface ChartRangeSectionProps {
  settings: AppSettings;
}

const MODE_OPTIONS: Array<{ mode: ChartRangeMode; label: string }> = [
  { mode: 'current_year', label: 'This Year' },
  { mode: 'all_time', label: 'All Time' },
  { mode: 'custom', label: 'Custom' },
];

export function ChartRangeSection({ settings }: ChartRangeSectionProps) {
  const { chartRange } = settings;
  const currentYear = getTodayLocalDateStr().slice(0, 4);

  const handleModeChange = (mode: ChartRangeMode) => {
    if (mode === 'custom') {
      void setSetting('chartRange', {
        mode,
        startMonth: chartRange.startMonth || `${currentYear}-01`,
        endMonth: chartRange.endMonth || `${currentYear}-12`,
      });
      return;
    }
    void setSetting('chartRange', {
      ...chartRange,
      mode,
    });
  };

  return (
    <div className="set-card">
      <div className="set-head">
        <span className="set-title">Analysis Period</span>
      </div>

      <div className="av-tog" style={{ margin: 0 }}>
        {MODE_OPTIONS.map((opt) => (
          <button
            key={opt.mode}
            type="button"
            className={`av-btn${chartRange.mode === opt.mode ? ' on' : ''}`}
            onClick={() => handleModeChange(opt.mode)}
          >
            {opt.label}
          </button>
        ))}
      </div>

      {chartRange.mode === 'custom' && (
        <div className="shrow" style={{ marginTop: 12 }}>
          <div className="shf" style={{ marginBottom: 0 }}>
            <label htmlFor="chart-range-start">From</label>
            <input
              id="chart-range-start"
              type="month"
              value={chartRange.startMonth ?? `${currentYear}-01`}
              onChange={(e) =>
                void setSetting('chartRange', {
                  ...chartRange,
                  mode: 'custom',
                  startMonth: e.target.value,
                })
              }
            />
          </div>
          <div className="shf" style={{ marginBottom: 0 }}>
            <label htmlFor="chart-range-end">To</label>
            <input
              id="chart-range-end"
              type="month"
              value={chartRange.endMonth ?? `${currentYear}-12`}
              onChange={(e) =>
                void setSetting('chartRange', {
                  ...chartRange,
                  mode: 'custom',
                  endMonth: e.target.value,
                })
              }
            />
          </div>
        </div>
      )}
    </div>
  );
}
