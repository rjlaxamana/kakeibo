import type { TransactionRecord } from '@/db/types';

export interface CalendarCell {
  key: string; // YYYY-MM-DD
  day: number;
  other: boolean;
}

export interface DaySummary {
  transactions: TransactionRecord[];
  expenseTotal: number;
  incomeTotal: number;
  hasExpense: boolean;
  hasIncome: boolean;
}

export interface MonthTotals {
  expenseTotal: number;
  incomeTotal: number;
  net: number;
  count: number;
}

export const MONTH_NAMES = [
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

const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

export function formatDateKey(year: number, monthIndex: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function parseDateKey(
  dateStr: string,
): { year: number; monthIndex: number; day: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (!match) return null;
  const year = Number(match[1]);
  const monthIndex = Number(match[2]) - 1;
  const day = Number(match[3]);
  if (monthIndex < 0 || monthIndex > 11 || day < 1 || day > 31) return null;

  const check = new Date(0);
  check.setFullYear(year, monthIndex, day);
  if (check.getFullYear() !== year || check.getMonth() !== monthIndex || check.getDate() !== day) {
    return null;
  }

  return { year, monthIndex, day };
}

export function buildMonthGrid(year: number, monthIndex: number): CalendarCell[] {
  const firstDow = new Date(year, monthIndex, 1).getDay();
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const prevMonthDays = new Date(year, monthIndex, 0).getDate();
  const cells: CalendarCell[] = [];

  for (let i = firstDow - 1; i >= 0; i--) {
    const prevDate = new Date(year, monthIndex - 1, prevMonthDays - i);
    cells.push({
      key: formatDateKey(prevDate.getFullYear(), prevDate.getMonth(), prevDate.getDate()),
      day: prevDate.getDate(),
      other: true,
    });
  }

  for (let d = 1; d <= daysInMonth; d++) {
    cells.push({
      key: formatDateKey(year, monthIndex, d),
      day: d,
      other: false,
    });
  }

  while (cells.length % 7 !== 0) {
    const nextDay = cells.length - firstDow - daysInMonth + 1;
    const nextDate = new Date(year, monthIndex + 1, nextDay);
    cells.push({
      key: formatDateKey(nextDate.getFullYear(), nextDate.getMonth(), nextDate.getDate()),
      day: nextDate.getDate(),
      other: true,
    });
  }

  return cells;
}

export function groupTransactionsByDate(
  transactions: TransactionRecord[],
): Map<string, DaySummary> {
  const map = new Map<string, DaySummary>();

  for (const tx of transactions) {
    let entry = map.get(tx.date);
    if (!entry) {
      entry = {
        transactions: [],
        expenseTotal: 0,
        incomeTotal: 0,
        hasExpense: false,
        hasIncome: false,
      };
      map.set(tx.date, entry);
    }
    entry.transactions.push(tx);
    if (tx.type === 'income') {
      entry.incomeTotal += tx.amount;
      entry.hasIncome = true;
    } else {
      entry.expenseTotal += tx.amount;
      entry.hasExpense = true;
    }
  }

  for (const entry of map.values()) {
    entry.transactions.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  return map;
}

export function getMonthTotals(
  transactions: TransactionRecord[],
  year: number,
  monthIndex: number,
): MonthTotals {
  const prefix = `${String(year).padStart(4, '0')}-${String(monthIndex + 1).padStart(2, '0')}-`;
  let expenseTotal = 0;
  let incomeTotal = 0;
  let count = 0;

  for (const tx of transactions) {
    if (!tx.date.startsWith(prefix)) continue;
    count += 1;
    if (tx.type === 'income') {
      incomeTotal += tx.amount;
    } else {
      expenseTotal += tx.amount;
    }
  }

  return {
    expenseTotal,
    incomeTotal,
    net: incomeTotal - expenseTotal,
    count,
  };
}

export function formatCalendarDayHeading(dateStr: string): string {
  const parsed = parseDateKey(dateStr);
  if (!parsed) return dateStr;
  const dateObj = new Date(0);
  dateObj.setFullYear(parsed.year, parsed.monthIndex, parsed.day);
  const dow = WEEKDAY_SHORT[dateObj.getDay()] ?? '';
  const mon = MONTH_SHORT[parsed.monthIndex] ?? '';
  return `${dow}, ${mon} ${parsed.day}, ${parsed.year}`;
}
