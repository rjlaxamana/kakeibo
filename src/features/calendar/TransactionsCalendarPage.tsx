import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/db/database';
import type { TransactionRecord } from '@/db/types';
import { EditTransactionSheet } from '@/features/home/EditTransactionSheet';
import { AddTransactionSheet } from './AddTransactionSheet';
import {
  buildMonthGrid,
  formatCalendarDayHeading,
  getMonthTotals,
  groupTransactionsByDate,
  MONTH_NAMES,
  parseDateKey,
} from '@/lib/calendar';
import { formatMoney, getTodayLocalDateStr } from '@/lib/currencies';

interface TransactionsCalendarPageProps {
  onBack: () => void;
}

export function TransactionsCalendarPage({ onBack }: TransactionsCalendarPageProps) {
  const todayStr = getTodayLocalDateStr();
  const parsedToday = parseDateKey(todayStr);

  const [calYear, setCalYear] = useState(parsedToday?.year ?? new Date().getFullYear());
  const [calMonth, setCalMonth] = useState(parsedToday?.monthIndex ?? new Date().getMonth());
  const [selectedDate, setSelectedDate] = useState(todayStr);
  const [editingTx, setEditingTx] = useState<TransactionRecord | null>(null);
  const [addingOpen, setAddingOpen] = useState(false);

  const categories = useLiveQuery(() => db.categories.orderBy('sortOrder').toArray(), [], []);
  const allTransactions = useLiveQuery(
    () => db.transactions.orderBy('date').reverse().toArray(),
    [],
    [],
  );

  const categoryMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  const byDate = useMemo(() => groupTransactionsByDate(allTransactions), [allTransactions]);
  const calendarCells = useMemo(() => buildMonthGrid(calYear, calMonth), [calYear, calMonth]);
  const monthTotals = useMemo(
    () => getMonthTotals(allTransactions, calYear, calMonth),
    [allTransactions, calYear, calMonth],
  );

  const selectedDaySummary = byDate.get(selectedDate);
  const selectedDayTransactions = selectedDaySummary?.transactions ?? [];

  const shiftMonth = (delta: number) => {
    const next = new Date(calYear, calMonth + delta, 1);
    setCalYear(next.getFullYear());
    setCalMonth(next.getMonth());
  };

  const handleSelectDay = (dateKey: string, isOtherMonth: boolean) => {
    setSelectedDate(dateKey);
    if (isOtherMonth) {
      const parsed = parseDateKey(dateKey);
      if (parsed) {
        setCalYear(parsed.year);
        setCalMonth(parsed.monthIndex);
      }
    }
  };

  const handleJumpToday = () => {
    const parsed = parseDateKey(todayStr);
    if (parsed) {
      setCalYear(parsed.year);
      setCalMonth(parsed.monthIndex);
    }
    setSelectedDate(todayStr);
  };

  return (
    <div className="cal-page">
      <div className="cal-head">
        <button type="button" className="ibtn" onClick={onBack} aria-label="Back to Home">
          ←
        </button>
        <div className="cal-title">Past Transactions</div>
        <button type="button" className="set-btn" onClick={handleJumpToday}>
          Today
        </button>
      </div>

      <div className="cal-card">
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
            {MONTH_NAMES[calMonth]} {calYear}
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

        <div className="cal-summary">
          <div className="cal-sum-item">
            <span className="cal-sum-label">Expense</span>
            <span className="cal-sum-val exp">−{formatMoney(monthTotals.expenseTotal)}</span>
          </div>
          <div className="cal-sum-item">
            <span className="cal-sum-label">Income</span>
            <span className="cal-sum-val inc">+{formatMoney(monthTotals.incomeTotal)}</span>
          </div>
          <div className="cal-sum-item">
            <span className="cal-sum-label">Net</span>
            <span className={`cal-sum-val ${monthTotals.net >= 0 ? 'pos' : 'neg'}`}>
              {monthTotals.net >= 0 ? '+' : ''}
              {formatMoney(monthTotals.net)}
            </span>
          </div>
        </div>

        <div className="cgrid" style={{ marginBottom: 0 }}>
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
              const summary = byDate.get(cell.key);
              const isSel = cell.key === selectedDate;
              const isToday = cell.key === todayStr;
              const txCount = summary?.transactions.length ?? 0;

              return (
                <button
                  key={cell.key}
                  type="button"
                  aria-label={`${cell.key}${txCount > 0 ? `, ${txCount} transaction${txCount === 1 ? '' : 's'}` : ''}`}
                  aria-pressed={isSel}
                  className={`cday cal-day${cell.other ? ' other' : ''}${isToday ? ' today' : ''}${isSel ? ' sel' : ''}`}
                  onClick={() => handleSelectDay(cell.key, cell.other)}
                >
                  <span className="cal-day-num">{cell.day}</span>
                  <span className="cal-dots" aria-hidden="true">
                    {summary?.hasExpense && <span className="cal-dot exp" />}
                    {summary?.hasIncome && <span className="cal-dot inc" />}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className="cal-day-head">
        <div>
          <div className="cal-day-title">{formatCalendarDayHeading(selectedDate)}</div>
          <div className="cal-day-sub">
            {selectedDayTransactions.length === 0
              ? 'No entries'
              : `${selectedDayTransactions.length} ${selectedDayTransactions.length === 1 ? 'entry' : 'entries'}`}
          </div>
        </div>
        <button
          type="button"
          className="cal-add-btn"
          aria-label={`Add transaction for ${selectedDate}`}
          onClick={() => setAddingOpen(true)}
        >
          +
        </button>
      </div>

      {selectedDaySummary &&
        (selectedDaySummary.expenseTotal > 0 || selectedDaySummary.incomeTotal > 0) && (
          <div className="cal-day-totals-row">
            {selectedDaySummary.expenseTotal > 0 && (
              <span className="cal-day-chip exp">
                −{formatMoney(selectedDaySummary.expenseTotal)}
              </span>
            )}
            {selectedDaySummary.incomeTotal > 0 && (
              <span className="cal-day-chip inc">
                +{formatMoney(selectedDaySummary.incomeTotal)}
              </span>
            )}
          </div>
        )}

      <div className="lw">
        {selectedDayTransactions.length === 0 ? (
          <div className="empty">
            <div className="ei">📅</div>
            <div className="et">No transactions on this day</div>
          </div>
        ) : (
          selectedDayTransactions.map((tx) => {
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
      </div>

      {addingOpen && (
        <AddTransactionSheet
          key={selectedDate}
          date={selectedDate}
          categories={categories}
          onClose={() => setAddingOpen(false)}
        />
      )}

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
