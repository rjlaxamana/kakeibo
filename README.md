# 家計簿 (kakeibo) v2.0

A local-first, iOS-installable PWA personal finance app built with React, TypeScript, Vite, Dexie.js (IndexedDB), Recharts, and Google Gemini Free Tier (`gemini-4-hydrogen`).

Designed to run 100% on free-tier infrastructure (\$0/month): hosted on GitHub Pages, stored locally on your device, with zero paid services.

## Live URLs (GitHub Pages)

- **Production (`main`)**: `https://rjlaxamana.github.io/kakeibo/`
- **Staging (`develop`)**: `https://rjlaxamana.github.io/kakeibo/develop/`

## Features

- **Local-First Database (IndexedDB)**: Instant, offline-capable logging for expenses and income in JPY (`¥`), automatically mirrored across local browser storage (`localStorage`, OPFS, and Cache Storage) for resilience across updates, with CSV export and CSV import.
- **Past Transactions Calendar**: Home shows the 5 most recent entries with a **Show past transactions →** full-page monthly calendar to inspect, add, edit, or delete transactions for any date.
- **Customizable Categories**: Add, edit (retroactively updates all history), and delete Expense & Income categories (with warning before removing category data).
- **Fixed Income & Expenses**: Configure recurring bills, rent, salary, or scholarships (monthly, weekly, biweekly, yearly) to auto-log on schedule.
- **Usage Limits & Notification Options**: Set overall (daily/weekly/monthly) and per-category spending limits with customizable warning thresholds and granular notification toggles in Settings.
- **Daily AI Spending Coach**: Powered by **Google Gemini 4 Hydrogen** (`gemini-4-hydrogen`) free tier via a hardened Cloudflare Worker (`kakeibo-ai`, 100 requests/day limit, strict origin check, server-side `GEMINI_API_KEY` secret, and supportive safety guardrails). Overwrites a single daily record each day (zero historical AI logs stored).
- **Analysis Tab**: Preserves all v1 **By Month** and **By Category** charts (KPI cards, category progress bars, income vs. expense, green/red net cash flow, all-time & monthly donuts, and category stacked bars).

## Data Backup

All data is stored locally on your device. Although Kakeibo automatically mirrors data across IndexedDB, `localStorage`, OPFS, and Cache Storage to survive updates and redeploys, browser/OS actions (such as deleting and re-adding the iOS Home Screen PWA, clearing Safari Website Data, or switching devices) can still wipe local storage.

**It is recommended to back up your data before each update** via **Settings → Data → Export CSV**.

## Installing on iPhone (Free, No App Store)

1. Open the deployed GitHub Pages URL in **iPhone Safari**.
2. Tap **Share** → **Add to Home Screen** → **Add**.
3. Launch **家計簿** from your Home Screen (runs full-screen, offline, and supports iOS local notifications on iOS 16.4+).

## Development & CI

```bash
npm install
npm run dev      # Start local dev server
npm run ci       # Typecheck, ESLint, Prettier, Vitest, and Vite build
```

> The original v1 vanilla HTML/JS + Notion-sync app is preserved on the `legacy/v1` branch.
