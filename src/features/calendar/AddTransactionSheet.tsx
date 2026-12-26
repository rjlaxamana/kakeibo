import { useState } from 'react';
import { BottomSheet } from '@/components/BottomSheet';
import { db } from '@/db/database';
import type { CategoryRecord, TransactionType } from '@/db/types';
import { formatCalendarDayHeading, parseDateKey } from '@/lib/calendar';
import { DEFAULT_CURRENCY, formatMoney } from '@/lib/currencies';
import { checkAndNotifyLimits } from '@/lib/limits';
import { showToast } from '@/lib/toast';

interface AddTransactionSheetProps {
  date: string;
  categories: CategoryRecord[];
  onClose: () => void;
}

export function AddTransactionSheet({ date, categories, onClose }: AddTransactionSheetProps) {
  const [type, setType] = useState<TransactionType>('expense');
  const [amount, setAmount] = useState('');
  const [categoryId, setCategoryId] = useState<string>(
    () => categories.find((c) => c.type === 'expense')?.id ?? '',
  );
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  const filteredCategories = categories.filter((c) => c.type === type);
  const activeCategoryId = filteredCategories.some((c) => c.id === categoryId)
    ? categoryId
    : (filteredCategories[0]?.id ?? '');

  const handleTypeChange = (nextType: TransactionType) => {
    setType(nextType);
    const matching = categories.filter((c) => c.type === nextType);
    if (!matching.some((c) => c.id === categoryId)) {
      setCategoryId(matching[0]?.id ?? '');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;

    const parsedAmount = Number(amount);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      showToast('Enter an amount', 'error');
      return;
    }
    if (!activeCategoryId) {
      showToast('Select a category', 'error');
      return;
    }
    if (!parseDateKey(date)) {
      showToast('Invalid date', 'error');
      return;
    }

    setSaving(true);
    try {
      const nowIso = new Date().toISOString();
      await db.transactions.add({
        id: crypto.randomUUID(),
        type,
        amount: parsedAmount,
        currency: DEFAULT_CURRENCY,
        categoryId: activeCategoryId,
        note: note.trim(),
        date,
        createdAt: nowIso,
        updatedAt: nowIso,
      });

      const cat = filteredCategories.find((c) => c.id === activeCategoryId);
      showToast(
        `${type === 'income' ? '+' : '−'}${formatMoney(parsedAmount)} · ${cat?.name ?? ''}`,
      );

      if (type === 'expense') {
        try {
          await checkAndNotifyLimits();
        } catch {
          // Non-blocking after transaction is saved
        }
      }
      onClose();
    } catch {
      showToast('Failed to save transaction', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <BottomSheet onClose={onClose}>
      <div className="sht">Add Transaction</div>
      <div className="set-sub" style={{ marginBottom: 12 }}>
        {formatCalendarDayHeading(date)}
      </div>

      <form onSubmit={handleSubmit}>
        <div className="shf">
          <label htmlFor="at-type">Type</label>
          <select
            id="at-type"
            value={type}
            onChange={(e) => handleTypeChange(e.target.value as TransactionType)}
          >
            <option value="expense">Expense</option>
            <option value="income">Income</option>
          </select>
        </div>

        <div className="shf">
          <label htmlFor="at-amt">Amount (¥)</label>
          <input
            id="at-amt"
            type="number"
            inputMode="decimal"
            step="any"
            placeholder="0"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
        </div>

        <div className="shf">
          <label htmlFor="at-cat">{type === 'income' ? 'Source' : 'Category'}</label>
          <select
            id="at-cat"
            value={activeCategoryId}
            disabled={filteredCategories.length === 0}
            onChange={(e) => setCategoryId(e.target.value)}
          >
            {filteredCategories.length === 0 ? (
              <option value="">No categories available</option>
            ) : (
              filteredCategories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.icon} {c.name}
                </option>
              ))
            )}
          </select>
        </div>

        <div className="shf">
          <label htmlFor="at-note">Note</label>
          <input
            id="at-note"
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Optional"
          />
        </div>

        <button type="submit" className="shbtn" disabled={saving}>
          {type === 'income' ? 'Log Income' : 'Log Expense'}
        </button>
        <button type="button" className="shgho" onClick={onClose} disabled={saving}>
          Cancel
        </button>
      </form>
    </BottomSheet>
  );
}
