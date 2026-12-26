import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { BottomSheet } from '@/components/BottomSheet';
import { db } from '@/db/database';
import { flushBackupSnapshot } from '@/db/persistence';
import { cancelPendingAiRefresh } from '@/lib/ai-analysis';
import {
  applyCsvImport,
  buildCsvTemplate,
  CSV_FORMAT_SPECS,
  exportTransactionsToCsv,
  parseTransactionsFromCsv,
  shareOrDownloadCsv,
  type CsvImportFormat,
  type CsvParsePreview,
} from '@/lib/csv';
import { getTodayLocalDateStr } from '@/lib/currencies';
import { showToast } from '@/lib/toast';

export function DataSection() {
  const transactions = useLiveQuery(() => db.transactions.toArray(), [], []);
  const categories = useLiveQuery(() => db.categories.toArray(), [], []);

  const [csvOpen, setCsvOpen] = useState(false);
  const [csvFormat, setCsvFormat] = useState<CsvImportFormat>('standard');
  const [rawCsvText, setRawCsvText] = useState<string>('');
  const [csvPreview, setCsvPreview] = useState<CsvParsePreview | null>(null);
  const [csvMode, setCsvMode] = useState<'merge' | 'replace'>('merge');
  const [importing, setImporting] = useState(false);
  const [clearOpen, setClearOpen] = useState(false);

  const spec = CSV_FORMAT_SPECS[csvFormat];

  const reparse = (text: string, format: CsvImportFormat) => {
    if (!text) {
      setCsvPreview(null);
      return;
    }
    const existingIds = new Set(transactions.map((t) => t.id));
    setCsvPreview(parseTransactionsFromCsv(text, categories, existingIds, format));
  };

  const handleExportCsv = async () => {
    const csv = exportTransactionsToCsv(transactions, categories);
    const shared = await shareOrDownloadCsv(csv, `kakeibo-export-${getTodayLocalDateStr()}.csv`);
    if (shared) showToast(`Exported ${transactions.length} rows`);
  };

  const handleDownloadTemplate = async () => {
    const csv = buildCsvTemplate(csvFormat);
    const shared = await shareOrDownloadCsv(csv, `kakeibo-template-${csvFormat}.csv`);
    if (shared) showToast('Template downloaded');
  };

  const handleCsvFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    e.target.value = '';
    setRawCsvText(text);
    reparse(text, csvFormat);
  };

  const handleFormatChange = (nextFormat: CsvImportFormat) => {
    setCsvFormat(nextFormat);
    reparse(rawCsvText, nextFormat);
  };

  const handleApplyCsv = async () => {
    if (importing || !csvPreview || csvPreview.transactions.length === 0) return;
    setImporting(true);
    try {
      const res = await applyCsvImport(csvPreview, csvMode);
      showToast(
        res.skippedDuplicates > 0
          ? `Imported ${res.imported} (${res.skippedDuplicates} skipped)`
          : `Imported ${res.imported} rows`,
      );
      setRawCsvText('');
      setCsvPreview(null);
      setCsvOpen(false);
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="set-card">
      <div className="set-head">
        <span className="set-title">Data</span>
      </div>

      <div className="grid2">
        <button type="button" className="shgho" style={{ marginTop: 0 }} onClick={handleExportCsv}>
          Export CSV
        </button>
        <button
          type="button"
          className="shgho"
          style={{ marginTop: 0 }}
          onClick={() => {
            setRawCsvText('');
            setCsvPreview(null);
            setCsvOpen(true);
          }}
        >
          Import CSV
        </button>
      </div>

      <button type="button" className="shdan" onClick={() => setClearOpen(true)}>
        Clear All Transactions
      </button>

      {csvOpen && (
        <BottomSheet onClose={() => setCsvOpen(false)}>
          <div className="sht">Import CSV</div>

          <div className="av-tog" style={{ margin: '0 0 12px' }}>
            <button
              type="button"
              className={`av-btn${csvFormat === 'standard' ? ' on' : ''}`}
              onClick={() => handleFormatChange('standard')}
            >
              Standard
            </button>
            <button
              type="button"
              className={`av-btn${csvFormat === 'notion' ? ' on' : ''}`}
              onClick={() => handleFormatChange('notion')}
            >
              Notion
            </button>
          </div>

          <div className="fmt-box">
            <div className="fmt-row">
              <span className="fmt-k">Required</span>
              <span className="fmt-v">{spec.requiredHeaders.join(', ')}</span>
            </div>
            <div className="fmt-row">
              <span className="fmt-k">Optional</span>
              <span className="fmt-v">{spec.optionalHeaders.join(', ')}</span>
            </div>
            {spec.ignoredHeaders && (
              <div className="fmt-row">
                <span className="fmt-k">Ignored</span>
                <span className="fmt-v">{spec.ignoredHeaders.join(', ')}</span>
              </div>
            )}
            <div className="fmt-ex">{spec.exampleRow}</div>
          </div>

          <button
            type="button"
            className="shgho"
            style={{ marginTop: 0, marginBottom: 12 }}
            onClick={handleDownloadTemplate}
          >
            Download Template
          </button>

          <div className="shf">
            <label htmlFor="csv-file">File</label>
            <input
              id="csv-file"
              type="file"
              accept=".csv,.tsv,text/csv,text/tab-separated-values"
              onChange={handleCsvFileSelect}
            />
          </div>

          <div className="av-tog" style={{ margin: '0 0 12px' }}>
            <button
              type="button"
              className={`av-btn${csvMode === 'merge' ? ' on' : ''}`}
              onClick={() => setCsvMode('merge')}
            >
              Merge
            </button>
            <button
              type="button"
              className={`av-btn${csvMode === 'replace' ? ' on' : ''}`}
              onClick={() => setCsvMode('replace')}
            >
              Replace
            </button>
          </div>

          {csvPreview && (
            <div style={{ marginBottom: 12 }}>
              <div className="set-sub">
                {csvPreview.transactions.length} rows · {csvPreview.newCategories.length} new
                categories
              </div>
              {csvPreview.errors.length > 0 && (
                <div className="del-warn" style={{ marginTop: 8, marginBottom: 0 }}>
                  {csvPreview.errors.slice(0, 3).join(' ')}
                </div>
              )}
            </div>
          )}

          <button
            type="button"
            className="shbtn"
            disabled={importing || !csvPreview || csvPreview.transactions.length === 0}
            onClick={handleApplyCsv}
          >
            {importing ? 'Importing…' : 'Import'}
          </button>
        </BottomSheet>
      )}

      {clearOpen && (
        <BottomSheet onClose={() => setClearOpen(false)}>
          <div className="sht">Clear {transactions.length} Entries?</div>
          <button
            type="button"
            className="shdan"
            onClick={async () => {
              await db.transactions.clear();
              await db.dailyAnalysis.clear();
              await flushBackupSnapshot(db, true);
              cancelPendingAiRefresh();
              showToast('Cleared');
              setClearOpen(false);
            }}
          >
            Delete All
          </button>
          <button type="button" className="shgho" onClick={() => setClearOpen(false)}>
            Cancel
          </button>
        </BottomSheet>
      )}
    </div>
  );
}
