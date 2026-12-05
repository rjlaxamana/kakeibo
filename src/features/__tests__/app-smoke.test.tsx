import { render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '@/App';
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
});
