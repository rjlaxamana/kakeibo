import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { db } from '@/db/database';
import type { AppSettings, CategoryRecord, TransactionRecord, TransactionType } from '@/db/types';
import { filterMonthsByChartRange } from '@/lib/chart-range';
import { formatMoney } from '@/lib/currencies';
import { DailyAiCard } from './DailyAiCard';

const MONTH_NAMES = [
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

function formatMonthLabel(ym: string): string {
  const [y, m] = ym.split('-');
  const idx = Number(m) - 1;
  return `${MONTH_NAMES[idx] ?? m} ${y}`;
}

function buildCategoryTotals(
  txs: TransactionRecord[],
  catMap: Map<string, CategoryRecord>,
): Array<{
  categoryId: string;
  name: string;
  icon: string;
  color: string;
  total: number;
  pct: number;
}> {
  let grandTotal = 0;
  const byCat = new Map<string, number>();

  for (const tx of txs) {
    if (tx.type !== 'expense') continue;
    grandTotal += tx.amount;
    byCat.set(tx.categoryId, (byCat.get(tx.categoryId) ?? 0) + tx.amount);
  }

  return Array.from(byCat.entries())
    .map(([categoryId, total]) => {
      const cat = catMap.get(categoryId);
      return {
        categoryId,
        name: cat?.name ?? 'Others',
        icon: cat?.icon ?? '📦',
        color: cat?.color ?? '#e8a0b4',
        total: Math.round(total),
        pct: grandTotal > 0 ? (total / grandTotal) * 100 : 0,
      };
    })
    .sort((a, b) => b.total - a.total);
}

const TOOLTIP_STYLE = {
  background: '#17171a',
  border: '1px solid #222228',
  borderRadius: 10,
  fontSize: 12,
  color: '#e4e4ea',
};

const TOOLTIP_ITEM_STYLE = {
  color: '#e4e4ea',
};

function NetCashFlowTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: ReadonlyArray<{ value?: number }>;
  label?: string | number;
}) {
  if (!active || !payload || payload.length === 0) return null;
  const val = Number(payload[0]?.value ?? 0);
  if (!Number.isFinite(val)) return null;
  const isPos = val >= 0;
  return (
    <div style={{ ...TOOLTIP_STYLE, padding: '8px 10px', whiteSpace: 'nowrap' }}>
      <div style={{ marginBottom: 4, fontWeight: 600 }}>{label}</div>
      <div style={{ color: isPos ? '#7ec8a0' : '#e07878', fontWeight: 700 }}>
        Net : {isPos ? '+' : ''}
        {formatMoney(val)}
      </div>
    </div>
  );
}

const formatTooltipValue = (value: number | string | readonly (number | string)[] | undefined) => {
  const raw = Array.isArray(value) ? value[0] : value;
  const num = Number(raw);
  return Number.isFinite(num) ? formatMoney(num) : String(raw ?? '');
};

const formatAxisTick = (value: number) => value.toLocaleString('en-US');

interface AnalysisTabProps {
  settings: AppSettings;
}

