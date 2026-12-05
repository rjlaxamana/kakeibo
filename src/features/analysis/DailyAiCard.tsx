import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/db/database';
import { ensureTodaysAnalysis, getConfiguredAiProxyUrl } from '@/lib/ai-analysis';
import { showToast } from '@/lib/toast';

export function DailyAiCard() {
  const analysis = useLiveQuery(() => db.dailyAnalysis.get('current'), []);
  const [loading, setLoading] = useState(false);
  const hasProxy = Boolean(getConfiguredAiProxyUrl());

  const handleRefresh = async () => {
    setLoading(true);
    try {
      const updated = await ensureTodaysAnalysis({ force: true });
      if (!updated) showToast('AI service unavailable', 'error');
    } catch (err) {
      showToast((err as Error).message, 'error');
    } finally {
      setLoading(false);
    }
  };

  if (!hasProxy && !analysis) {
    return null;
  }

  const toneClass =
    analysis?.tone === 'over_budget' ? 'bad' : analysis?.tone === 'caution' ? 'warn' : 'ok';
  const toneLabel =
    analysis?.tone === 'over_budget' ? 'Over' : analysis?.tone === 'caution' ? 'Watch' : 'On Track';

  return (
    <div className="ai-card">
      <div className="ai-head">
        <span className="set-title">✨ AI Analysis</span>
        <div className="set-actions">
          {analysis && <span className={`badge ${toneClass}`}>{toneLabel}</span>}
          {hasProxy && (
            <button
              type="button"
              className="ico-btn"
              onClick={handleRefresh}
              disabled={loading}
              aria-label="Refresh AI Analysis"
            >
              {loading ? '…' : '↺'}
            </button>
          )}
        </div>
      </div>

      {analysis ? (
        <>
          <div className="ai-title" style={{ marginTop: 8 }}>
            {analysis.headline}
          </div>
          <div className="ai-body">{analysis.summary}</div>
          {analysis.highlights.length > 0 && (
            <ul className="ai-list">
              {analysis.highlights.map((item, i) => (
                <li key={i}>{item}</li>
              ))}
            </ul>
          )}
          {analysis.actionableTips.length > 0 && (
            <ul className="ai-list">
              {analysis.actionableTips.map((tip, i) => (
                <li key={i}>{tip}</li>
              ))}
            </ul>
          )}
        </>
      ) : (
        <button
          type="button"
          className="shbtn"
          style={{ marginTop: 10 }}
          onClick={handleRefresh}
          disabled={loading}
        >
          {loading ? 'Analyzing…' : 'Generate'}
        </button>
      )}
    </div>
  );
}
