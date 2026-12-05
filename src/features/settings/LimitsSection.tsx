import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/db/database';
import type { LimitPeriod, LimitRecord, LimitScope } from '@/db/types';
import { DEFAULT_CURRENCY, formatMoney } from '@/lib/currencies';
import { checkAndNotifyLimits, evaluateAllLimits } from '@/lib/limits';
import { showToast } from '@/lib/toast';

export function LimitsSection() {
  const limits = useLiveQuery(() => db.limits.toArray(), [], []);
  const transactions = useLiveQuery(() => db.transactions.toArray(), [], []);
  const categories = useLiveQuery(
    () => db.categories.where('type').equals('expense').sortBy('sortOrder'),
    [],
    [],
  );

  const [sheetOpen, setSheetOpen] = useState(false);
  const [editing, setEditing] = useState<LimitRecord | null>(null);
  const [name, setName] = useState('');
  const [scope, setScope] = useState<LimitScope>('overall');
  const [categoryId, setCategoryId] = useState('');
  const [period, setPeriod] = useState<LimitPeriod>('monthly');
  const [amount, setAmount] = useState('');
  const [warnPercent, setWarnPercent] = useState('80');

  const evaluated = useMemo(() => evaluateAllLimits(limits, transactions), [limits, transactions]);

  const openNew = () => {
    setEditing(null);
    setName('');
    setScope('overall');
    setCategoryId(categories[0]?.id ?? '');
    setPeriod('monthly');
    setAmount('');
    setWarnPercent('80');
    setSheetOpen(true);
  };

  const openEdit = (l: LimitRecord) => {
    setEditing(l);
    setName(l.name);
    setScope(l.scope);
    setCategoryId(l.categoryId ?? categories[0]?.id ?? '');
    setPeriod(l.period);
    setAmount(String(l.amount));
    setWarnPercent(String(l.warnPercent));
    setSheetOpen(true);
  };

  const handleSave = async () => {
    const numAmt = Number(amount);
    const numWarn = Number(warnPercent);
    if (!Number.isFinite(numAmt) || numAmt <= 0) {
      showToast('Enter a valid amount', 'error');
      return;
    }
    if (!Number.isFinite(numWarn) || numWarn < 10 || numWarn > 100) {
      showToast('Warning must be 10–100%', 'error');
      return;
    }
    if (scope === 'category' && !categoryId) {
      showToast('Select a category', 'error');
      return;
    }

    const catName = categories.find((c) => c.id === categoryId)?.name ?? 'Category';
    const finalName =
      name.trim() || (scope === 'overall' ? `Overall (${period})` : `${catName} (${period})`);

    await db.limits.put({
      id: editing?.id ?? crypto.randomUUID(),
      name: finalName,
      scope,
      categoryId: scope === 'category' ? categoryId : undefined,
      period,
      amount: numAmt,
      currency: DEFAULT_CURRENCY,
      warnPercent: Math.round(numWarn),
      enabled: editing?.enabled ?? true,
      lastWarnPeriod: undefined,
      lastReachedPeriod: undefined,
    });
    showToast(editing ? 'Limit updated' : 'Limit added');
    setSheetOpen(false);
    await checkAndNotifyLimits();
  };

  const handleDelete = async (id: string) => {
    await db.limits.delete(id);
    showToast('Limit removed');
    setSheetOpen(false);
  };

  return (
    <div className="set-card">
      <div className="set-head">
        <span className="set-title">Usage Limits</span>
        <button type="button" className="set-btn" onClick={openNew}>
          ＋ Add
        </button>
      </div>

      {evaluated.map((ev) => (
        <div
          key={ev.limit.id}
          className="set-row"
          style={{ flexDirection: 'column', alignItems: 'stretch' }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 8,
            }}
          >
            <div style={{ minWidth: 0 }}>
              <div className="set-label">
                {ev.limit.name}{' '}
                <span
                  className={`badge ${ev.status === 'reached' ? 'bad' : ev.status === 'warning' ? 'warn' : ''}`}
                >
                  {Math.round(ev.percent)}%
                </span>
              </div>
              <div className="set-sub">
                {formatMoney(ev.spent)} / {formatMoney(ev.limit.amount)} · {ev.limit.period}
              </div>
            </div>
            <div className="set-actions">
              <button
                type="button"
                className={`toggle${ev.limit.enabled ? ' on' : ''}`}
                aria-label={`Toggle ${ev.limit.name}`}
                onClick={async () => {
                  const next = !ev.limit.enabled;
                  await db.limits.update(ev.limit.id, { enabled: next });
                  if (next) await checkAndNotifyLimits();
                }}
              />
              <button
                type="button"
                className="ico-btn"
                onClick={() => openEdit(ev.limit)}
                aria-label="Edit"
              >
                ✎
              </button>
            </div>
          </div>
          <div className="aprog-bar" style={{ marginTop: 6 }}>
            <div
              className="aprog-fill"
              style={{
                width: `${Math.min(100, ev.percent)}%`,
                background: ev.status === 'reached' ? 'var(--exp)' : 'var(--jpy)',
              }}
            />
          </div>
        </div>
      ))}

      {sheetOpen && (
        <div
          className="overlay"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSheetOpen(false);
          }}
        >
          <div className="sheet">
            <div className="shh" />
            <div className="sht">{editing ? 'Edit Limit' : 'New Limit'}</div>

            <div className="shf">
              <label htmlFor="lim-name">Name</label>
              <input
                id="lim-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Optional"
              />
            </div>

            <div className="shrow">
              <div className="shf">
                <label htmlFor="lim-scope">Scope</label>
                <select
                  id="lim-scope"
                  value={scope}
                  onChange={(e) => setScope(e.target.value as LimitScope)}
                >
                  <option value="overall">Overall</option>
                  <option value="category">Category</option>
                </select>
              </div>
              <div className="shf">
                <label htmlFor="lim-period">Period</label>
                <select
                  id="lim-period"
                  value={period}
                  onChange={(e) => setPeriod(e.target.value as LimitPeriod)}
                >
                  <option value="daily">Daily</option>
                  <option value="weekly">Weekly</option>
                  <option value="monthly">Monthly</option>
                </select>
              </div>
            </div>

            {scope === 'category' && (
              <div className="shf">
                <label htmlFor="lim-cat">Category</label>
                <select
                  id="lim-cat"
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.icon} {c.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="shrow">
              <div className="shf">
                <label htmlFor="lim-amt">Amount (¥)</label>
                <input
                  id="lim-amt"
                  type="number"
                  inputMode="decimal"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="50000"
                />
              </div>
              <div className="shf">
                <label htmlFor="lim-warn">Warn (%)</label>
                <input
                  id="lim-warn"
                  type="number"
                  min={10}
                  max={100}
                  value={warnPercent}
                  onChange={(e) => setWarnPercent(e.target.value)}
                />
              </div>
            </div>

            <button type="button" className="shbtn" onClick={handleSave}>
              Save
            </button>
            {editing && (
              <button type="button" className="shdan" onClick={() => handleDelete(editing.id)}>
                Delete
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
