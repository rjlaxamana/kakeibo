export const DEFAULT_CURRENCY = 'JPY';

export function formatMoney(amount: number, currency = DEFAULT_CURRENCY): string {
  const code = (currency || DEFAULT_CURRENCY).toUpperCase();
  if (code === 'JPY') {
    const sign = amount < 0 ? '-' : '';
    return `${sign}¥${Math.round(Math.abs(amount)).toLocaleString('en-US')}`;
  }
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: code,
      currencyDisplay: 'narrowSymbol',
    }).format(amount);
  } catch {
    return `${code} ${amount.toLocaleString('en-US')}`;
  }
}

export function getTodayLocalDateStr(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}
