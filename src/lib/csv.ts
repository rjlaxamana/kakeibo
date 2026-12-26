import { db } from '@/db/database';
import { flushBackupSnapshot } from '@/db/persistence';
import { CATEGORY_COLOR_PALETTE } from '@/db/seed';
import type { CategoryRecord, TransactionRecord, TransactionType } from '@/db/types';
import { cancelPendingAiRefresh } from './ai-analysis';

export type CsvImportFormat = 'standard' | 'notion';

export interface CsvFormatSpec {
  id: CsvImportFormat;
  label: string;
  requiredHeaders: string[];
  optionalHeaders: string[];
  ignoredHeaders?: string[];
  exampleHeader: string;
  exampleRow: string;
}

export const CSV_FORMAT_SPECS: Record<CsvImportFormat, CsvFormatSpec> = {
  standard: {
    id: 'standard',
    label: 'Standard',
    requiredHeaders: ['date', 'type', 'amount', 'category'],
    optionalHeaders: ['note', 'currency', 'id', 'createdAt'],
    exampleHeader: 'date,type,amount,category,note',
    exampleRow: '2026-12-05,expense,1200,Eating Out,Ramen',
  },
  notion: {
    id: 'notion',
    label: 'Notion',
    requiredHeaders: ['Date', 'Amount', 'Category', 'Type'],
    optionalHeaders: ['Note', 'Currency'],
    ignoredHeaders: ['Name', 'Formula'],
    exampleHeader: 'Name,Amount,Category,Currency,Date,Formula,Note,Type',
    exampleRow: 'Eating Out — Ramen,1200,Eating Out,JPY,"December 5, 2026",1200,Ramen,expense',
  },
};

function escapeCsvCell(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export function exportTransactionsToCsv(
  transactions: TransactionRecord[],
  categories: CategoryRecord[],
): string {
  const catMap = new Map(categories.map((c) => [c.id, c]));
  const header = ['date', 'type', 'amount', 'category', 'note', 'currency', 'id', 'createdAt'];
  const sorted = [...transactions].sort((a, b) => b.date.localeCompare(a.date));

  const lines = [header.join(',')];
  for (const tx of sorted) {
    const catName = catMap.get(tx.categoryId)?.name ?? tx.categoryId;
    lines.push(
      [
        escapeCsvCell(tx.date),
        escapeCsvCell(tx.type),
        escapeCsvCell(String(tx.amount)),
        escapeCsvCell(catName),
        escapeCsvCell(tx.note ?? ''),
        escapeCsvCell(tx.currency),
        escapeCsvCell(tx.id),
        escapeCsvCell(tx.createdAt),
      ].join(','),
    );
  }
  return `\uFEFF${lines.join('\r\n')}`;
}

export function buildCsvTemplate(format: CsvImportFormat): string {
  const spec = CSV_FORMAT_SPECS[format];
  return `\uFEFF${spec.exampleHeader}\r\n${spec.exampleRow}\r\n`;
}

export async function shareOrDownloadCsv(csvContent: string, filename: string): Promise<boolean> {
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  if (typeof navigator !== 'undefined' && navigator.share && navigator.canShare) {
    try {
      const file = new File([blob], filename, { type: 'text/csv' });
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({
          title: '家計簿 Export',
          files: [file],
        });
        return true;
      }
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') return false;
    }
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}

function detectDelimiter(text: string): ',' | '\t' {
  const firstLine = text.split(/\r?\n/, 1)[0] ?? '';
  const tabCount = (firstLine.match(/\t/g) ?? []).length;
  const commaCount = (firstLine.match(/,/g) ?? []).length;
  return tabCount > commaCount ? '\t' : ',';
}

function parseCsvRows(text: string): string[][] {
  const clean = text.replace(/^\uFEFF/, '');
  const delimiter = detectDelimiter(clean);
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"' && cell.length === 0) {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(cell);
      cell = '';
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && clean[i + 1] === '\n') i++;
      row.push(cell);
      if (row.some((c) => c.trim().length > 0)) {
        rows.push(row);
      }
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    if (row.some((c) => c.trim().length > 0)) {
      rows.push(row);
    }
  }

  return rows;
}

