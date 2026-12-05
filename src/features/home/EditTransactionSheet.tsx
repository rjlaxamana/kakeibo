import { useMemo, useState } from 'react';
import { db } from '@/db/database';
import type { CategoryRecord, TransactionRecord, TransactionType } from '@/db/types';
import { DEFAULT_CURRENCY, getTodayLocalDateStr } from '@/lib/currencies';
import { checkAndNotifyLimits } from '@/lib/limits';
import { showToast } from '@/lib/toast';

interface EditTransactionSheetProps {
  transaction: TransactionRecord;
  categories: CategoryRecord[];
  onClose: () => void;
}

const MONTH_FULL = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

function formatDateKey(y: number, m: number, d: number): string {
  return `${String(y).padStart(4, '0')}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export function EditTransactionSheet({
  transaction,
  categories,
  onClose,
}: EditTransactionSheetProps) {
  const [view, setView] = useState<'edit' | 'date'>('edit');
  const [type, setType] = useState<TransactionType>(transaction.type);
  const [amount, setAmount] = useState(String(transaction.amount));
  const [categoryId, setCategoryId] = useState(transaction.categoryId);
  const [note, setNote] = useState(transaction.note);
  const [date, setDate] = useState(transaction.date);
  const [saving, setSaving] = useState(false);

  const [initY, initM] = transaction.date.split('-').map(Number);
  const [calYear, setCalYear] = useState(initY || new Date().getFullYear());
  const [calMonth, setCalMonth] = useState((initM || new Date().getMonth() + 1) - 1);
  const [draftDate, setDraftDate] = useState(transaction.date);

  const filteredCategories = categories.filter((c) => c.type === type);
  const todayStr = getTodayLocalDateStr();

  const calendarCells = useMemo(() => {
    const firstDow = new Date(calYear, calMonth, 1).getDay();
    const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
    const prevMonthDays = new Date(calYear, calMonth, 0).getDate();
    const cells: Array<{ key: string; day: number; other: boolean }> = [];

    for (let i = firstDow - 1; i >= 0; i--) {
      const prevDate = new Date(calYear, calMonth - 1, prevMonthDays - i);
      cells.push({
        key: formatDateKey(prevDate.getFullYear(), prevDate.getMonth(), prevDate.getDate()),
        day: prevDate.getDate(),
        other: true,
      });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({
        key: formatDateKey(calYear, calMonth, d),
        day: d,
        other: false,
      });
    }
    while (cells.length % 7 !== 0) {
      const nextDay = cells.length - firstDow - daysInMonth + 1;
      const nextDate = new Date(calYear, calMonth + 1, nextDay);
      cells.push({
        key: formatDateKey(nextDate.getFullYear(), nextDate.getMonth(), nextDate.getDate()),
        day: nextDate.getDate(),
        other: true,
      });
    }
    return cells;
  }, [calYear, calMonth]);

  const openDateView = () => {
    const [y, m] = date.split('-').map(Number);
    if (y && m) {
      setCalYear(y);
      setCalMonth(m - 1);
    }
    setDraftDate(date);
    setView('date');
  };

  const shiftMonth = (delta: number) => {
    const next = new Date(calYear, calMonth + delta, 1);
    setCalYear(next.getFullYear());
    setCalMonth(next.getMonth());
  };

  const handleTypeChange = (nextType: TransactionType) => {
    setType(nextType);
    const matching = categories.filter((c) => c.type === nextType);
    if (!matching.some((c) => c.id === categoryId)) {
      setCategoryId(matching[0]?.id ?? '');
    }
  };

  const handleSave = async () => {
    const parsedAmount = Number(amount);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      showToast('Enter a valid amount', 'error');
      return;
    }
    if (!categoryId || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      showToast('Check category and date', 'error');
      return;
    }

    setSaving(true);
    try {
      await db.transactions.update(transaction.id, {
        type,
        amount: parsedAmount,
        currency: transaction.currency || DEFAULT_CURRENCY,
        categoryId,
        note: note.trim(),
        date,
        updatedAt: new Date().toISOString(),
      });
      showToast('Updated');
      if (type === 'expense') await checkAndNotifyLimits();
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    setSaving(true);
    try {
      await db.transactions.delete(transaction.id);
      showToast('Deleted');
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="overlay"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="sheet">
        <div className="shh" />

        {view === 'date' ? (
          <>
            <div className="sht">Edit Date</div>
            <div className="cnav">
              <button
                type="button"
                className="carr"
                onClick={() => shiftMonth(-1)}
                aria-label="Previous month"
              >
                ‹
              </button>
              <div className="cml">
                {MONTH_FULL[calMonth]} {calYear}
              </div>
              <button
                type="button"
                className="carr"
                onClick={() => shiftMonth(1)}
                aria-label="Next month"
              >
                ›
              </button>
            </div>

            <div className="cgrid">
              <div className="cdow">
                <span>Su</span>
                <span>Mo</span>
                <span>Tu</span>
                <span>We</span>
                <span>Th</span>
                <span>Fr</span>
                <span>Sa</span>
              </div>
              <div className="cdays">
                {calendarCells.map((cell) => {
                  const isSel = cell.key === draftDate;
                  const isToday = cell.key === todayStr;
                  return (
                    <button
                      key={cell.key}
                      type="button"
                      className={`cday${cell.other ? ' other' : ''}${isToday ? ' today' : ''}${isSel ? ' sel' : ''}`}
                      onClick={() => setDraftDate(cell.key)}
                    >
                      {cell.day}
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              type="button"
              className="shbtn"
              onClick={() => {
                setDate(draftDate);
                setView('edit');
              }}
            >
              Done
            </button>
            <button type="button" className="shgho" onClick={() => setView('edit')}>
              Back
            </button>
          </>
        ) : (
          <>
            <div className="sht">Edit Transaction</div>

            <div className="shf">
              <label htmlFor="et-type">Type</label>
              <select
                id="et-type"
                value={type}
                onChange={(e) => handleTypeChange(e.target.value as TransactionType)}
              >
                <option value="expense">Expense</option>
                <option value="income">Income</option>
              </select>
            </div>

            <div className="shf">
              <label htmlFor="et-amt">Amount (¥)</label>
              <input
                id="et-amt"
                type="number"
                inputMode="decimal"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
            </div>

            <div className="shf">
              <label htmlFor="et-cat">{type === 'income' ? 'Source' : 'Category'}</label>
              <select
                id="et-cat"
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
              >
                {filteredCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.icon} {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="shf">
              <label htmlFor="et-note">Note</label>
              <input
                id="et-note"
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Optional"
              />
            </div>

            <div className="shf">
              <label>Date</label>
              <button type="button" className="date-row-btn" onClick={openDateView}>
                <span>{date}</span>
                <span>›</span>
              </button>
            </div>

            <button type="button" className="shbtn" onClick={handleSave} disabled={saving}>
              Save Changes
            </button>
            <button type="button" className="shdan" onClick={handleDelete} disabled={saving}>
              Delete
            </button>
          </>
        )}
      </div>
    </div>
  );
}
