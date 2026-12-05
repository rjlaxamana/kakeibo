import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/db/database';
import {
  applyCsvImport,
  buildCsvTemplate,
  exportTransactionsToCsv,
  parseTransactionsFromCsv,
} from '@/lib/csv';
import { resetTestDatabase } from '@/test/db-helper';

describe('CSV export & import (Standard & Notion formats)', () => {
  beforeEach(async () => {
    await resetTestDatabase();
  });

  it('round-trips Standard CSV with commas, quotes, and Japanese characters', async () => {
    const categories = await db.categories.toArray();
    const now = new Date().toISOString();
    const txs = [
      {
        id: 'csv-tx-1',
        type: 'expense' as const,
        amount: 1200,
        currency: 'JPY',
        categoryId: 'eating-out',
        note: 'Ramen, "extra" egg 🍜',
        date: '2026-12-04',
        createdAt: now,
        updatedAt: now,
      },
    ];

    const csv = exportTransactionsToCsv(txs, categories);
    const preview = parseTransactionsFromCsv(csv, categories, new Set(), 'standard');

    expect(preview.errors).toHaveLength(0);
    expect(preview.transactions).toHaveLength(1);
    expect(preview.transactions[0]?.note).toBe('Ramen, "extra" egg 🍜');
    expect(preview.transactions[0]?.categoryId).toBe('eating-out');

    const res = await applyCsvImport(preview, 'merge');
    expect(res.imported).toBe(1);

    const res2 = await applyCsvImport(preview, 'merge');
    expect(res2.imported).toBe(0);
    expect(res2.skippedDuplicates).toBe(1);
  });

  it('imports Notion CSV exports with Name, Amount, Category, Currency, Date, Formula, Note, Type headers', () => {
    const notionCsv = [
      'Name,Amount,Category,Currency,Date,Formula,Note,Type',
      '"Eating Out — Ramen",1200,Eating Out,JPY,"December 5, 2026",1200,"Shoyu ramen",expense',
      '"Scholarship — MEXT",144000,Scholarship,JPY,2026/12/01,144000,"Monthly stipend",income',
    ].join('\n');

    const preview = parseTransactionsFromCsv(
      notionCsv,
      [
        {
          id: 'eating-out',
          type: 'expense',
          name: 'Eating Out',
          icon: '🍽️',
          color: '#000',
          sortOrder: 1,
        },
        {
          id: 'scholarship',
          type: 'income',
          name: 'Scholarship',
          icon: '🎓',
          color: '#000',
          sortOrder: 2,
        },
      ],
      new Set(),
      'notion',
    );

    expect(preview.errors).toHaveLength(0);
    expect(preview.transactions).toHaveLength(2);
    expect(preview.transactions[0]).toMatchObject({
      type: 'expense',
      amount: 1200,
      currency: 'JPY',
      categoryId: 'eating-out',
      note: 'Shoyu ramen',
      date: '2026-12-05',
    });
    expect(preview.transactions[1]).toMatchObject({
      type: 'income',
      amount: 144000,
      currency: 'JPY',
      categoryId: 'scholarship',
      note: 'Monthly stipend',
      date: '2026-12-01',
    });
  });

  it('reports missing required headers clearly for both formats', () => {
    const badCsv = 'date,amount\n2026-12-05,1000';
    const std = parseTransactionsFromCsv(badCsv, [], new Set(), 'standard');
    expect(std.transactions).toHaveLength(0);
    expect(std.errors[0]).toContain('type, category');

    const notion = parseTransactionsFromCsv(badCsv, [], new Set(), 'notion');
    expect(notion.transactions).toHaveLength(0);
    expect(notion.errors[0]).toContain('Type, Category');
  });

  it('builds valid downloadable CSV templates for both formats', async () => {
    const categories = await db.categories.toArray();
    for (const format of ['standard', 'notion'] as const) {
      const template = buildCsvTemplate(format);
      const preview = parseTransactionsFromCsv(template, categories, new Set(), format);
      expect(preview.errors).toHaveLength(0);
      expect(preview.transactions).toHaveLength(1);
      expect(preview.transactions[0]?.amount).toBe(1200);
    }
  });
});
