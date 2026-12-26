import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/db/database';
import type { TransactionRecord, TransactionType } from '@/db/types';
import { DEFAULT_CURRENCY, formatMoney, getTodayLocalDateStr } from '@/lib/currencies';
import { getConfiguredAiProxyUrl } from '@/lib/ai-analysis';
import { checkAndNotifyLimits, evaluateAllLimits } from '@/lib/limits';
import { showToast } from '@/lib/toast';
import { EditTransactionSheet } from './EditTransactionSheet';

interface HomeTabProps {
  onNavigateTab: (tab: 'home' | 'analysis' | 'settings') => void;
  onOpenPastTransactions: () => void;
}

export function HomeTab({ onNavigateTab, onOpenPastTransactions }: HomeTabProps) {
  const [type, setType] = useState<TransactionType>('expense');
  const [amount, setAmount] = useState('');
  const [selectedCatId, setSelectedCatId] = useState<string>('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [editingTx, setEditingTx] = useState<TransactionRecord | null>(null);

  const categories = useLiveQuery(() => db.categories.orderBy('sortOrder').toArray(), [], []);
  const allTransactions = useLiveQuery(
    () => db.transactions.orderBy('date').reverse().toArray(),
    [],
    [],
  );
  const limits = useLiveQuery(() => db.limits.toArray(), [], []);
  const dailyAnalysis = useLiveQuery(() => db.dailyAnalysis.get('current'), []);

  const visibleCategories = useMemo(
    () => categories.filter((c) => c.type === type),
    [categories, type],
  );
  const categoryMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  const recentTransactions = useMemo(
    () =>
      [...allTransactions]
        .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))
        .slice(0, 5),
    [allTransactions],
  );

  const highestWatchLimit = useMemo(() => {
    const active = limits.filter((l) => l.enabled);
    if (active.length === 0) return null;
    const evaluated = evaluateAllLimits(active, allTransactions);
    evaluated.sort((a, b) => b.percent - a.percent);
    const top = evaluated[0];
    if (!top || top.percent < 50) return null;
    return top;
  }, [limits, allTransactions]);

  const isInc = type === 'income';
  const modeStyle = {
    '--accent': isInc ? 'var(--inc)' : 'var(--exp)',
    '--accentd': isInc ? 'var(--incd)' : 'var(--expd)',
  } as React.CSSProperties;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    const num = Number(amount);
    if (!Number.isFinite(num) || num <= 0) {
      showToast('Enter an amount', 'error');
      return;
    }
    const catId = selectedCatId || visibleCategories[0]?.id;
    if (!catId) {
      showToast('Select a category', 'error');
      return;
    }

    setSaving(true);
    try {
      const nowIso = new Date().toISOString();
      const todayStr = getTodayLocalDateStr();
      await db.transactions.add({
        id: crypto.randomUUID(),
        type,
        amount: num,
        currency: DEFAULT_CURRENCY,
        categoryId: catId,
        note: note.trim(),
        date: todayStr,
        createdAt: nowIso,
        updatedAt: nowIso,
      });

      const cat = categoryMap.get(catId);
      showToast(`${isInc ? '+' : '−'}${formatMoney(num)} · ${cat?.name ?? ''}`);

      setAmount('');
      setNote('');
      setSelectedCatId('');

      if (type === 'expense') {
        await checkAndNotifyLimits();
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={modeStyle}>
      <div className="ph">
        <div className="pht">
          家計<em>簿</em>
        </div>
      </div>

      {(dailyAnalysis || Boolean(getConfiguredAiProxyUrl())) && (
        <div className="sbanner" onClick={() => onNavigateTab('analysis')}>
          <span className="sbanner-txt">
            ✨ {dailyAnalysis ? dailyAnalysis.headline : 'AI Analysis'}
          </span>
          <span>→</span>
        </div>
      )}

      {highestWatchLimit && (
        <div className="lwatch" onClick={() => onNavigateTab('settings')}>
          <div className="aprog-head">
            <span className="aprog-name">{highestWatchLimit.limit.name}</span>
            <span className="aprog-amt">
              {formatMoney(highestWatchLimit.spent)} / {formatMoney(highestWatchLimit.limit.amount)}
            </span>
          </div>
          <div className="aprog-bar">
            <div
              className="aprog-fill"
              style={{
                width: `${Math.min(100, highestWatchLimit.percent)}%`,
                background: highestWatchLimit.status === 'reached' ? 'var(--exp)' : 'var(--jpy)',
              }}
            />
          </div>
        </div>
      )}

      <form onSubmit={handleSubmit}>
        <div className="tog-row">
          <div className="ttog">
            <button
              type="button"
              className={`ttbtn${!isInc ? ' ae' : ''}`}
              onClick={() => {
                setType('expense');
                setSelectedCatId('');
              }}
            >
              − Exp
            </button>
            <button
              type="button"
              className={`ttbtn${isInc ? ' ai' : ''}`}
              onClick={() => {
                setType('income');
                setSelectedCatId('');
              }}
            >
              + Inc
            </button>
          </div>
        </div>

        <div className="acard">
          <div className="arow">
            <div className="asym">¥</div>
            <input
              className="ainp"
              type="number"
              inputMode="decimal"
              step="any"
              placeholder="0"
              aria-label="Amount"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
          </div>
        </div>

        <div className="pw">
          <div className="sl">{isInc ? 'Source' : 'Category'}</div>
          <div className="pscroll">
            {visibleCategories.map((cat) => {
              const active = (selectedCatId || visibleCategories[0]?.id) === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  className={`pill${active ? ' on' : ''}`}
                  onClick={() => setSelectedCatId(cat.id)}
                >
                  <span>{cat.icon}</span>
                  <span>{cat.name}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="fw">
          <textarea
            className="ninp"
            placeholder="Note"
            aria-label="Note"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </div>

        <div className="bw">
          <button type="submit" className={`btn${isInc ? ' inc' : ''}`} disabled={saving}>
            {isInc ? 'Log Income' : 'Log Expense'}
          </button>
        </div>
      </form>

      <div className="dv">
        <div className="dl" />
        <div className="dt">Recent</div>
        <div className="dl" />
      </div>

      <div className="lw">
        {recentTransactions.length === 0 ? (
          <div className="empty">
            <div className="ei">🧾</div>
            <div className="et">No entries</div>
          </div>
        ) : (
          recentTransactions.map((tx) => {
            const cat = categoryMap.get(tx.categoryId);
            return (
              <button key={tx.id} type="button" className="li" onClick={() => setEditingTx(tx)}>
                <div className="lic">{cat?.icon ?? '📦'}</div>
                <div className="lim">
                  <div className="lit">
                    <span>{cat?.name ?? 'Others'}</span>
                    {tx.recurringRuleId && <span className="badge">Fixed</span>}
                  </div>
                  {tx.note && <div className="lis">{tx.note}</div>}
                </div>
                <div className="lir">
                  <div className={`lia ${tx.type === 'income' ? 'i' : 'e'}`}>
                    {tx.type === 'income' ? '+' : '−'}
                    {formatMoney(tx.amount)}
                  </div>
                  <div className="litime">{tx.date}</div>
                </div>
              </button>
            );
          })
        )}

        <button type="button" className="past-tx-btn" onClick={onOpenPastTransactions}>
          <span>Show past transactions</span>
          <span className="past-tx-arrow" aria-hidden="true">
            →
          </span>
        </button>
      </div>

      {editingTx && (
        <EditTransactionSheet
          key={editingTx.id}
          transaction={editingTx}
          categories={categories}
          onClose={() => setEditingTx(null)}
        />
      )}
    </div>
  );
}
