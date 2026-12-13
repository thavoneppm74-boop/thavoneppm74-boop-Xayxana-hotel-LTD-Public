import { useMemo, useState } from 'react';
import { BarChart3, Download, TrendingUp } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  formatMoney,
  getTodayISO,
  getTransactionCategoryLabel,
  type CurrencyCode,
  type Floor,
  type Transaction,
} from '../types/hotel';
import { DragScrollContainer } from './DragScrollContainer';

interface AnalyticsViewProps {
  transactions: Transaction[];
  floors: Floor[];
  currency: CurrencyCode;
}

type PeriodMode = 'daily' | 'monthly' | 'yearly';

const INCOME_COLORS = ['#0F766E', '#0D9488', '#14B8A6', '#0284C7', '#6366F1', '#D97706', '#059669'];
const EXPENSE_COLORS = ['#BE123C', '#E11D48', '#F43F5E', '#D97706', '#64748B', '#7C3AED', '#0F766E'];

const LAO_MONTHS = [
  'ມັງກອນ',
  'ກຸມພາ',
  'ມີນາ',
  'ເມສາ',
  'ພຶດສະພາ',
  'ມິຖຸນາ',
  'ກໍລະກົດ',
  'ສິງຫາ',
  'ກັນຍາ',
  'ຕຸລາ',
  'ພະຈິກ',
  'ທັນວາ',
];

function formatCompactAxis(val: number): string {
  const abs = Math.abs(val);
  if (abs >= 1000000) return `${(val / 1000000).toFixed(1)}M`;
  if (abs >= 1000) return `${Math.round(val / 1000)}k`;
  return String(val);
}