function normalizeCsvDate(raw: string, format: CsvImportFormat): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const isoMatch = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:$|T|\s)/.exec(trimmed);
  if (isoMatch) {
    const y = Number(isoMatch[1]);
    const m = Number(isoMatch[2]);
    const d = Number(isoMatch[3]);
    const dt = new Date(y, m - 1, d);
    if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) {
      return null;
    }
    return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  }

  if (format === 'notion' && !/^\d+$/.test(trimmed)) {
    const parsed = new Date(trimmed);
    if (!Number.isNaN(parsed.getTime())) {
      const y = parsed.getFullYear();
      const m = String(parsed.getMonth() + 1).padStart(2, '0');
      const d = String(parsed.getDate()).padStart(2, '0');
      return `${y}-${m}-${d}`;
    }
  }

  return null;
}

export interface CsvParsePreview {
  format: CsvImportFormat;
  transactions: TransactionRecord[];
  newCategories: CategoryRecord[];
  discoveredCurrencies: string[];
  duplicateCount: number;
  errors: string[];
}

export function parseTransactionsFromCsv(
  csvText: string,
  existingCategories: CategoryRecord[],
  existingTransactionIds: Set<string>,
  format: CsvImportFormat = 'standard',
): CsvParsePreview {
  const rows = parseCsvRows(csvText);
  if (rows.length < 2) {
    return {
      format,
      transactions: [],
      newCategories: [],
      discoveredCurrencies: [],
      duplicateCount: 0,
      errors: ['CSV must include a header row and at least one data row.'],
    };
  }

  const headers = rows[0]!.map((h) => h.trim().toLowerCase());
  const colIdx = (names: string[]) => headers.findIndex((h) => names.includes(h));

  const idxDate = colIdx(['date']);
  const idxType = colIdx(['type']);
  const idxAmount = colIdx(['amount']);
  const idxCategory = colIdx(['category']);
  const idxNote = colIdx(['note', 'notes']);
  const idxCurrency = colIdx(['currency']);
  const idxId = format === 'standard' ? colIdx(['id']) : -1;
  const idxCreatedAt = format === 'standard' ? colIdx(['createdat', 'created_at']) : -1;

  const missingHeaders: string[] = [];
  if (idxDate === -1) missingHeaders.push(format === 'notion' ? 'Date' : 'date');
  if (idxType === -1) missingHeaders.push(format === 'notion' ? 'Type' : 'type');
  if (idxAmount === -1) missingHeaders.push(format === 'notion' ? 'Amount' : 'amount');
  if (idxCategory === -1) missingHeaders.push(format === 'notion' ? 'Category' : 'category');

  if (missingHeaders.length > 0) {
    return {
      format,
      transactions: [],
      newCategories: [],
      discoveredCurrencies: [],
      duplicateCount: 0,
      errors: [`Missing required header(s): ${missingHeaders.join(', ')}`],
    };
  }

  const catLookup = new Map<string, CategoryRecord>();
  for (const cat of existingCategories) {
    catLookup.set(`${cat.type}:${cat.id.toLowerCase()}`, cat);
    catLookup.set(`${cat.type}:${cat.name.toLowerCase()}`, cat);
  }

  const newCategories: CategoryRecord[] = [];
  const transactions: TransactionRecord[] = [];
  const discoveredCurrencies = new Set<string>();
  const errors: string[] = [];
  let duplicateCount = 0;

  for (let i = 1; i < rows.length; i++) {
    const r = rows[i]!;
    const rawDateInput = r[idxDate] ?? '';
    const rawDate = normalizeCsvDate(rawDateInput, format);
    const rawAmount = Number((r[idxAmount] ?? '').replace(/[,¥₱$€£\s]/g, ''));
    const rawType = (r[idxType] ?? '').trim().toLowerCase();
    const catText = (r[idxCategory] ?? '').trim();
    const rawCurrency = idxCurrency >= 0 ? (r[idxCurrency] ?? '').trim() : '';
    const currency = (rawCurrency || 'JPY').toUpperCase();
    const note = idxNote >= 0 ? (r[idxNote] ?? '').trim() : '';
    const id = idxId >= 0 && r[idxId]?.trim() ? r[idxId]!.trim() : crypto.randomUUID();
    const nowIso = new Date().toISOString();
    const createdAt =
      idxCreatedAt >= 0 && r[idxCreatedAt]?.trim() ? r[idxCreatedAt]!.trim() : nowIso;

    if (!rawDate) {
      errors.push(`Row ${i + 1}: invalid date "${rawDateInput}".`);
      continue;
    }
    if (rawType !== 'expense' && rawType !== 'income') {
      errors.push(`Row ${i + 1}: type must be "expense" or "income".`);
      continue;
    }
    if (!Number.isFinite(rawAmount) || rawAmount <= 0) {
      errors.push(`Row ${i + 1}: invalid amount.`);
      continue;
    }
    if (!catText) {
      errors.push(`Row ${i + 1}: missing category.`);
      continue;
    }

    const type: TransactionType = rawType;
    if (existingTransactionIds.has(id)) {
      duplicateCount++;
    }

    const key = `${type}:${catText.toLowerCase()}`;
    let cat = catLookup.get(key);
    if (!cat) {
      const slug =
        catText
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '') || crypto.randomUUID().slice(0, 8);
      const idPrefix = type === 'income' ? 'inc-' : '';
      const newCat: CategoryRecord = {
        id: `${idPrefix}${slug}-${crypto.randomUUID().slice(0, 4)}`,
        type,
        name: catText,
        icon: type === 'income' ? '💰' : '📦',
        color:
          CATEGORY_COLOR_PALETTE[
            (existingCategories.length + newCategories.length) % CATEGORY_COLOR_PALETTE.length
          ]!,
        sortOrder: existingCategories.length + newCategories.length + 1,
      };
      catLookup.set(key, newCat);
      newCategories.push(newCat);
      cat = newCat;
    }

    discoveredCurrencies.add(currency);
    transactions.push({
      id,
      type,
      amount: rawAmount,
      currency,
      categoryId: cat.id,
      note,
      date: rawDate,
      createdAt,
      updatedAt: nowIso,
    });
  }

  return {
    format,
    transactions,
    newCategories,
    discoveredCurrencies: Array.from(discoveredCurrencies),
    duplicateCount,
    errors,
  };
}

