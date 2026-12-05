# Changelog

All notable changes to this project will be documented in this file.
The format is based on Semantic Versioning.

## [v2.0.0] - 2026-12-05

### Added

- **Local-First PWA Architecture**: Rebuilt with React 19, TypeScript, Vite 8, Recharts, and `vite-plugin-pwa` for iOS Home Screen installation and offline persistence while preserving the `legacy/v1` minimalist UI.
- **Dexie.js (IndexedDB) Database**: Replaced `localStorage` caps and ongoing Notion sync with a structured local DB (`transactions`, `categories`, `recurringRules`, `limits`, `dailyAnalysis`, `settings`) with isolated DB naming for `/develop/`.
- **Category Management**: Add, edit (retroactively updates all history), and delete Expense & Income categories with one-emoji icon validation and cascade-delete confirmation.
- **Fixed Income & Expenses**: Recurring rule engine (`monthly`, `weekly`, `biweekly`, `yearly`) with duplicate-safe automatic logging.
- **Usage Limits & Notification Options**: Overall and per-category JPY budgets with configurable early-warning thresholds and granular notification toggles in Settings.
- **AI Analysis**: Powered by Google Gemini 4 Hydrogen (`gemini-4-hydrogen`) free tier via Cloudflare Worker (`kakeibo-ai` with `GEMINI_API_KEY` secret), running asynchronously across tab switches/app restarts and overwriting a single current analysis record.
- **Analysis Period Setting**: Configurable time range (`This Year`, `All Time`, or `Custom` month range) for Income vs Expense and Net Cash Flow charts, with comma-formatted currency tooltips and axis ticks.
- **Two-Format CSV Export, Import & Templates**: Export standard CSV, download **Standard** or **Notion** CSV templates, and import CSV/TSV exports with inline header guides and duplicate skipping.
- **CI/CD & Dual-Branch GitHub Pages**: Added GitHub Actions CI (`typecheck`, `lint`, `format:check`, `test`, `build`) and dual-URL deployment (`main` → `/kakeibo/`, `develop` → `/kakeibo/develop/`).

### Removed

- Removed the **Accounts** tab and live Notion / Cloudflare Worker sync (preserved on `legacy/v1` branch).
- Removed `SPECS.md` and legacy vanilla files (`kakeibo.html`, `kakeibo.js`, `analysis.js`, `kakeibo.css`).

## [v1.1.0] - 2026-06-01

### Added

- **Transaction Editing**: Completed Feature 2 from SPECS.md. Users can now click on recent transactions to edit or delete them.
- **Notion API Updates**: Added `nPatchTxAll` and `nArchiveTx` functions to synchronize transaction edits and deletions directly with the Notion Transactions DB.
- **Documentation**: Automatically generated `README.md` and `CHANGELOG.md` based on Agent-Spec Driven Development protocols.