export function AnalyticsView({ transactions, floors, currency }: AnalyticsViewProps) {
  const today = getTodayISO();
  const [periodMode, setPeriodMode] = useState<PeriodMode>('daily');
  const [selectedMonth, setSelectedMonth] = useState(today.slice(0, 7)); // YYYY-MM
  const [selectedYear, setSelectedYear] = useState(today.slice(0, 4)); // YYYY

  const availableYears = useMemo(() => {
    const years = new Set<string>([today.slice(0, 4)]);
    for (const tx of transactions) {
      if (tx.date.length >= 4) years.add(tx.date.slice(0, 4));
    }
    return Array.from(years).sort((a, b) => b.localeCompare(a));
  }, [transactions, today]);

  // Filter transactions belonging to the selected scope
  const scopedTransactions = useMemo(() => {
    if (periodMode === 'daily') {
      return transactions.filter((tx) => tx.date.startsWith(selectedMonth));
    }
    if (periodMode === 'monthly') {
      return transactions.filter((tx) => tx.date.startsWith(selectedYear));
    }
    return transactions;
  }, [transactions, periodMode, selectedMonth, selectedYear]);

  const summary = useMemo(() => {
    let income = 0;
    let expense = 0;
    for (const tx of scopedTransactions) {
      if (tx.type === 'income') income += tx.amount;
      else expense += tx.amount;
    }
    const net = income - expense;
    const margin = income > 0 ? Math.round((net / income) * 100) : 0;
    return { income, expense, net, margin, count: scopedTransactions.length };
  }, [scopedTransactions]);

  // Period Series Data (Daily days in month | 12 Months in year | Multi-year)
  const periodSeries = useMemo(() => {
    if (periodMode === 'daily') {
      const [yStr, mStr] = selectedMonth.split('-');
      const y = Number(yStr) || 2026;
      const m = Number(mStr) || 1;
      const daysInMonth = new Date(y, m, 0).getDate();
      const rows = Array.from({ length: daysInMonth }, (_, idx) => {
        const dayStr = String(idx + 1).padStart(2, '0');
        const key = `${selectedMonth}-${dayStr}`;
        return {
          key,
          label: dayStr,
          fullLabel: key,
          income: 0,
          expense: 0,
          net: 0,
          count: 0,
        };
      });
      const map = new Map(rows.map((r) => [r.key, r]));
      for (const tx of scopedTransactions) {
        const row = map.get(tx.date);
        if (row) {
          if (tx.type === 'income') row.income += tx.amount;
          else row.expense += tx.amount;
          row.net = row.income - row.expense;
          row.count += 1;
        }
      }
      return rows;
    }

    if (periodMode === 'monthly') {
      const rows = LAO_MONTHS.map((mName, idx) => {
        const mNum = String(idx + 1).padStart(2, '0');
        const key = `${selectedYear}-${mNum}`;
        return {
          key,
          label: `ດ.${idx + 1}`,
          fullLabel: `${mName} ${selectedYear}`,
          income: 0,
          expense: 0,
          net: 0,
          count: 0,
        };
      });
      const map = new Map(rows.map((r) => [r.key, r]));
      for (const tx of scopedTransactions) {
        const row = map.get(tx.date.slice(0, 7));
        if (row) {
          if (tx.type === 'income') row.income += tx.amount;
          else row.expense += tx.amount;
          row.net = row.income - row.expense;
          row.count += 1;
        }
      }
      return rows;
    }

    // Yearly mode
    const yearMap = new Map<
      string,
      { key: string; label: string; fullLabel: string; income: number; expense: number; net: number; count: number }
    >();
    for (const yr of [...availableYears].sort()) {
      yearMap.set(yr, {
        key: yr,
        label: yr,
        fullLabel: `ປີ ${yr}`,
        income: 0,
        expense: 0,
        net: 0,
        count: 0,
      });
    }
    for (const tx of scopedTransactions) {
      const yr = tx.date.slice(0, 4);
      const row = yearMap.get(yr);
      if (row) {
        if (tx.type === 'income') row.income += tx.amount;
        else row.expense += tx.amount;
        row.net = row.income - row.expense;
        row.count += 1;
      }
    }
    return Array.from(yearMap.values()).sort((a, b) => a.key.localeCompare(b.key));
  }, [periodMode, selectedMonth, selectedYear, scopedTransactions, availableYears]);

  // Latest-first series for the summary breakdown table
  const tableSeries = useMemo(() => {
    if (periodMode === 'daily' && selectedMonth === today.slice(0, 7)) {
      const upToTodayOrActive = periodSeries.filter((r) => r.key <= today || r.count > 0).reverse();
      const futureEmpty = periodSeries.filter((r) => r.key > today && r.count === 0).reverse();
      return [...upToTodayOrActive, ...futureEmpty];
    }
    return [...periodSeries].reverse();
  }, [periodSeries, periodMode, selectedMonth, today]);

  // Category Breakdown (Income & Expense)
  const { incomeBreakdown, expenseBreakdown } = useMemo(() => {
    const incMap = new Map<string, number>();
    const expMap = new Map<string, number>();
    for (const tx of scopedTransactions) {
      const target = tx.type === 'income' ? incMap : expMap;
      const label = getTransactionCategoryLabel(tx);
      target.set(label, (target.get(label) ?? 0) + tx.amount);
    }
    const toList = (m: Map<string, number>, total: number) =>
      Array.from(m.entries())
        .map(([label, value]) => ({
          category: label,
          name: label,
          value,
          pct: total > 0 ? Math.round((value / total) * 100) : 0,
        }))
        .sort((a, b) => b.value - a.value);

    return {
      incomeBreakdown: toList(incMap, summary.income),
      expenseBreakdown: toList(expMap, summary.expense),
    };
  }, [scopedTransactions, summary.income, summary.expense]);

  // Floor Revenue vs Expense Breakdown
  const floorPerformance = useMemo(() => {
    const sorted = [...floors].sort((a, b) => a.floorNumber - b.floorNumber);
    const rows = [
      ...sorted.map((f) => ({
        floorNum: f.floorNumber,
        name: `ຊັ້ນ ${f.floorNumber}`,
        income: 0,
        expense: 0,
      })),
      { floorNum: 0, name: 'ທົ່ວໂຮງແຮມ', income: 0, expense: 0 },
    ];
    const map = new Map(rows.map((r) => [r.floorNum, r]));
    for (const tx of scopedTransactions) {
      const target = map.get(tx.floorNumber) ?? map.get(0);
      if (target) {
        if (tx.type === 'income') target.income += tx.amount;
        else target.expense += tx.amount;
      }
    }
    return rows.filter((r) => r.floorNum > 0 || r.income > 0 || r.expense > 0);
  }, [floors, scopedTransactions]);

  function handleExportSummaryCsv() {
    const header = ['ໄລຍະ', 'ລາຍຮັບ', 'ລາຍຈ່າຍ', 'ກຳໄລສຸດທິ', 'ຈຳນວນລາຍການ'];
    const rows = tableSeries.map((r) => [
      `"${r.fullLabel}"`,
      String(r.income),
      String(r.expense),
      String(r.net),
      String(r.count),
    ]);
    const csv = '\uFEFF' + [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `xayxana-hotel-ltd-summary-${periodMode}-${periodMode === 'daily' ? selectedMonth : selectedYear}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      {/* Header & Period Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">
            ສະຫຼຸບບັນຊີ ແລະ ກຣາຟວິເຄາະຂໍ້ມູນ
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            ວິເຄາະລາຍຮັບ, ລາຍຈ່າຍ ແລະ ກຳໄລສຸດທິ ແຍກຕາມລາຍວັນ, ລາຍເດືອນ ແລະ ລາຍປີ
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex items-center p-1 bg-slate-200/70 rounded-lg">
            {(
              [
                { key: 'daily', label: 'ລາຍວັນ' },
                { key: 'monthly', label: 'ລາຍເດືອນ' },
                { key: 'yearly', label: 'ລາຍປີ' },
              ] as const
            ).map((mode) => (
              <button
                key={mode.key}
                type="button"
                onClick={() => setPeriodMode(mode.key)}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  periodMode === mode.key
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {mode.label}
              </button>
            ))}
          </div>

          {periodMode === 'daily' && (
            <input
              type="month"
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white font-mono text-slate-800"
            />
          )}

          {periodMode === 'monthly' && (
            <select
              value={selectedYear}
              onChange={(e) => setSelectedYear(e.target.value)}
              className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white font-mono text-slate-800"
            >
              {availableYears.map((yr) => (
                <option key={yr} value={yr}>
                  ປີ {yr}
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={handleExportSummaryCsv}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-200 text-slate-700 text-xs font-medium rounded-lg hover:bg-slate-50 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>CSV</span>
          </button>
        </div>
      </div>

      {/* Period Summary KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-gradient-to-br from-emerald-50/90 via-white to-teal-50/75 border border-emerald-200/80 rounded-xl p-5 shadow-xs">
          <div className="text-xs font-medium text-emerald-900 mb-2">ລາຍຮັບລວມໃນໄລຍະ</div>
          <div className="text-xl font-semibold font-mono text-emerald-800 tabular-nums">
            {formatMoney(summary.income, currency)}
          </div>
        </div>
        <div className="bg-gradient-to-br from-rose-50/90 via-white to-orange-50/75 border border-rose-200/80 rounded-xl p-5 shadow-xs">
          <div className="text-xs font-medium text-rose-900 mb-2">ລາຍຈ່າຍລວມໃນໄລຍະ</div>
          <div className="text-xl font-semibold font-mono text-rose-800 tabular-nums">
            {formatMoney(summary.expense, currency)}
          </div>
        </div>
        <div className="bg-gradient-to-br from-sky-50/90 via-white to-indigo-50/75 border border-sky-200/80 rounded-xl p-5 shadow-xs">
          <div className="text-xs font-medium text-sky-900 mb-2">ກຳໄລສຸດທິ</div>
          <div
            className={`text-xl font-semibold font-mono tabular-nums ${
              summary.net >= 0 ? 'text-slate-900' : 'text-rose-700'
            }`}
          >
            {formatMoney(summary.net, currency)}
          </div>
        </div>
        <div className="bg-gradient-to-br from-violet-50/90 via-white to-fuchsia-50/70 border border-violet-200/80 rounded-xl p-5 shadow-xs">
          <div className="text-xs font-medium text-violet-900 mb-2">ອັດຕາກຳໄລ (Profit Margin)</div>
          <div className="text-xl font-semibold font-mono text-slate-900 tabular-nums">
            {summary.margin}% · {summary.count} ລາຍການ
          </div>
        </div>
      </div>

      {/* Main Trend Chart: Income vs Expense + Net Profit Line */}
      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-teal-700" />
            <h3 className="text-sm font-semibold text-slate-900">
              {periodMode === 'daily'
                ? `ກຣາຟສະຫຼຸບລາຍວັນ (ເດືອນ ${selectedMonth})`
                : periodMode === 'monthly'
                ? `ກຣາຟສະຫຼຸບ 12 ເດືອນ (ປີ ${selectedYear})`
                : 'ກຣາຟສະຫຼຸບປຽບທຽບລາຍປີ'}
            </h3>
          </div>
        </div>

        <div className="h-80 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={periodSeries} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fontSize: 11, fill: '#64748B' }}
                axisLine={{ stroke: '#E2E8F0' }}
                tickLine={false}
              />
              <YAxis
                tick={{ fontSize: 11, fill: '#64748B' }}
                axisLine={false}
                tickLine={false}
                width={70}
                tickFormatter={formatCompactAxis}
              />
              <Tooltip
                labelFormatter={(_label, payload) => {
                  const first = payload?.[0]?.payload as { fullLabel?: string } | undefined;
                  return first?.fullLabel ?? '';
                }}
                formatter={(value, name) => [
                  formatMoney(Number(Array.isArray(value) ? value[0] : value ?? 0), currency),
                  name === 'income' ? 'ລາຍຮັບ' : name === 'expense' ? 'ລາຍຈ່າຍ' : 'ກຳໄລສຸດທິ',
                ]}
                contentStyle={{
                  borderRadius: '8px',
                  border: '1px solid #E2E8F0',
                  fontSize: '12px',
                }}
              />
              <Legend
                formatter={(val) =>
                  val === 'income' ? 'ລາຍຮັບ' : val === 'expense' ? 'ລາຍຈ່າຍ' : 'ກຳໄລສຸດທິ'
                }
                wrapperStyle={{ fontSize: '12px' }}
              />
              <Bar dataKey="income" name="income" fill="#0F766E" radius={[4, 4, 0, 0]} maxBarSize={28} />
              <Bar dataKey="expense" name="expense" fill="#E11D48" radius={[4, 4, 0, 0]} maxBarSize={28} />
              <Line
                type="monotone"
                dataKey="net"
                name="net"
                stroke="#0F172A"
                strokeWidth={2}
                dot={{ r: 3, fill: '#0F172A' }}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Category Breakdown & Floor Revenue */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Income Categories Donut */}
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <h3 className="text-sm font-semibold text-slate-900 mb-3">ໂຄງສ້າງລາຍຮັບຕາມໝວດໝູ່</h3>
          {incomeBreakdown.length === 0 ? (
            <div className="py-16 text-center text-xs text-slate-500">ບໍ່ມີຂໍ້ມູນລາຍຮັບໃນໄລຍະນີ້</div>
          ) : (
            <>
              <div className="h-48 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={incomeBreakdown}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={48}
                      outerRadius={76}
                      paddingAngle={2}
                    >
                      {incomeBreakdown.map((entry, idx) => (
                        <Cell key={entry.category} fill={INCOME_COLORS[idx % INCOME_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(value) => formatMoney(Number(Array.isArray(value) ? value[0] : value ?? 0), currency)}
                      contentStyle={{ borderRadius: '8px', border: '1px solid #E2E8F0', fontSize: '12px' }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="space-y-2 mt-2 text-xs">
                {incomeBreakdown.map((item, idx) => (
                  <div key={item.category} className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-sm shrink-0"
                        style={{ backgroundColor: INCOME_COLORS[idx % INCOME_COLORS.length] }}
                      />
                      <span className="text-slate-700 truncate">{item.name}</span>
                    </div>
                    <span className="font-mono text-slate-900 tabular-nums shrink-0">
                      {formatMoney(item.value, currency)} ({item.pct}%)
                    </span>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>

        {/* Expense Categories Donut */}
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <h3 className="text-sm font-semibold text-slate-900 mb-3">ໂຄງສ້າງລາຍຈ່າຍຕາມໝວດໝູ່</h3>
          {expenseBreakdown.length === 0 ? (
            <div className="py-16 text-center text-xs text-slate-500">ບໍ່ມີຂໍ້ມູນລາຍຈ່າຍໃນໄລຍະນີ້</div>
          ) : (
            <>
              <div className="h-48 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={expenseBreakdown}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={48}
                      outerRadius={76}
                      paddingAngle={2}
                    >
                      {expenseBreakdown.map((entry, idx) => (
                        <Cell key={entry.category} fill={EXPENSE_COLORS[idx % EXPENSE_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(value) => formatMoney(Number(Array.isArray(value) ? value[0] : value ?? 0), currency)}
                      contentStyle={{ borderRadius: '8px', border: '1px solid #E2E8F0', fontSize: '12px' }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="space-y-2 mt-2 text-xs">
                {expenseBreakdown.map((item, idx) => (
                  <div key={item.category} className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-sm shrink-0"
                        style={{ backgroundColor: EXPENSE_COLORS[idx % EXPENSE_COLORS.length] }}
                      />
                      <span className="text-slate-700 truncate">{item.name}</span>
                    </div>
                    <span className="font-mono text-slate-900 tabular-nums shrink-0">
                      {formatMoney(item.value, currency)} ({item.pct}%)
                    </span>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>

        {/* Revenue & Expense by Floor */}
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center gap-2 mb-3">
            <BarChart3 className="w-4 h-4 text-slate-600" />
            <h3 className="text-sm font-semibold text-slate-900">ລາຍຮັບ-ລາຍຈ່າຍ ແຍກຕາມຊັ້ນ</h3>
          </div>
          {floorPerformance.length === 0 ? (
            <div className="py-16 text-center text-xs text-slate-500">ບໍ່ມີຂໍ້ມູນແຍກຊັ້ນ</div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={floorPerformance}
                  layout="vertical"
                  margin={{ top: 4, right: 12, left: 0, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" horizontal={false} />
                  <XAxis
                    type="number"
                    tick={{ fontSize: 10, fill: '#64748B' }}
                    tickFormatter={formatCompactAxis}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={64}
                    tick={{ fontSize: 11, fill: '#334155' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    formatter={(value, name) => [
                      formatMoney(Number(Array.isArray(value) ? value[0] : value ?? 0), currency),
                      name === 'income' ? 'ລາຍຮັບ' : 'ລາຍຈ່າຍ',
                    ]}
                    contentStyle={{ borderRadius: '8px', border: '1px solid #E2E8F0', fontSize: '12px' }}
                  />
                  <Bar dataKey="income" name="income" fill="#0F766E" radius={[0, 4, 4, 0]} barSize={12} />
                  <Bar dataKey="expense" name="expense" fill="#E11D48" radius={[0, 4, 4, 0]} barSize={12} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Period Summary Breakdown Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900">
            ຕາຕະລາງສະຫຼຸບຕົວເລກ ({periodMode === 'daily' ? 'ລາຍວັນ' : periodMode === 'monthly' ? 'ລາຍເດືອນ' : 'ລາຍປີ'})
          </h3>
          <span className="text-xs text-slate-500 tabular-nums">
            ສະແດງສະເພາະຊ່ວງເວລາທີ່ເລືອກ
          </span>
        </div>
        <DragScrollContainer className="max-h-96">
          <table className="w-full text-xs">
            <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="text-left px-4 py-3 font-medium">ຊ່ວງເວລາ</th>
                <th className="text-right px-4 py-3 font-medium">ຈຳນວນລາຍການ</th>
                <th className="text-right px-4 py-3 font-medium">ລາຍຮັບ</th>
                <th className="text-right px-4 py-3 font-medium">ລາຍຈ່າຍ</th>
                <th className="text-right px-4 py-3 font-medium">ກຳໄລສຸດທິ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {tableSeries.map((row) => (
                <tr key={row.key} className="hover:bg-slate-50/70">
                  <td className="px-4 py-2.5 font-medium text-slate-800 font-mono tabular-nums">
                    {row.fullLabel}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono text-slate-500 tabular-nums">
                    {row.count}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono text-emerald-700 tabular-nums">
                    {formatMoney(row.income, currency)}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono text-rose-700 tabular-nums">
                    {formatMoney(row.expense, currency)}
                  </td>
                  <td
                    className={`px-4 py-2.5 text-right font-mono font-semibold tabular-nums ${
                      row.net >= 0 ? 'text-slate-900' : 'text-rose-700'
                    }`}
                  >
                    {formatMoney(row.net, currency)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </DragScrollContainer>
      </div>
    </div>
  );
}