function txSignature(
  t: Pick<TransactionRecord, 'date' | 'type' | 'amount' | 'categoryId' | 'note'>,
): string {
  return `${t.date}|${t.type}|${t.amount}|${t.categoryId}|${t.note}`;
}

export async function applyCsvImport(
  preview: CsvParsePreview,
  mode: 'merge' | 'replace',
): Promise<{ imported: number; skippedDuplicates: number }> {
  const existing = await db.transactions.toArray();
  const existingIds = new Set(existing.map((t) => t.id));
  const existingSigs = new Set(existing.map(txSignature));

  const toSave =
    mode === 'replace'
      ? preview.transactions
      : preview.transactions.filter(
          (t) => !existingIds.has(t.id) && !existingSigs.has(txSignature(t)),
        );

  await db.transaction('rw', [db.transactions, db.categories, db.dailyAnalysis], async () => {
    if (preview.newCategories.length > 0) {
      await db.categories.bulkPut(preview.newCategories);
    }
    if (mode === 'replace') {
      await db.transactions.clear();
      await db.dailyAnalysis.clear();
      cancelPendingAiRefresh();
    }
    if (toSave.length > 0) {
      await db.transactions.bulkPut(toSave);
    }
  });

  await flushBackupSnapshot(db, true);

  return {
    imported: toSave.length,
    skippedDuplicates: mode === 'replace' ? 0 : preview.transactions.length - toSave.length,
  };
}
