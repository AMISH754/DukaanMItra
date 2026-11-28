import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Minus, Plus, Search, Trash2 } from 'lucide-react';
import type {
  CustomerKhataSummary,
  PaymentMethod,
  PaymentStatus,
  Product,
  Sale,
  Shop,
} from '../types/dukaan';
import { api } from '../lib/api';
import { formatCurrency, formatDateTime } from '../lib/format';

interface SalesViewProps {
  shop: Shop;
  onDataMutated: () => void;
  refreshTrigger: number;
}

interface CartLine {
  product: Product;
  quantity: number;
}

export function SalesView({ shop, onDataMutated, refreshTrigger }: SalesViewProps) {
  const [sales, setSales] = useState<Sale[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [customers, setCustomers] = useState<CustomerKhataSummary[]>([]);
  const [selectedSaleId, setSelectedSaleId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Filters
  const [search, setSearch] = useState('');
  const [methodFilter, setMethodFilter] = useState<'all' | PaymentMethod>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | PaymentStatus>('all');

  // Record sale POS form
  const [selectedProductId, setSelectedProductId] = useState('');
  const [itemQty, setItemQty] = useState(1);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [discount, setDiscount] = useState('0');
  const [customerId, setCustomerId] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatus>('paid');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [saleList, prodList, custList] = await Promise.all([
        api.getSales(),
        api.getProducts(),
        api.getCustomers(),
      ]);
      setSales(saleList);
      setProducts(prodList);
      setCustomers(custList);
      setSelectedSaleId((prev) => prev || saleList[0]?.id || null);
      const firstInStock = prodList.find((p) => p.stock_quantity > 0) || prodList[0];
      if (firstInStock && !selectedProductId) {
        setSelectedProductId(firstInStock.id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load sales.');
    } finally {
      setLoading(false);
    }
  }, [selectedProductId]);

  useEffect(() => {
    loadData();
  }, [loadData, refreshTrigger]);

  const filteredSales = useMemo(() => {
    return sales.filter((s) => {
      if (methodFilter !== 'all' && s.payment_method !== methodFilter) return false;
      if (statusFilter !== 'all' && s.payment_status !== statusFilter) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const matchId = s.sale_number.toLowerCase().includes(q);
        const matchCust = (s.customer_name || 'walk-in').toLowerCase().includes(q);
        if (!matchId && !matchCust) return false;
      }
      return true;
    });
  }, [sales, methodFilter, statusFilter, search]);

  const kpis = useMemo(() => {
    const totalRevenue = filteredSales.reduce((acc, s) => acc + s.total_amount, 0);
    const cashUpi = filteredSales
      .filter((s) => s.payment_method !== 'credit')
      .reduce((acc, s) => acc + s.total_amount, 0);
    const creditSales = filteredSales
      .filter((s) => s.payment_method === 'credit' || s.payment_status === 'unpaid')
      .reduce((acc, s) => acc + s.total_amount, 0);
    return { totalRevenue, count: filteredSales.length, cashUpi, creditSales };
  }, [filteredSales]);

  const selectedSale =
    filteredSales.find((s) => s.id === selectedSaleId) || filteredSales[0] || null;

  const handleAddToCart = () => {
    setError(null);
    const prod = products.find((p) => p.id === selectedProductId);
    if (!prod) return;
    if (itemQty <= 0) return;

    setCart((prev) => {
      const existing = prev.find((c) => c.product.id === prod.id);
      const nextQty = (existing ? existing.quantity : 0) + itemQty;
      if (nextQty > prod.stock_quantity) {
        setError(
          `Only ${prod.stock_quantity} ${prod.unit} of ${prod.name} available in stock.`,
        );
        return prev;
      }
      if (existing) {
        return prev.map((c) => (c.product.id === prod.id ? { ...c, quantity: nextQty } : c));
      }
      return [...prev, { product: prod, quantity: itemQty }];
    });
    setItemQty(1);
  };

  const cartGross = useMemo(
    () => cart.reduce((acc, line) => acc + line.product.selling_price * line.quantity, 0),
    [cart],
  );
  const discountNum = Math.max(0, Number(discount) || 0);
  const finalTotal = Math.max(0, Math.round((cartGross - discountNum) * 100) / 100);

  const handleRecordSale = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    if (cart.length === 0) {
      setError('Add at least one product before recording a sale.');
      return;
    }
    if (paymentMethod === 'credit' && !customerId) {
      setError('Please select a customer for a Credit (Khata) sale.');
      return;
    }
    if (discountNum > cartGross) {
      setError('Discount cannot exceed subtotal.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.createSale({
        customer_id: customerId || null,
        items: cart.map((c) => ({ product_id: c.product.id, quantity: c.quantity })),
        discount: discountNum,
        payment_method: paymentMethod,
        payment_status: paymentMethod === 'credit' ? 'unpaid' : paymentStatus,
        notes: notes.trim(),
      });

      setCart([]);
      setDiscount('0');
      setNotes('');
      setSelectedSaleId(res.sale.id);
      setSuccessMsg(
        `Sale #${res.sale.sale_number} recorded (${formatCurrency(res.sale.total_amount, shop.currency)}). Stock updated atomically.`,
      );
      await loadData();
      onDataMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to record sale.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight text-[#1A3338] dark:text-[#DDEFE3]">
          Sales
        </h1>
        <p className="mt-1 text-sm text-[#546E74] dark:text-[#9EC4B2]">
          Record sales with server-side price calculation and atomic stock deduction
        </p>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-xl border border-[#E6ECE9] bg-white p-4 dark:border-[#35565D] dark:bg-[#233E44]">
          <div className="text-xs font-medium text-[#5A747A] dark:text-[#9EC4B2]">Total Revenue</div>
          <div className="mt-1.5 font-mono-num text-2xl font-bold text-[#1A3338] dark:text-[#DDEFE3]">
            {formatCurrency(kpis.totalRevenue, shop.currency)}
          </div>
        </div>
        <div className="rounded-xl border border-[#E6ECE9] bg-white p-4 dark:border-[#35565D] dark:bg-[#233E44]">
          <div className="text-xs font-medium text-[#5A747A] dark:text-[#9EC4B2]">Transactions</div>
          <div className="mt-1.5 font-mono-num text-2xl font-bold text-[#1A3338] dark:text-[#DDEFE3]">
            {kpis.count}
          </div>
        </div>
        <div className="rounded-xl border border-[#E6ECE9] bg-white p-4 dark:border-[#35565D] dark:bg-[#233E44]">
          <div className="text-xs font-medium text-[#5A747A] dark:text-[#9EC4B2]">Cash / UPI Sales</div>
          <div className="mt-1.5 font-mono-num text-2xl font-bold text-[#1E7E5A] dark:text-[#8EE0B9]">
            {formatCurrency(kpis.cashUpi, shop.currency)}
          </div>
        </div>
        <div className="rounded-xl border border-[#E6ECE9] bg-white p-4 dark:border-[#35565D] dark:bg-[#233E44]">
          <div className="text-xs font-medium text-[#5A747A] dark:text-[#9EC4B2]">Credit Sales</div>
          <div className="mt-1.5 font-mono-num text-2xl font-bold text-[#A15C07] dark:text-[#F4C982]">
            {formatCurrency(kpis.creditSales, shop.currency)}
          </div>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-[#F2C6C2] bg-[#FDECEB] px-4 py-3 text-sm text-[#A62B1E]"
        >
          {error}
        </div>
      )}

      {successMsg && (
        <div className="rounded-xl border border-[#BCE3D0] bg-[#E9F5EE] px-4 py-3 text-sm text-[#1E5C45]">
          {successMsg}
        </div>
      )}

      {/* Main Split (Matches PDF Page 8) */}
      <div className="grid gap-5 lg:grid-cols-12">
        {/* Left Sales History + Detail */}
        <section className="rounded-2xl border border-[#E6ECE9] bg-white p-5 lg:col-span-7 dark:border-[#35565D] dark:bg-[#233E44]">
          <h2 className="text-base font-bold text-[#1A3338] dark:text-[#DDEFE3]">Sales history</h2>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[180px]">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B858B]" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search ID or customer..."
                aria-label="Search sales"
                className="w-full rounded-lg border border-[#DCE6E1] bg-white py-2 pl-9 pr-3 text-xs text-[#1A3338] dark:border-[#35565D] dark:bg-[#1B3136] dark:text-[#DDEFE3]"
              />
            </div>

            <select
              aria-label="Filter by payment method"
              value={methodFilter}
              onChange={(e) => setMethodFilter(e.target.value as 'all' | PaymentMethod)}
              className="rounded-lg border border-[#DCE6E1] bg-white px-2.5 py-2 text-xs text-[#1A3338] dark:border-[#35565D] dark:bg-[#1B3136] dark:text-[#DDEFE3]"
            >
              <option value="all">All methods</option>
              <option value="cash">Cash</option>
              <option value="UPI">UPI</option>
              <option value="card">Card</option>
              <option value="credit">Khata (Credit)</option>
              <option value="other">Other</option>
            </select>

            <select
              aria-label="Filter by payment status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | PaymentStatus)}
              className="rounded-lg border border-[#DCE6E1] bg-white px-2.5 py-2 text-xs text-[#1A3338] dark:border-[#35565D] dark:bg-[#1B3136] dark:text-[#DDEFE3]"
            >
              <option value="all">All status</option>
              <option value="paid">Paid</option>
              <option value="partially_paid">Partial</option>
              <option value="unpaid">Pending</option>
            </select>
          </div>

          <div className="mt-4 max-h-80 overflow-y-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[#E6ECE9] text-xs font-semibold text-[#607A80] dark:border-[#35565D] dark:text-[#9EC4B2]">
                  <th className="pb-2 pr-3">Sale</th>
                  <th className="pb-2 pr-3">Customer</th>
                  <th className="pb-2 pr-3 text-right">Items</th>
                  <th className="pb-2 pr-3 text-right">Total</th>
                  <th className="pb-2 pr-3">Method</th>
                  <th className="pb-2 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF3F0] dark:divide-[#2F5057]">
                {loading ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-xs text-[#607A80]">
                      Loading sales...
                    </td>
                  </tr>
                ) : filteredSales.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-xs text-[#607A80]">
                      No sales recorded yet.
                    </td>
                  </tr>
                ) : (
                  filteredSales.map((s) => {
                    const isSelected = selectedSale?.id === s.id;
                    return (
                      <tr
                        key={s.id}
                        className={
                          isSelected
                            ? 'bg-[#EAF5EE] dark:bg-[#2F535A]'
                            : 'hover:bg-[#F7FAF8] dark:hover:bg-[#29484F]'
                        }
                      >
                        <td className="py-2.5 pr-3">
                          <button
                            type="button"
                            onClick={() => setSelectedSaleId(s.id)}
                            className="text-left cursor-pointer"
                          >
                            <div className="font-mono-num text-xs font-bold text-[#1A3338] dark:text-[#DDEFE3]">
                              #{s.sale_number}
                            </div>
                            <div className="text-[11px] text-[#607A80] dark:text-[#9EC4B2]">
                              {formatDateTime(s.created_at)}
                            </div>
                          </button>
                        </td>
                        <td className="py-2.5 pr-3 text-xs text-[#2A4247] dark:text-[#DDEFE3]">
                          {s.customer_name || 'Walk-in'}
                        </td>
                        <td className="py-2.5 pr-3 text-right font-mono-num text-xs">
                          {s.items.length}
                        </td>
                        <td className="py-2.5 pr-3 text-right font-mono-num text-xs font-bold text-[#1A3338] dark:text-[#DDEFE3]">
                          {formatCurrency(s.total_amount, shop.currency)}
                        </td>
                        <td className="py-2.5 pr-3 text-xs capitalize text-[#546E74] dark:text-[#B4D1C2]">
                          {s.payment_method === 'credit' ? 'Khata' : s.payment_method}
                        </td>
                        <td className="py-2.5 text-right">
                          <span
                            className={`text-xs font-semibold ${
                              s.payment_status === 'paid'
                                ? 'text-[#1E7E5A] dark:text-[#8EE0B9]'
                                : s.payment_status === 'partially_paid'
                                  ? 'text-[#24608B] dark:text-[#93C8EB]'
                                  : 'text-[#A15C07] dark:text-[#F4C982]'
                            }`}
                          >
                            {s.payment_status === 'paid'
                              ? 'Paid'
                              : s.payment_status === 'partially_paid'
                                ? 'Partial'
                                : 'Pending'}
                          </span>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Selected Sale Detail Receipt */}
          {selectedSale && (
            <div className="mt-5 border-t border-[#E6ECE9] pt-4 dark:border-[#35565D]">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-[11px] font-semibold text-[#607A80] dark:text-[#9EC4B2]">
                    Sale Detail · #{selectedSale.sale_number}
                  </div>
                  <div className="mt-0.5 text-sm font-bold text-[#1A3338] dark:text-[#DDEFE3]">
                    {selectedSale.customer_name || 'Walk-in'} ·{' '}
                    {formatDateTime(selectedSale.created_at)}
                  </div>
                </div>
                <span className="text-xs font-semibold text-[#A15C07] dark:text-[#F4C982]">
                  {selectedSale.payment_status} ·{' '}
                  {selectedSale.payment_method === 'credit' ? 'Khata' : selectedSale.payment_method}
                </span>
              </div>

              <div className="mt-3 space-y-2 border-t border-[#EEF3F0] pt-3 text-xs dark:border-[#2F5057]">
                {selectedSale.items.map((item) => (
                  <div key={item.id} className="flex items-center justify-between">
                    <span className="text-[#2A4247] dark:text-[#DDEFE3]">
                      {item.product_name_snapshot} × {item.quantity}
                    </span>
                    <span className="font-mono-num font-semibold text-[#1A3338] dark:text-[#DDEFE3]">
                      {formatCurrency(item.subtotal, shop.currency)}
                    </span>
                  </div>
                ))}
                <div className="flex items-center justify-between text-[#607A80]">
                  <span>Discount</span>
                  <span className="font-mono-num">
                    {selectedSale.discount > 0
                      ? `-${formatCurrency(selectedSale.discount, shop.currency)}`
                      : '—'}
                  </span>
                </div>
                <div className="flex items-center justify-between border-t border-[#EEF3F0] pt-2 text-sm font-bold text-[#1A3338] dark:border-[#2F5057] dark:text-[#DDEFE3]">
                  <span>Final amount</span>
                  <span className="font-mono-num">
                    {formatCurrency(selectedSale.total_amount, shop.currency)}
                  </span>
                </div>
              </div>
            </div>
          )}
        </section>

        {/* Right Record Sale Panel */}
        <section className="rounded-2xl border border-[#E6ECE9] bg-white p-5 lg:col-span-5 dark:border-[#35565D] dark:bg-[#233E44]">
          <h2 className="text-base font-bold text-[#1A3338] dark:text-[#DDEFE3]">Record sale</h2>

          <form onSubmit={handleRecordSale} className="mt-4 space-y-4">
            <div>
              <label
                htmlFor="sale-product-select"
                className="block text-xs font-semibold text-[#546E74] dark:text-[#9EC4B2]"
              >
                Product
              </label>
              <select
                id="sale-product-select"
                value={selectedProductId}
                onChange={(e) => setSelectedProductId(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#D4E0DA] bg-white px-3 py-2.5 text-sm text-[#1A3338] dark:border-[#3A5D64] dark:bg-[#1B3136] dark:text-[#DDEFE3]"
              >
                {products.map((p) => (
                  <option key={p.id} value={p.id} disabled={p.stock_quantity <= 0}>
                    {p.name} ({p.unit}) · {formatCurrency(p.selling_price, shop.currency)} [Stock:{' '}
                    {p.stock_quantity}]
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-end justify-between gap-3">
              <div>
                <span className="block text-xs font-semibold text-[#546E74] dark:text-[#9EC4B2]">
                  Quantity
                </span>
                <div className="mt-1 flex items-center gap-2">
                  <button
                    type="button"
                    aria-label="Decrease quantity"
                    onClick={() => setItemQty((q) => Math.max(1, q - 1))}
                    className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#DCE6E1] text-[#1A3338] hover:bg-[#F3F8F5] cursor-pointer dark:border-[#3A5D64] dark:text-[#DDEFE3]"
                  >
                    <Minus className="h-4 w-4" />
                  </button>
                  <input
                    aria-label="Item quantity"
                    type="number"
                    min="0.1"
                    step="any"
                    value={itemQty}
                    onChange={(e) => setItemQty(Math.max(0.1, Number(e.target.value) || 1))}
                    className="w-16 rounded-lg border border-[#DCE6E1] bg-white py-1.5 text-center font-mono-num text-sm font-bold text-[#1A3338] dark:border-[#3A5D64] dark:bg-[#1B3136] dark:text-[#DDEFE3]"
                  />
                  <button
                    type="button"
                    aria-label="Increase quantity"
                    onClick={() => setItemQty((q) => q + 1)}
                    className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#DCE6E1] text-[#1A3338] hover:bg-[#F3F8F5] cursor-pointer dark:border-[#3A5D64] dark:text-[#DDEFE3]"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <button
                type="button"
                onClick={handleAddToCart}
                className="rounded-lg bg-[#E4F4EB] px-4 py-2.5 text-xs font-bold text-[#1E5C45] transition-colors hover:bg-[#D2ECDD] cursor-pointer dark:bg-[#2E5259] dark:text-[#BCE3D0]"
              >
                Add item
              </button>
            </div>

            {/* Cart Items Box */}
            <div className="min-h-[84px] rounded-xl border border-[#E6ECE9] bg-[#F9FAF8] p-3 dark:border-[#35565D] dark:bg-[#1B3136]">
              {cart.length === 0 ? (
                <p className="py-4 text-center text-xs text-[#6B858B] dark:text-[#9EC4B2]">
                  Abhi koi item nahi. Product chun kar Add item dabao.
                </p>
              ) : (
                <div className="space-y-2">
                  {cart.map((line) => (
                    <div
                      key={line.product.id}
                      className="flex items-center justify-between text-xs"
                    >
                      <div>
                        <span className="font-semibold text-[#1A3338] dark:text-[#DDEFE3]">
                          {line.product.name}
                        </span>{' '}
                        <span className="text-[#607A80]">
                          × {line.quantity} {line.product.unit}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono-num font-bold text-[#1A3338] dark:text-[#DDEFE3]">
                          {formatCurrency(line.product.selling_price * line.quantity, shop.currency)}
                        </span>
                        <button
                          type="button"
                          aria-label={`Remove ${line.product.name}`}
                          onClick={() =>
                            setCart((prev) => prev.filter((c) => c.product.id !== line.product.id))
                          }
                          className="text-[#A62B1E] hover:opacity-75 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="sale-discount"
                  className="block text-xs font-semibold text-[#546E74] dark:text-[#9EC4B2]"
                >
                  Discount (₹)
                </label>
                <input
                  id="sale-discount"
                  type="number"
                  min="0"
                  step="0.01"
                  value={discount}
                  onChange={(e) => setDiscount(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#D4E0DA] bg-white px-3 py-2 text-sm text-[#1A3338] dark:border-[#3A5D64] dark:bg-[#1B3136] dark:text-[#DDEFE3]"
                />
              </div>

              <div>
                <label
                  htmlFor="sale-customer"
                  className="block text-xs font-semibold text-[#546E74] dark:text-[#9EC4B2]"
                >
                  Customer (optional)
                </label>
                <select
                  id="sale-customer"
                  value={customerId}
                  onChange={(e) => setCustomerId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#D4E0DA] bg-white px-3 py-2 text-sm text-[#1A3338] dark:border-[#3A5D64] dark:bg-[#1B3136] dark:text-[#DDEFE3]"
                >
                  <option value="">Walk-in</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="sale-method"
                  className="block text-xs font-semibold text-[#546E74] dark:text-[#9EC4B2]"
                >
                  Payment method
                </label>
                <select
                  id="sale-method"
                  value={paymentMethod}
                  onChange={(e) => {
                    const next = e.target.value as PaymentMethod;
                    setPaymentMethod(next);
                    if (next === 'credit') setPaymentStatus('unpaid');
                    else setPaymentStatus('paid');
                  }}
                  className="mt-1 w-full rounded-lg border border-[#D4E0DA] bg-white px-3 py-2 text-sm text-[#1A3338] dark:border-[#3A5D64] dark:bg-[#1B3136] dark:text-[#DDEFE3]"
                >
                  <option value="cash">Cash</option>
                  <option value="UPI">UPI</option>
                  <option value="card">Card</option>
                  <option value="credit">Khata (Credit)</option>
                  <option value="other">Other</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="sale-status"
                  className="block text-xs font-semibold text-[#546E74] dark:text-[#9EC4B2]"
                >
                  Status
                </label>
                <select
                  id="sale-status"
                  value={paymentStatus}
                  onChange={(e) => setPaymentStatus(e.target.value as PaymentStatus)}
                  className="mt-1 w-full rounded-lg border border-[#D4E0DA] bg-white px-3 py-2 text-sm text-[#1A3338] dark:border-[#3A5D64] dark:bg-[#1B3136] dark:text-[#DDEFE3]"
                >
                  <option value="paid">Paid</option>
                  <option value="partially_paid">Partially Paid</option>
                  <option value="unpaid">Unpaid / Pending</option>
                </select>
              </div>
            </div>

            {/* Final Total Bar */}
            <div className="flex items-center justify-between rounded-xl bg-[#2A484E] px-4 py-3.5 text-white">
              <span className="text-sm font-semibold text-[#DDEFE3]">Final total</span>
              <span className="font-mono-num text-xl font-extrabold text-white">
                {formatCurrency(finalTotal, shop.currency)}
              </span>
            </div>

            <button
              type="submit"
              disabled={submitting || cart.length === 0}
              className="w-full rounded-xl bg-[#366E6A] py-3 text-sm font-bold text-white transition-colors hover:bg-[#2A5855] disabled:opacity-50 cursor-pointer"
            >
              {submitting ? 'Recording sale...' : 'Record sale'}
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