export function AnalysisTab({ settings }: AnalysisTabProps) {
  const [view, setView] = useState<'month' | 'category'>('month');
  const [selectedMonth, setSelectedMonth] = useState<string>('');
  const [catType, setCatType] = useState<TransactionType>('expense');
  const [selectedCatId, setSelectedCatId] = useState<string>('');

  const transactions = useLiveQuery(() => db.transactions.toArray(), [], []);
  const categories = useLiveQuery(() => db.categories.orderBy('sortOrder').toArray(), [], []);

  const months = useMemo(() => {
    const set = new Set(transactions.map((t) => t.date.slice(0, 7)));
    return Array.from(set).sort();
  }, [transactions]);

  const activeMonth = useMemo(() => {
    if (selectedMonth && months.includes(selectedMonth)) return selectedMonth;
    return months[months.length - 1] ?? '';
  }, [selectedMonth, months]);

  const catMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  const monthSummary = useMemo(() => {
    const monthTxs = transactions.filter((t) => activeMonth && t.date.startsWith(activeMonth));
    let expense = 0;
    let income = 0;
    for (const tx of monthTxs) {
      if (tx.type === 'expense') expense += tx.amount;
      else income += tx.amount;
    }
    const breakdown = buildCategoryTotals(monthTxs, catMap);
    return { expense, income, net: income - expense, breakdown };
  }, [transactions, activeMonth, catMap]);

  const allTimeBreakdown = useMemo(
    () => buildCategoryTotals(transactions, catMap),
    [transactions, catMap],
  );

  const chartMonths = useMemo(
    () => filterMonthsByChartRange(months, settings.chartRange),
    [months, settings.chartRange],
  );

  const monthlySeries = useMemo(() => {
    return chartMonths.map((ym) => {
      let income = 0;
      let expense = 0;
      for (const tx of transactions) {
        if (!tx.date.startsWith(ym)) continue;
        if (tx.type === 'income') income += tx.amount;
        else expense += tx.amount;
      }
      return {
        ym,
        month: formatMonthLabel(ym),
        income: Math.round(income),
        expense: Math.round(expense),
        net: Math.round(income - expense),
      };
    });
  }, [chartMonths, transactions]);

  const filteredCatsForType = useMemo(
    () => categories.filter((c) => c.type === catType),
    [categories, catType],
  );

  const activeCatId = useMemo(() => {
    if (selectedCatId && filteredCatsForType.some((c) => c.id === selectedCatId)) {
      return selectedCatId;
    }
    return filteredCatsForType[0]?.id ?? '';
  }, [selectedCatId, filteredCatsForType]);

  const categoryTrendSeries = useMemo(() => {
    return months.slice(-12).map((ym) => {
      let selected = 0;
      let others = 0;
      for (const tx of transactions) {
        if (tx.type !== catType || !tx.date.startsWith(ym)) continue;
        if (tx.categoryId === activeCatId) selected += tx.amount;
        else others += tx.amount;
      }
      return {
        month: formatMonthLabel(ym),
        selected: Math.round(selected),
        others: Math.round(others),
      };
    });
  }, [months, transactions, catType, activeCatId]);

  const selectedCatObj = catMap.get(activeCatId);

  return (
    <div>
      <div className="ph">
        <div className="pht">Analysis</div>
      </div>

      <DailyAiCard />

      {months.length === 0 ? (
        <div className="empty">
          <div className="ei">📊</div>
          <div className="et">No data</div>
        </div>
      ) : (
        <>
          <div className="av-tog">
            <button
              type="button"
              className={`av-btn${view === 'month' ? ' on' : ''}`}
              onClick={() => setView('month')}
            >
              By Month
            </button>
            <button
              type="button"
              className={`av-btn${view === 'category' ? ' on' : ''}`}
              onClick={() => setView('category')}
            >
              By Category
            </button>
          </div>

          {view === 'month' ? (
            <>
              <div className="mpick">
                {[...months].reverse().map((m) => (
                  <button
                    key={m}
                    type="button"
                    className={`mpill${m === activeMonth ? ' on' : ''}`}
                    onClick={() => setSelectedMonth(m)}
                  >
                    {formatMonthLabel(m)}
                  </button>
                ))}
              </div>

              <div className="asum">
                <div className="asumcard">
                  <div className="asuml">Total Expense</div>
                  <div className="asuma exp">{formatMoney(monthSummary.expense)}</div>
                </div>
                <div className="asumcard">
                  <div className="asuml">Total Income</div>
                  <div className="asuma inc">{formatMoney(monthSummary.income)}</div>
                </div>
                <div className="asumcard wide">
                  <div className="asuml">Net Cash Flow</div>
                  <div className={`asuma ${monthSummary.net >= 0 ? 'inc' : 'exp'}`}>
                    {monthSummary.net >= 0 ? '+' : ''}
                    {formatMoney(monthSummary.net)}
                  </div>
                </div>
              </div>

              {/* Expenses by Category Progress Bars */}
              <div className="achart-wrap">
                <div className="achart-title">Expenses by Category</div>
                <div className="aprog">
                  {monthSummary.breakdown.map((item) => (
                    <div key={item.categoryId} className="aprog-item">
                      <div className="aprog-head">
                        <div className="aprog-name">
                          <span>
                            {item.icon} {item.name}
                          </span>
                          <span className="aprog-pct">{Math.round(item.pct)}%</span>
                        </div>
                        <div className="aprog-amt">{formatMoney(item.total)}</div>
                      </div>
                      <div className="aprog-bar">
                        <div
                          className="aprog-fill"
                          style={{ width: `${item.pct}%`, background: item.color }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Chart 1: Income vs Expense */}
              <div className="achart-wrap">
                <div className="achart-title">Income vs Expense</div>
                <div className="achart-box">
                  {monthlySeries.length === 0 ? (
                    <div className="set-empty">No entries in selected period</div>
                  ) : (
                    <ResponsiveContainer width="100%" height={210}>
                      <BarChart data={monthlySeries}>
                        <CartesianGrid vertical={false} stroke="#222228" />
                        <XAxis
                          dataKey="month"
                          tick={{ fill: '#72728a', fontSize: 10 }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <YAxis
                          tick={{ fill: '#72728a', fontSize: 10 }}
                          tickFormatter={formatAxisTick}
                          axisLine={false}
                          tickLine={false}
                          width={54}
                        />
                        <Tooltip contentStyle={TOOLTIP_STYLE} formatter={formatTooltipValue} />
                        <Bar dataKey="income" name="Income" fill="#7ec8a0" radius={[4, 4, 0, 0]} />
                        <Bar
                          dataKey="expense"
                          name="Expense"
                          fill="#e07878"
                          radius={[4, 4, 0, 0]}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  )}
                </div>
              </div>

              {/* Chart 2: Net Cash Flow */}
              <div className="achart-wrap">
                <div className="achart-title">Net Cash Flow</div>
                <div className="achart-box">
                  {monthlySeries.length === 0 ? (
                    <div className="set-empty">No entries in selected period</div>
                  ) : (
                    <ResponsiveContainer width="100%" height={200}>
                      <ComposedChart data={monthlySeries}>
                        <CartesianGrid vertical={false} stroke="#222228" />
                        <XAxis
                          dataKey="month"
                          tick={{ fill: '#72728a', fontSize: 10 }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <YAxis
                          tick={{ fill: '#72728a', fontSize: 10 }}
                          tickFormatter={formatAxisTick}
                          axisLine={false}
                          tickLine={false}
                          width={54}
                        />
                        <ReferenceLine y={0} stroke="#38383f" />
                        <Tooltip content={<NetCashFlowTooltip />} />
                        <Bar dataKey="net" name="Net" radius={[4, 4, 0, 0]}>
                          {monthlySeries.map((entry) => (
                            <Cell key={entry.ym} fill={entry.net >= 0 ? '#7ec8a0' : '#e07878'} />
                          ))}
                        </Bar>
                        <Line
                          type="monotone"
                          dataKey="net"
                          tooltipType="none"
                          stroke="#e4e4ea"
                          strokeWidth={2}
                          dot={{ r: 3 }}
                        />
                      </ComposedChart>
                    </ResponsiveContainer>
                  )}
                </div>
              </div>

              {/* Chart 3: All-Time Expenses Pie */}
              {allTimeBreakdown.length > 0 && (
                <div className="achart-wrap">
                  <div className="achart-title">All-Time Expenses</div>
                  <div className="achart-box">
                    <ResponsiveContainer width="100%" height={210}>
                      <PieChart>
                        <Tooltip
                          contentStyle={TOOLTIP_STYLE}
                          itemStyle={TOOLTIP_ITEM_STYLE}
                          formatter={formatTooltipValue}
                        />
                        <Pie
                          data={allTimeBreakdown}
                          dataKey="total"
                          nameKey="name"
                          innerRadius={50}
                          outerRadius={82}
                          paddingAngle={2}
                        >
                          {allTimeBreakdown.map((entry) => (
                            <Cell key={entry.categoryId} fill={entry.color} />
                          ))}
                        </Pie>
                      </PieChart>
                    </ResponsiveContainer>
                    <div className="pie-legend">
                      {allTimeBreakdown.slice(0, 6).map((item) => (
                        <span key={item.categoryId} className="pie-tag">
                          {item.icon} {item.name} · {Math.round(item.pct)}%
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* Chart 4: Selected Month Expenses Pie */}
              {monthSummary.breakdown.length > 0 && (
                <div className="achart-wrap">
                  <div className="achart-title">{formatMonthLabel(activeMonth)}</div>
                  <div className="achart-box">
                    <ResponsiveContainer width="100%" height={210}>
                      <PieChart>
                        <Tooltip
                          contentStyle={TOOLTIP_STYLE}
                          itemStyle={TOOLTIP_ITEM_STYLE}
                          formatter={formatTooltipValue}
                        />
                        <Pie
                          data={monthSummary.breakdown}
                          dataKey="total"
                          nameKey="name"
                          innerRadius={50}
                          outerRadius={82}
                          paddingAngle={2}
                        >
                          {monthSummary.breakdown.map((entry) => (
                            <Cell key={entry.categoryId} fill={entry.color} />
                          ))}
                        </Pie>
                      </PieChart>
                    </ResponsiveContainer>
                    <div className="pie-legend">
                      {monthSummary.breakdown.slice(0, 6).map((item) => (
                        <span key={item.categoryId} className="pie-tag">
                          {item.icon} {item.name} · {Math.round(item.pct)}%
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </>
          ) : (
            <>
              <div className="acat-pick">
                <div className="acat-type-tog">
                  <button
                    type="button"
                    className={`acat-tbtn${catType === 'expense' ? ' on exp' : ''}`}
                    onClick={() => {
                      setCatType('expense');
                      setSelectedCatId('');
                    }}
                  >
                    Expense
                  </button>
                  <button
                    type="button"
                    className={`acat-tbtn${catType === 'income' ? ' on inc' : ''}`}
                    onClick={() => {
                      setCatType('income');
                      setSelectedCatId('');
                    }}
                  >
                    Income
                  </button>
                </div>

                <div className="acat-grid">
                  {filteredCatsForType.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      className={`acat-btn${c.id === activeCatId ? ' on' : ''}`}
                      onClick={() => setSelectedCatId(c.id)}
                    >
                      <span className="acat-bico">{c.icon}</span>
                      <span className="acat-bname">{c.name}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Chart 5: Stacked Category Comparison */}
              <div className="achart-wrap">
                <div className="achart-title">
                  {selectedCatObj?.icon} {selectedCatObj?.name ?? 'Category'} vs Others
                </div>
                <div className="achart-box">
                  <ResponsiveContainer width="100%" height={240}>
                    <BarChart data={categoryTrendSeries}>
                      <CartesianGrid vertical={false} stroke="#222228" />
                      <XAxis
                        dataKey="month"
                        tick={{ fill: '#72728a', fontSize: 10 }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <YAxis
                        tick={{ fill: '#72728a', fontSize: 10 }}
                        tickFormatter={formatAxisTick}
                        axisLine={false}
                        tickLine={false}
                        width={54}
                      />
                      <Tooltip
                        contentStyle={TOOLTIP_STYLE}
                        itemStyle={TOOLTIP_ITEM_STYLE}
                        formatter={formatTooltipValue}
                      />
                      <Bar
                        dataKey="selected"
                        name={selectedCatObj?.name ?? 'Selected'}
                        stackId="a"
                        fill={selectedCatObj?.color ?? '#e8a0b4'}
                      />
                      <Bar
                        dataKey="others"
                        name="Others"
                        stackId="a"
                        fill="#38383f"
                        radius={[4, 4, 0, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
