import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/db/database';
import type { RecurringFrequency, RecurringRuleRecord, TransactionType } from '@/db/types';
import { DEFAULT_CURRENCY, formatMoney, getTodayLocalDateStr } from '@/lib/currencies';
import { processRecurringRules } from '@/lib/recurring';
import { showToast } from '@/lib/toast';

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function RecurringSection() {
  const rules = useLiveQuery(() => db.recurringRules.toArray(), [], []);
  const categories = useLiveQuery(() => db.categories.orderBy('sortOrder').toArray(), [], []);

  const [sheetOpen, setSheetOpen] = useState(false);
  const [editing, setEditing] = useState<RecurringRuleRecord | null>(null);
  const [name, setName] = useState('');
  const [type, setType] = useState<TransactionType>('expense');
  const [amount, setAmount] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [note, setNote] = useState('');
  const [frequency, setFrequency] = useState<RecurringFrequency>('monthly');
  const [dayOfMonth, setDayOfMonth] = useState('1');
  const [dayOfWeek, setDayOfWeek] = useState('1');
  const [startDate, setStartDate] = useState(getTodayLocalDateStr());

  const catMap = new Map(categories.map((c) => [c.id, c]));
  const filteredCats = categories.filter((c) => c.type === type);

  const openNew = () => {
    setEditing(null);
    setName('');
    setType('expense');
    setAmount('');
    setCategoryId(categories.find((c) => c.type === 'expense')?.id ?? '');
    setNote('');
    setFrequency('monthly');
    setDayOfMonth(String(new Date().getDate()));
    setDayOfWeek(String(new Date().getDay()));
    setStartDate(getTodayLocalDateStr());
    setSheetOpen(true);
  };

  const openEdit = (r: RecurringRuleRecord) => {
    setEditing(r);
    setName(r.name);
    setType(r.type);
    setAmount(String(r.amount));
    setCategoryId(r.categoryId);
    setNote(r.note);
    setFrequency(r.frequency);
    setDayOfMonth(String(r.dayOfMonth ?? 1));
    setDayOfWeek(String(r.dayOfWeek ?? 1));
    setStartDate(r.startDate);
    setSheetOpen(true);
  };

  const handleSave = async () => {
    const numAmt = Number(amount);
    if (
      !name.trim() ||
      !Number.isFinite(numAmt) ||
      numAmt <= 0 ||
      !categoryId ||
      !/^\d{4}-\d{2}-\d{2}$/.test(startDate)
    ) {
      showToast('Check name, amount, category, and date', 'error');
      return;
    }

    const dom = Math.min(31, Math.max(1, Math.round(Number(dayOfMonth) || 1)));
    const dow = Math.min(6, Math.max(0, Math.round(Number(dayOfWeek) || 0)));

    await db.recurringRules.put({
      id: editing?.id ?? crypto.randomUUID(),
      name: name.trim(),
      type,
      amount: numAmt,
      currency: DEFAULT_CURRENCY,
      categoryId,
      note: note.trim(),
      frequency,
      dayOfMonth: frequency === 'monthly' ? dom : undefined,
      dayOfWeek: frequency === 'weekly' || frequency === 'biweekly' ? dow : undefined,
      startDate,
      lastAppliedDate: editing?.lastAppliedDate,
      enabled: editing?.enabled ?? true,
    });
    setSheetOpen(false);
    const res = await processRecurringRules();
    showToast(res.appliedCount > 0 ? `Auto-logged ${res.appliedCount} item(s)` : 'Saved');
  };

  const handleDelete = async (id: string) => {
    await db.recurringRules.delete(id);
    showToast('Rule removed');
    setSheetOpen(false);
  };

  return (
    <div className="set-card">
      <div className="set-head">
        <span className="set-title">Fixed Income & Expenses</span>
        <div className="set-actions">
          <button
            type="button"
            className="ico-btn"
            aria-label="Run due rules"
            onClick={async () => {
              const res = await processRecurringRules();
              showToast(res.appliedCount > 0 ? `Logged ${res.appliedCount}` : 'Up to date');
            }}
          >
            ▶
          </button>
          <button type="button" className="set-btn" onClick={openNew}>
            ＋ Add
          </button>
        </div>
      </div>

      {rules.map((r) => {
        const cat = catMap.get(r.categoryId);
        return (
          <div key={r.id} className="set-row">
            <div style={{ minWidth: 0 }}>
              <div className="set-label">
                {cat?.icon ?? '📦'} {r.name} <span className="badge">{r.frequency}</span>
              </div>
              <div className="set-sub">
                {r.type === 'income' ? '+' : '−'}
                {formatMoney(r.amount)} · {cat?.name ?? ''}
              </div>
            </div>
            <div className="set-actions">
              <button
                type="button"
                className={`toggle${r.enabled ? ' on' : ''}`}
                aria-label={`Toggle ${r.name}`}
                onClick={() => db.recurringRules.update(r.id, { enabled: !r.enabled })}
              />
              <button
                type="button"
                className="ico-btn"
                onClick={() => openEdit(r)}
                aria-label="Edit"
              >
                ✎
              </button>
            </div>
          </div>
        );
      })}

      {sheetOpen && (
        <div
          className="overlay"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSheetOpen(false);
          }}
        >
          <div className="sheet">
            <div className="shh" />
            <div className="sht">
              {editing ? 'Edit Fixed Income & Expenses' : 'New Fixed Income & Expenses'}
            </div>

            <div className="shf">
              <label htmlFor="rec-name">Name</label>
              <input
                id="rec-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Rent, Salary…"
              />
            </div>

            <div className="shrow">
              <div className="shf">
                <label htmlFor="rec-type">Type</label>
                <select
                  id="rec-type"
                  value={type}
                  onChange={(e) => {
                    const next = e.target.value as TransactionType;
                    setType(next);
                    setCategoryId(categories.find((c) => c.type === next)?.id ?? '');
                  }}
                >
                  <option value="expense">Expense</option>
                  <option value="income">Income</option>
                </select>
              </div>
              <div className="shf">
                <label htmlFor="rec-freq">Frequency</label>
                <select
                  id="rec-freq"
                  value={frequency}
                  onChange={(e) => setFrequency(e.target.value as RecurringFrequency)}
                >
                  <option value="monthly">Monthly</option>
                  <option value="weekly">Weekly</option>
                  <option value="biweekly">Biweekly</option>
                  <option value="yearly">Yearly</option>
                </select>
              </div>
            </div>

            <div className="shrow">
              <div className="shf">
                <label htmlFor="rec-amt">Amount (¥)</label>
                <input
                  id="rec-amt"
                  type="number"
                  inputMode="decimal"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                />
              </div>
              <div className="shf">
                <label htmlFor="rec-cat">Category</label>
                <select
                  id="rec-cat"
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                >
                  {filteredCats.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.icon} {c.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="shrow">
              {frequency === 'monthly' && (
                <div className="shf">
                  <label htmlFor="rec-dom">Day (1–31)</label>
                  <input
                    id="rec-dom"
                    type="number"
                    min={1}
                    max={31}
                    value={dayOfMonth}
                    onChange={(e) => setDayOfMonth(e.target.value)}
                  />
                </div>
              )}
              {(frequency === 'weekly' || frequency === 'biweekly') && (
                <div className="shf">
                  <label htmlFor="rec-dow">Weekday</label>
                  <select
                    id="rec-dow"
                    value={dayOfWeek}
                    onChange={(e) => setDayOfWeek(e.target.value)}
                  >
                    {WEEKDAYS.map((w, idx) => (
                      <option key={w} value={String(idx)}>
                        {w}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div className="shf">
                <label htmlFor="rec-start">Start</label>
                <input
                  id="rec-start"
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                />
              </div>
            </div>

            <div className="shf">
              <label htmlFor="rec-note">Note</label>
              <input
                id="rec-note"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Optional"
              />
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
