import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Mic,
  Plus,
  Search,
  UserPlus,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  DashboardSummary,
  Product,
  Profile,
  Sale,
  SalesChartPoint,
  Shop,
  TopProductMetric,
} from '../types/dukaan';
import type { NavSection } from './Layout';
import { api } from '../lib/api';
import { formatCurrency, formatTime, getInitials } from '../lib/format';

interface DashboardViewProps {
  shop: Shop;
  profile: Profile | null;
  isDemoMode: boolean;
  onNavigate: (section: NavSection, voicePrompt?: string) => void;
  refreshTrigger: number;
}

export function DashboardView({
  shop,
  profile,
  isDemoMode,
  onNavigate,
  refreshTrigger,
}: DashboardViewProps) {
  const [days, setDays] = useState<1 | 7 | 30>(7);
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [chartData, setChartData] = useState<SalesChartPoint[]>([]);
  const [topProducts, setTopProducts] = useState<TopProductMetric[]>([]);
  const [recentSales, setRecentSales] = useState<Sale[]>([]);
  const [lowStock, setLowStock] = useState<Product[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const [sum, chart, top, sales, low] = await Promise.all([
          api.getDashboardSummary(days),
          api.getSalesChart(days),
          api.getTopProducts(days),
          api.getSales(),
          api.getLowStockProducts(),
        ]);
        if (!active) return;
        setSummary(sum);
        setChartData(chart);
        setTopProducts(top);
        setRecentSales(sales.slice(0, 6));
        setLowStock(low.slice(0, 5));
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load dashboard.');
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [days, refreshTrigger]);

  const ownerFirstName = (profile?.full_name || 'Shopkeeper').split(' ')[0];
  const todayLabel = new Intl.DateTimeFormat('en-IN', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date());

  const maxTopQty = Math.max(1, ...topProducts.map((p) => p.quantity_sold));
  const filteredRecentSales = searchQuery.trim()
    ? recentSales.filter(
        (s) =>
          s.sale_number.toLowerCase().includes(searchQuery.toLowerCase()) ||
          (s.customer_name || 'walk-in').toLowerCase().includes(searchQuery.toLowerCase()),
      )
    : recentSales;

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-[#1A3338] sm:text-3xl dark:text-[#DDEFE3]">
            Good morning, {ownerFirstName}! नमस्ते
          </h1>
          <p className="mt-1 text-sm text-[#546E74] dark:text-[#9EC4B2]">
            {shop.shop_name} · {todayLabel}
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="relative flex-1 sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B858B]" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search sales or customer..."
              aria-label="Search recent transactions"
              className="w-full rounded-lg border border-[#DCE6E1] bg-white py-2 pl-9 pr-3 text-sm text-[#1A3338] focus:border-[#2A484E] focus:outline-none dark:border-[#35565D] dark:bg-[#233E44] dark:text-[#DDEFE3]"
            />
          </div>
          <button
            type="button"
            onClick={() => onNavigate('settings')}
            className="flex items-center gap-2 rounded-lg border border-[#DCE6E1] bg-white px-3 py-1.5 text-sm font-medium text-[#1A3338] hover:bg-[#F3F8F5] cursor-pointer dark:border-[#35565D] dark:bg-[#233E44] dark:text-[#DDEFE3]"
          >
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#2A484E] text-xs font-bold text-[#BCE3D0]">
              {getInitials(profile?.full_name || shop.shop_name)}
            </span>
            <span className="hidden sm:inline">{ownerFirstName}</span>
          </button>
        </div>
      </div>

      {/* Mode Notice */}
      {isDemoMode && (
        <div className="rounded-xl border border-[#CBE5D6] bg-[#EAF6EE] px-4 py-2.5 text-xs text-[#23524A] dark:border-[#365B62] dark:bg-[#233E44] dark:text-[#BCE3D0]">
          <strong>Demo Mode:</strong> Live backend logic &amp; demo seed records active. Connect
          your Supabase URL &amp; anon key in <code>.env</code> for persistent PostgreSQL storage.
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-[#F2C6C2] bg-[#FDECEB] px-4 py-3 text-sm text-[#A62B1E]"
        >
          {error}
        </div>
      )}

      {/* Voice Assistant Hero Banner (Matches PDF Page 1) */}
      <section className="rounded-2xl bg-[#2A484E] p-5 text-white sm:p-6">
        <div className="flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
          <div className="flex items-start gap-4">
            <button
              type="button"
              onClick={() => onNavigate('voice')}
              aria-label="Start Voice Assistant"
              className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-[#BCE3D0] text-[#1A3338] ring-8 ring-[#BCE3D0]/15 transition-transform hover:scale-105 cursor-pointer"
            >
              <Mic className="h-6 w-6" />
            </button>
            <div>
              <div className="text-xs font-semibold text-[#BCE3D0]">Voice Assistant</div>
              <h2 className="mt-0.5 text-lg font-bold text-white sm:text-xl">
                Bolkar try karo: “Aaj ki total sale batao”
              </h2>
              <div className="mt-3 flex flex-wrap gap-2">
                {[
                  '10 packet Maggi add karo',
                  'Ramesh ne 200 wapas diye',
                  'Chawal ka stock kitna hai?',
                ].map((sample) => (
                  <button
                    key={sample}
                    type="button"
                    onClick={() => onNavigate('voice', sample)}
                    className="rounded-lg bg-[#375C63] px-3 py-1.5 text-xs font-medium text-[#DDEFE3] transition-colors hover:bg-[#416C74] cursor-pointer"
                  >
                    “{sample}”
                  </button>
                ))}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('voice')}
            className="whitespace-nowrap shrink-0 rounded-lg bg-white px-4 py-2.5 text-sm font-semibold text-[#1A3338] transition-colors hover:bg-[#EAF5EE] cursor-pointer"
          >
            Open Voice Assistant
          </button>
        </div>
      </section>

      {/* KPI Cards Grid */}
      <section className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
        {[
          {
            label: "Today's Revenue",
            value: summary ? formatCurrency(summary.today_sales, shop.currency) : '—',
            sub: `${summary?.today_transactions ?? 0} sales today`,
            tone: 'default',
          },
          {
            label: `Transactions (${days}d)`,
            value: summary ? String(summary.period_transactions) : '—',
            sub: summary ? formatCurrency(summary.period_sales, shop.currency) + ' total' : '',
            tone: 'default',
          },
          {
            label: 'Cash & UPI Collected',
            value: summary ? formatCurrency(summary.cash_collected, shop.currency) : '—',
            sub:
              summary && summary.period_sales > 0
                ? `${Math.round((summary.cash_collected / summary.period_sales) * 100)}% of revenue`
                : 'Paid orders',
            tone: 'green',
          },
          {
            label: 'Outstanding Khata',
            value: summary ? formatCurrency(summary.outstanding_khata, shop.currency) : '—',
            sub: `${summary?.pending_customers_count ?? 0} customers pending`,
            tone: 'amber',
          },
          {
            label: 'Est. Gross Profit',
            value:
              summary?.estimated_gross_profit !== null &&
              summary?.estimated_gross_profit !== undefined
                ? formatCurrency(summary.estimated_gross_profit, shop.currency)
                : 'No cost data',
            sub:
              summary?.estimated_gross_profit && summary.period_sales > 0
                ? `Estimate · ~${Math.round((summary.estimated_gross_profit / summary.period_sales) * 100)}% margin`
                : 'From cost prices',
            tone: 'default',
          },
          {
            label: 'Low Stock Products',
            value: summary ? String(summary.low_stock_count) : '—',
            sub: `${summary?.out_of_stock_count ?? 0} out of stock`,
            tone: summary && summary.low_stock_count > 0 ? 'red' : 'default',
          },
        ].map((kpi) => (
          <div
            key={kpi.label}
            className="rounded-xl border border-[#E6ECE9] bg-white p-4 dark:border-[#35565D] dark:bg-[#233E44]"
          >
            <div className="text-xs font-medium text-[#5A747A] dark:text-[#9EC4B2]">
              {kpi.label}
            </div>
            <div
              className={`mt-2 font-mono-num text-xl font-bold ${
                kpi.tone === 'amber'
                  ? 'text-[#A15C07] dark:text-[#F4C982]'
                  : kpi.tone === 'red'
                    ? 'text-[#C23B2B] dark:text-[#F4A69D]'
                    : kpi.tone === 'green'
                      ? 'text-[#1E6B52] dark:text-[#BCE3D0]'
                      : 'text-[#1A3338] dark:text-[#DDEFE3]'
              }`}
            >
              {loading && !summary ? '...' : kpi.value}
            </div>
            <div className="mt-1 text-xs text-[#6B858B] dark:text-[#8FB7A5]">{kpi.sub}</div>
          </div>
        ))}
      </section>

      {/* Revenue Chart + Top-Selling Products */}
      <section className="grid gap-5 lg:grid-cols-12">
        <div className="rounded-2xl border border-[#E6ECE9] bg-white p-5 lg:col-span-8 dark:border-[#35565D] dark:bg-[#233E44]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-[#1A3338] dark:text-[#DDEFE3]">Revenue</h3>
              <p className="text-xs text-[#607A80] dark:text-[#9EC4B2]">
                {days === 1 ? 'Today' : `Last ${days} days`} · From recorded sales
              </p>
            </div>
            <div className="flex items-center gap-1 rounded-lg bg-[#EEF4F0] p-1 dark:bg-[#1A3035]">
              {([1, 7, 30] as const).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setDays(d)}
                  className={`rounded-md px-3 py-1 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    days === d
                      ? 'bg-[#2A484E] text-white'
                      : 'text-[#4F686E] hover:text-[#1A3338] dark:text-[#B4D1C2]'
                  }`}
                >
                  {d === 1 ? 'Today' : `${d} days`}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-4 h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="revGradient" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#366E6A" stopOpacity={0.28} />
                    <stop offset="100%" stopColor="#366E6A" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#E6ECE9" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#607A80' }} axisLine={false} tickLine={false} />
                <YAxis
                  tick={{ fontSize: 12, fill: '#607A80' }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => `₹${v >= 1000 ? `${(v / 1000).toFixed(0)}k` : v}`}
                />
                <Tooltip
                  formatter={(value) => [formatCurrency(Number(value ?? 0), shop.currency), 'Revenue']}
                  contentStyle={{
                    borderRadius: '10px',
                    border: '1px solid #DCE6E1',
                    fontSize: '12px',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="revenue"
                  stroke="#2A484E"
                  strokeWidth={2.5}
                  fill="url(#revGradient)"
                  dot={{ r: 3.5, fill: '#ffffff', stroke: '#2A484E', strokeWidth: 2 }}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Top-selling products */}
        <div className="rounded-2xl border border-[#E6ECE9] bg-white p-5 lg:col-span-4 dark:border-[#35565D] dark:bg-[#233E44]">
          <h3 className="text-base font-bold text-[#1A3338] dark:text-[#DDEFE3]">
            Top-selling products
          </h3>
          <p className="text-xs text-[#607A80] dark:text-[#9EC4B2]">
            Units sold · last {days} {days === 1 ? 'day' : 'days'}
          </p>

          <div className="mt-5 space-y-4">
            {topProducts.length === 0 ? (
              <p className="py-8 text-center text-sm text-[#607A80] dark:text-[#9EC4B2]">
                No sales recorded in this period yet.
              </p>
            ) : (
              topProducts.slice(0, 5).map((item) => {
                const pct = Math.max(8, Math.round((item.quantity_sold / maxTopQty) * 100));
                return (
                  <div key={item.product_id}>
                    <div className="flex items-center justify-between text-sm">
                      <span className="truncate font-medium text-[#1A3338] dark:text-[#DDEFE3]">
                        {item.name}
                      </span>
                      <span className="font-mono-num text-xs font-semibold text-[#4F686E] dark:text-[#BCE3D0]">
                        {item.quantity_sold} {item.unit}
                      </span>
                    </div>
                    <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[#E9F1EC] dark:bg-[#192D31]">
                      <div
                        className="h-full rounded-full bg-[#366E6A] dark:bg-[#BCE3D0]"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </section>

      {/* Quick Actions */}
      <section>
        <h3 className="text-sm font-bold text-[#1A3338] dark:text-[#DDEFE3]">Quick actions</h3>
        <div className="mt-2.5 flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={() => onNavigate('inventory')}
            className="inline-flex items-center gap-2 rounded-lg border border-[#DCE6E1] bg-white px-4 py-2 text-xs font-semibold text-[#1A3338] transition-colors hover:bg-[#EEF5F1] cursor-pointer dark:border-[#35565D] dark:bg-[#233E44] dark:text-[#DDEFE3]"
          >
            <Plus className="h-3.5 w-3.5" /> Add Product
          </button>
          <button
            type="button"
            onClick={() => onNavigate('sales')}
            className="inline-flex items-center gap-2 rounded-lg border border-[#DCE6E1] bg-white px-4 py-2 text-xs font-semibold text-[#1A3338] transition-colors hover:bg-[#EEF5F1] cursor-pointer dark:border-[#35565D] dark:bg-[#233E44] dark:text-[#DDEFE3]"
          >
            ₹ Record Sale
          </button>
          <button
            type="button"
            onClick={() => onNavigate('khata')}
            className="inline-flex items-center gap-2 rounded-lg border border-[#DCE6E1] bg-white px-4 py-2 text-xs font-semibold text-[#1A3338] transition-colors hover:bg-[#EEF5F1] cursor-pointer dark:border-[#35565D] dark:bg-[#233E44] dark:text-[#DDEFE3]"
          >
            <UserPlus className="h-3.5 w-3.5" /> Add Customer
          </button>
          <button
            type="button"
            onClick={() => onNavigate('khata')}
            className="inline-flex items-center gap-2 rounded-lg border border-[#DCE6E1] bg-white px-4 py-2 text-xs font-semibold text-[#1A3338] transition-colors hover:bg-[#EEF5F1] cursor-pointer dark:border-[#35565D] dark:bg-[#233E44] dark:text-[#DDEFE3]"
          >
            <BookOpen className="h-3.5 w-3.5" /> Add Khata Entry
          </button>
          <button
            type="button"
            onClick={() => onNavigate('voice')}
            className="inline-flex items-center gap-2 rounded-lg bg-[#2A484E] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#1E353A] cursor-pointer dark:bg-[#BCE3D0] dark:text-[#192D31]"
          >
            <Mic className="h-3.5 w-3.5" /> Open Voice Assistant
          </button>
        </div>
      </section>

      {/* Bottom 2-Column: Recent Transactions & Low-Stock Alerts */}
      <section className="grid gap-5 lg:grid-cols-12">
        <div className="rounded-2xl border border-[#E6ECE9] bg-white p-5 lg:col-span-8 dark:border-[#35565D] dark:bg-[#233E44]">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-[#1A3338] dark:text-[#DDEFE3]">
              Recent transactions
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('sales')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#366E6A] hover:underline cursor-pointer dark:text-[#BCE3D0]"
            >
              View all <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[#E6ECE9] text-xs font-semibold text-[#607A80] dark:border-[#35565D] dark:text-[#9EC4B2]">
                  <th className="pb-2.5 pr-3">ID</th>
                  <th className="pb-2.5 pr-3">Customer</th>
                  <th className="pb-2.5 pr-3">Time</th>
                  <th className="pb-2.5 pr-3 text-right">Amount</th>
                  <th className="pb-2.5 pr-3">Method</th>
                  <th className="pb-2.5 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF3F0] dark:divide-[#2F5057]">
                {filteredRecentSales.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-sm text-[#607A80]">
                      No transactions found.
                    </td>
                  </tr>
                ) : (
                  filteredRecentSales.map((sale) => (
                    <tr key={sale.id} className="hover:bg-[#F7FAF8] dark:hover:bg-[#29484F]">
                      <td className="py-3 pr-3 font-mono-num text-xs font-semibold text-[#1A3338] dark:text-[#DDEFE3]">
                        #{sale.sale_number}
                      </td>
                      <td className="py-3 pr-3 text-[#2A4247] dark:text-[#DDEFE3]">
                        {sale.customer_name || 'Walk-in'}
                      </td>
                      <td className="py-3 pr-3 text-xs text-[#607A80] dark:text-[#9EC4B2]">
                        {formatTime(sale.created_at)}
                      </td>
                      <td className="py-3 pr-3 text-right font-mono-num font-semibold text-[#1A3338] dark:text-[#DDEFE3]">
                        {formatCurrency(sale.total_amount, shop.currency)}
                      </td>
                      <td className="py-3 pr-3 text-xs capitalize text-[#4F686E] dark:text-[#B4D1C2]">
                        {sale.payment_method === 'credit' ? 'Khata' : sale.payment_method}
                      </td>
                      <td className="py-3 text-right">
                        <span
                          className={`text-xs font-semibold ${
                            sale.payment_status === 'paid'
                              ? 'text-[#1E7E5A] dark:text-[#8EE0B9]'
                              : sale.payment_status === 'partially_paid'
                                ? 'text-[#24608B] dark:text-[#93C8EB]'
                                : 'text-[#A15C07] dark:text-[#F4C982]'
                          }`}
                        >
                          {sale.payment_status === 'paid'
                            ? 'Paid'
                            : sale.payment_status === 'partially_paid'
                              ? 'Partial'
                              : 'Pending'}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Low-Stock Alerts */}
        <div className="flex flex-col justify-between rounded-2xl border border-[#E6ECE9] bg-white p-5 lg:col-span-4 dark:border-[#35565D] dark:bg-[#233E44]">
          <div>
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[#1A3338] dark:text-[#DDEFE3]">
                Low-stock alerts
              </h3>
              <span className="text-xs font-semibold text-[#A15C07] dark:text-[#F4C982]">
                {lowStock.length} items
              </span>
            </div>

            <div className="mt-4 divide-y divide-[#EEF3F0] dark:divide-[#2F5057]">
              {lowStock.length === 0 ? (
                <p className="py-8 text-center text-sm text-[#607A80]">
                  All inventory items are well-stocked.
                </p>
              ) : (
                lowStock.map((item) => {
                  const isOut = item.stock_quantity <= 0;
                  return (
                    <div key={item.id} className="flex items-center justify-between py-3">
                      <div>
                        <div className="text-sm font-semibold text-[#1A3338] dark:text-[#DDEFE3]">
                          {item.name}
                        </div>
                        <div className="text-xs text-[#607A80] dark:text-[#9EC4B2]">
                          Min {item.low_stock_threshold} {item.unit}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="font-mono-num text-sm font-bold text-[#1A3338] dark:text-[#DDEFE3]">
                          {item.stock_quantity} {item.unit}
                        </div>
                        <div
                          className={`inline-flex items-center gap-1 text-xs font-semibold ${
                            isOut
                              ? 'text-[#C23B2B] dark:text-[#F4A69D]'
                              : 'text-[#A15C07] dark:text-[#F4C982]'
                          }`}
                        >
                          <AlertTriangle className="h-3 w-3" />
                          {isOut ? 'Out' : 'Low'}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('inventory')}
            className="mt-4 w-full rounded-xl bg-[#E9F5EE] py-2.5 text-xs font-semibold text-[#1E5C45] transition-colors hover:bg-[#D7ECE0] cursor-pointer dark:bg-[#2E5259] dark:text-[#BCE3D0]"
          >
            Open inventory
          </button>
        </div>
      </section>
    </div>
  );
}
