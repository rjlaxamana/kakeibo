import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '@/App';
import { db } from '@/db/database';
import { cancelScheduledBackupSnapshot } from '@/db/persistence';
import { getTodayLocalDateStr } from '@/lib/currencies';
import { resetTestDatabase } from '@/test/db-helper';

describe('App UI smoke test', () => {
  beforeEach(async () => {
    await resetTestDatabase();
    vi.stubGlobal(
      'matchMedia',
      vi.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    );
  });

  afterEach(() => {
    cancelScheduledBackupSnapshot();
  });

  it('renders Home, Analysis, and Settings tabs without an Accounts tab', async () => {
    render(<App />);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Log Expense/i })).toBeInTheDocument();
    });

    expect(screen.getByRole('tab', { name: /Home/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Analysis/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Settings/i })).toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: /Accounts/i })).not.toBeInTheDocument();
  });

  it('limits Home recent transactions to 5 and opens full-page Calendar view', async () => {
    const todayStr = getTodayLocalDateStr();
    const [y, m, d] = todayStr.split('-').map(Number);
    const distinctDay = d === 1 ? '02' : '01';
    const otherDay = `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${distinctDay}`;
    const entries = Array.from({ length: 7 }, (_, i) => {
      const idx = i + 1;
      const iso = `2026-12-24T10:0${idx}:00.000Z`;
      return {
        id: `tx-${idx}`,
        type: 'expense' as const,
        amount: idx * 100,
        currency: 'JPY',
        categoryId: 'necessities',
        note: `Item ${idx}`,
        date: idx === 1 ? otherDay : todayStr,
        createdAt: iso,
        updatedAt: iso,
      };
    });
    await db.transactions.bulkPut(entries);

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('Item 7')).toBeInTheDocument();
    });

    // Only the 5 most recent transactions appear on Home
    expect(screen.getByText('Item 7')).toBeInTheDocument();
    expect(screen.getByText('Item 6')).toBeInTheDocument();
    expect(screen.getByText('Item 5')).toBeInTheDocument();
    expect(screen.getByText('Item 4')).toBeInTheDocument();
    expect(screen.getByText('Item 3')).toBeInTheDocument();
    expect(screen.queryByText('Item 2')).not.toBeInTheDocument();
    expect(screen.queryByText('Item 1')).not.toBeInTheDocument();

    const showPastBtn = screen.getByRole('button', { name: /Show past transactions/i });
    fireEvent.click(showPastBtn);

    // Full-page calendar view hides bottom tab bar and shows Past Transactions header
    await waitFor(() => {
      expect(screen.getByText('Past Transactions')).toBeInTheDocument();
    });
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument();

    // Selecting the 1st of the month reveals Item 1
    const dayOneBtn = screen.getByRole('button', { name: new RegExp(`^${otherDay}`) });
    fireEvent.click(dayOneBtn);
    await waitFor(() => {
      expect(screen.getByText('Item 1')).toBeInTheDocument();
    });

    // Adding a transaction for the selected date from the calendar view
    fireEvent.click(screen.getByRole('button', { name: /Add transaction/i }));
    await waitFor(() => {
      expect(screen.getByText('Add Transaction')).toBeInTheDocument();
    });
    fireEvent.change(screen.getByLabelText(/Amount/i), { target: { value: '1450' } });
    fireEvent.change(screen.getByLabelText(/Note/i), { target: { value: 'Calendar lunch' } });
    fireEvent.click(screen.getByRole('button', { name: /Log Expense/i }));
    await waitFor(() => {
      expect(screen.getByText('Calendar lunch')).toBeInTheDocument();
    });

    // Back button returns to Home with tabs restored
    fireEvent.click(screen.getByRole('button', { name: /Back to Home/i }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Log Expense/i })).toBeInTheDocument();
    });
    expect(screen.getByRole('tablist')).toBeInTheDocument();
  });
});
