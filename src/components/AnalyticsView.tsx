import { useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  DashboardSummary,
  Product,
  Sale,
  SalesChartPoint,
  Shop,
  TopProductMetric,
} from '../types/dukaan';
import { api, type LowStockProductWithRestock } from '../lib/api';
import { formatCurrency } from '../lib/format';

interface AnalyticsViewProps {
  shop: Shop;
  refreshTrigger: number;
}

const PIE_COLORS = ['#2A484E', '#8FC9B7', '#D99B2B', '#548C86', '#9BB1B5'];

export function AnalyticsView({ shop, refreshTrigger }: AnalyticsViewProps) {
  const [days, setDays] = useState<1 | 7 | 30>(7);
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [chartData, setChartData] = useState<SalesChartPoint[]>([]);
  const [topProducts, setTopProducts] = useState<TopProductMetric[]>([]);
  const [lowStock, setLowStock] = useState<LowStockProductWithRestock[]>([]);
  const [sales, setSales] = useState<Sale[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      try {
        const [sum, chart, top, low, saleList, prodList] = await Promise.all([
          api.getDashboardSummary(days),
          api.getSalesChart(days),
          api.getTopProducts(days),
          api.getDashboardLowStock(),
          api.getSales(),
          api.getProducts(),
        ]);
        if (!active) return;
        setSummary(sum);
        setChartData(chart);
        setTopProducts(top);
        setLowStock(low);
        setSales(saleList);
        setProducts(prodList);
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [days, refreshTrigger]);

  // Sales breakdown by payment method from actual recorded sales
  const paymentMix = useMemo(() => {
    const cutoff = Date.now() - days * 86400000;
    const totals = new Map<string, number>();
    for (const s of sales) {
      if (new Date(s.created_at).getTime() < cutoff) continue;
      const label = s.payment_method === 'credit' ? 'Khata' : s.payment_method.toUpperCase();
      totals.set(label, (totals.get(label) || 0) + s.total_amount);
    }
    const grand = [...totals.values()].reduce((a, b) => a + b, 0) || 1;
    return [...totals.entries()].map(([name, value]) => ({
      name,
      value: Math.round(value * 100) / 100,
      pct: Math.round((value / grand) * 100),
    }));
  }, [sales, days]);

  // Inventory category distribution from actual products
  const inventoryMix = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of products) {
      map.set(p.category, (map.get(p.category) || 0) + 1);
    }
    const total = products.length || 1;
    return [...map.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([category, count]) => ({
        category,
        pct: Math.round((count / total) * 100),
      }));
  }, [products]);

  // Data-backed insights (computed strictly from verified DB queries)
  const insights = useMemo(() => {
    const list: string[] = [];
    if (topProducts[0]) {
      list.push(
        `${topProducts[0].name} is your top-selling product (${topProducts[0].quantity_sold} ${topProducts[0].unit} sold).`,
      );
    }
    if (lowStock[0]) {
      list.push(
        `${lowStock[0].name} is at ${lowStock[0].stock_quantity} ${lowStock[0].unit} (min ${lowStock[0].low_stock_threshold}).`,
      );
    }
    if (summary) {
      if (summary.pending_customers_count > 0) {
        list.push(
          `You have ${summary.pending_customers_count} customers with pending Khata balances totaling ${formatCurrency(summary.outstanding_khata, shop.currency)}.`,
        );
      }
      if (summary.total_expenses > 0) {
        list.push(
          `Recorded operating expenses for this period are ${formatCurrency(summary.total_expenses, shop.currency)}.`,
        );
      }
    }
    return list;
  }, [lowStock, shop.currency, summary, topProducts]);

  return (
    <div className="space-y-6">
      {/* Header & Timeframe */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-[#1A3338] dark:text-[#DDEFE3]">
            Analytics
          </h1>
          <p className="mt-1 text-sm text-[#546E74] dark:text-[#9EC4B2]">
            Authoritative metrics calculated directly from recorded database transactions
          </p>
        </div>

        <div className="flex items-center gap-1 self-start rounded-lg bg-[#E9F2EC] p-1 sm:self-auto dark:bg-[#233E44]">
          {([1, 7, 30] as const).map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => setDays(d)}
              className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                days === d
                  ? 'bg-[#2A484E] text-white'
                  : 'text-[#4F686E] hover:text-[#1A3338] dark:text-[#B4D1C2]'
              }`}
            >
              {d === 1 ? 'Today' : `Last ${d} days`}
            </button>
          ))}
        </div>
      </div>

      {/* 5 KPI Cards (Matches PDF Page 9) */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        {[
          {
            label: 'Revenue',
            value: summary ? formatCurrency(summary.period_sales, shop.currency) : '—',
            tag: 'Actual',
          },
          {
            label: 'Transactions',
            value: summary ? String(summary.period_transactions) : '—',
            tag: 'Actual',
          },
          {
            label: 'Cash / UPI collected',
            value: summary ? formatCurrency(summary.cash_collected, shop.currency) : '—',
            tag: 'Actual',
          },
          {
            label: 'Outstanding credit',
            value: summary ? formatCurrency(summary.outstanding_khata, shop.currency) : '—',
            tag: 'Actual',
          },
          {
            label: 'Est. gross profit',
            value:
              summary?.estimated_gross_profit !== null &&
              summary?.estimated_gross_profit !== undefined
                ? formatCurrency(summary.estimated_gross_profit, shop.currency)
                : 'No cost data',
            tag: 'Estimate',
          },
        ].map((card) => (
          <div
            key={card.label}
            className="rounded-xl border border-[#E6ECE9] bg-white p-4 dark:border-[#35565D] dark:bg-[#233E44]"
          >
            <div className="text-xs font-medium text-[#5A747A] dark:text-[#9EC4B2]">
              {card.label}
            </div>
            <div className="mt-1.5 font-mono-num text-xl font-bold text-[#1A3338] dark:text-[#DDEFE3]">
              {loading && !summary ? '...' : card.value}
            </div>
            <div className="mt-1 text-[11px] font-semibold text-[#6B858B] dark:text-[#8FB7A5]">
              {card.tag}
            </div>
          </div>
        ))}
      </div>

      {/* Charts Row */}
      <div className="grid gap-5 lg:grid-cols-12">
        <div className="rounded-2xl border border-[#E6ECE9] bg-white p-5 lg:col-span-8 dark:border-[#35565D] dark:bg-[#233E44]">
          <h2 className="text-base font-bold text-[#1A3338] dark:text-[#DDEFE3]">
            Revenue over time
          </h2>
          <p className="text-xs text-[#607A80] dark:text-[#9EC4B2]">
            Historical · from recorded sales
          </p>

          <div className="mt-4 h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E6ECE9" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#607A80' }} axisLine={false} tickLine={false} />
                <YAxis
                  tick={{ fontSize: 12, fill: '#607A80' }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => `₹${v >= 1000 ? `${(v / 1000).toFixed(0)}k` : v}`}
                />
                <Tooltip
                  formatter={(v) => [formatCurrency(Number(v ?? 0), shop.currency), 'Revenue']}
                />
                <Bar dataKey="revenue" fill="#366E6A" radius={[6, 6, 0, 0]} maxBarSize={44} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-2xl border border-[#E6ECE9] bg-white p-5 lg:col-span-4 dark:border-[#35565D] dark:bg-[#233E44]">
          <h2 className="text-base font-bold text-[#1A3338] dark:text-[#DDEFE3]">
            Sales by payment method
          </h2>
          <p className="text-xs text-[#607A80] dark:text-[#9EC4B2]">Share of revenue</p>

          {paymentMix.length === 0 ? (
            <p className="py-16 text-center text-xs text-[#607A80]">No sales in period.</p>
          ) : (
            <>
              <div className="mt-2 h-44 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={paymentMix}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={45}
                      outerRadius={68}
                      paddingAngle={2}
                    >
                      {paymentMix.map((entry, idx) => (
                        <Cell key={entry.name} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(v) => formatCurrency(Number(v ?? 0), shop.currency)}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="mt-2 space-y-1.5 text-xs">
                {paymentMix.map((entry, idx) => (
                  <div key={entry.name} className="flex items-center justify-between">
                    <span className="flex items-center gap-2 text-[#2A4247] dark:text-[#DDEFE3]">
                      <span
                        className="h-2.5 w-2.5 rounded-sm"
                        style={{ backgroundColor: PIE_COLORS[idx % PIE_COLORS.length] }}
                      />
                      {entry.name}
                    </span>
                    <span className="font-mono-num font-semibold text-[#1A3338] dark:text-[#DDEFE3]">
                      {entry.pct}% · {formatCurrency(entry.value, shop.currency)}
                    </span>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Bottom Grid: Top Products + Insights & Restock */}
      <div className="grid gap-5 lg:grid-cols-12">
        <div className="rounded-2xl border border-[#E6ECE9] bg-white p-5 lg:col-span-7 dark:border-[#35565D] dark:bg-[#233E44]">
          <h2 className="text-base font-bold text-[#1A3338] dark:text-[#DDEFE3]">
            Top-selling products
          </h2>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[#E6ECE9] text-xs font-semibold text-[#607A80] dark:border-[#35565D] dark:text-[#9EC4B2]">
                  <th className="pb-2 pr-3">Product</th>
                  <th className="pb-2 pr-3 text-right">Qty sold</th>
                  <th className="pb-2 text-right">Revenue</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF3F0] dark:divide-[#2F5057]">
                {topProducts.length === 0 ? (
                  <tr>
                    <td colSpan={3} className="py-8 text-center text-xs text-[#607A80]">
                      No sales recorded yet.
                    </td>
                  </tr>
                ) : (
                  topProducts.map((p) => (
                    <tr key={p.product_id}>
                      <td className="py-2.5 pr-3 font-semibold text-[#1A3338] dark:text-[#DDEFE3]">
                        {p.name}
                      </td>
                      <td className="py-2.5 pr-3 text-right font-mono-num text-xs">
                        {p.quantity_sold} {p.unit}
                      </td>
                      <td className="py-2.5 text-right font-mono-num text-xs font-bold text-[#1A3338] dark:text-[#DDEFE3]">
                        {formatCurrency(p.revenue, shop.currency)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="mt-6">
            <h3 className="text-sm font-bold text-[#1A3338] dark:text-[#DDEFE3]">
              Inventory distribution
            </h3>
            <div className="mt-2.5 flex h-3 w-full overflow-hidden rounded-full bg-[#E9F1EC]">
              {inventoryMix.map((seg, idx) => (
                <div
                  key={seg.category}
                  style={{
                    width: `${seg.pct}%`,
                    backgroundColor: PIE_COLORS[idx % PIE_COLORS.length],
                  }}
                />
              ))}
            </div>
            <div className="mt-2 flex flex-wrap gap-4 text-xs text-[#546E74] dark:text-[#B4D1C2]">
              {inventoryMix.map((seg) => (
                <span key={seg.category}>
                  {seg.category} <strong className="font-mono-num">{seg.pct}%</strong>
                </span>
              ))}
            </div>
          </div>
        </div>

        <div className="space-y-5 lg:col-span-5">
          {/* Business insights */}
          <div className="rounded-2xl border border-[#CBE5D6] bg-[#E3F3EA] p-5 dark:border-[#35565D] dark:bg-[#233E44]">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-[#1A3338] dark:text-[#DDEFE3]">
                Business insights
              </h2>
              <span className="text-[11px] font-semibold text-[#1E5C45] dark:text-[#BCE3D0]">
                From DB records
              </span>
            </div>
            <div className="mt-3 space-y-2.5">
              {insights.length === 0 ? (
                <p className="text-xs text-[#4F686E]">Record sales and expenses to see insights.</p>
              ) : (
                insights.map((line) => (
                  <div
                    key={line}
                    className="rounded-xl bg-white px-3.5 py-2.5 text-xs font-medium text-[#1A3338] dark:bg-[#1B3136] dark:text-[#DDEFE3]"
                  >
                    {line}
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Restock suggestions */}
          <div className="rounded-2xl border border-[#E6ECE9] bg-white p-5 dark:border-[#35565D] dark:bg-[#233E44]">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-[#1A3338] dark:text-[#DDEFE3]">
                Restock suggestions
              </h2>
              <span className="text-[11px] font-semibold text-[#A15C07] dark:text-[#F4C982]">
                Estimate
              </span>
            </div>
            <p className="mt-1 text-xs text-[#607A80] dark:text-[#9EC4B2]">
              Rule: min stock minus current, plus 7-day sales velocity.
            </p>

            <div className="mt-3 divide-y divide-[#EEF3F0] dark:divide-[#2F5057]">
              {lowStock.length === 0 ? (
                <p className="py-4 text-xs text-[#607A80]">All items above threshold.</p>
              ) : (
                lowStock.slice(0, 5).map((item) => (
                  <div key={item.id} className="flex items-center justify-between py-2.5">
                    <div>
                      <div className="text-xs font-semibold text-[#1A3338] dark:text-[#DDEFE3]">
                        {item.name}
                      </div>
                      <div className="text-[11px] text-[#607A80] dark:text-[#9EC4B2]">
                        Now {item.stock_quantity} {item.unit}
                      </div>
                    </div>
                    <span className="font-mono-num text-xs font-bold text-[#A15C07] dark:text-[#F4C982]">
                      Order ~{item.suggested_order_qty} {item.unit}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
