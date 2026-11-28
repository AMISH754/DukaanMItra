import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Minus, Plus, Search, UserPlus, X } from 'lucide-react';
import type { CustomerKhataSummary, KhataTransaction, Shop } from '../types/dukaan';
import { api } from '../lib/api';
import { formatCurrency, formatShortDate, getInitials } from '../lib/format';

interface KhataViewProps {
  shop: Shop;
  onDataMutated: () => void;
  refreshTrigger: number;
}

export function KhataView({ shop, onDataMutated, refreshTrigger }: KhataViewProps) {
  const [customers, setCustomers] = useState<CustomerKhataSummary[]>([]);
  const [summary, setSummary] = useState({
    total_outstanding: 0,
    customers_with_balance: 0,
    total_credit: 0,
    total_payments: 0,
  });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [history, setHistory] = useState<KhataTransaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState<'all' | 'pending' | 'clear'>('all');

  // Inline entry form for selected customer
  const [entryMode, setEntryMode] = useState<'CREDIT' | 'PAYMENT' | null>(null);
  const [entryAmount, setEntryAmount] = useState('');
  const [entryDesc, setEntryDesc] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Add Customer modal
  const [customerModalOpen, setCustomerModalOpen] = useState(false);
  const [newCustomer, setNewCustomer] = useState({ name: '', phone: '', address: '' });

  const loadKhata = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const overview = await api.getKhataOverview();
      setSummary(overview.summary);
      setCustomers(overview.customers);
      setSelectedId((prev) => {
        if (prev && overview.customers.some((c) => c.id === prev)) return prev;
        return overview.customers[0]?.id ?? null;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load Khata ledger.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadKhata();
  }, [loadKhata, refreshTrigger]);

  useEffect(() => {
    if (!selectedId) {
      setHistory([]);
      return;
    }
    let active = true;
    api
      .getKhataHistory(selectedId)
      .then((rows) => {
        if (active) setHistory(rows);
      })
      .catch(() => {
        if (active) setHistory([]);
      });
    return () => {
      active = false;
    };
  }, [selectedId, refreshTrigger, customers]);

  const filteredCustomers = useMemo(() => {
    let list = [...customers];
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      list = list.filter(
        (c) => c.name.toLowerCase().includes(q) || (c.phone || '').toLowerCase().includes(q),
      );
    }
    if (filterStatus === 'pending') list = list.filter((c) => c.outstanding_balance > 0);
    if (filterStatus === 'clear') list = list.filter((c) => c.outstanding_balance <= 0);
    return list;
  }, [customers, search, filterStatus]);

  const selectedCustomer = customers.find((c) => c.id === selectedId) ?? null;

  const handleRecordKhata = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCustomer || !entryMode) return;
    setError(null);

    const amount = Number(entryAmount);
    if (!Number.isFinite(amount) || amount <= 0) {
      setError('Enter a valid amount greater than ₹0.');
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        customer_id: selectedCustomer.id,
        amount,
        description:
          entryDesc.trim() || (entryMode === 'CREDIT' ? 'Udhaar entry' : 'Payment received'),
      };
      if (entryMode === 'CREDIT') {
        await api.addKhataCredit(payload);
      } else {
        await api.recordKhataPayment(payload);
      }
      setEntryMode(null);
      setEntryAmount('');
      setEntryDesc('');
      await loadKhata();
      const updatedHistory = await api.getKhataHistory(selectedCustomer.id);
      setHistory(updatedHistory);
      onDataMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save Khata transaction.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAddCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCustomer.name.trim()) return;
    setSubmitting(true);
    setError(null);
    try {
      const created = await api.createCustomer({
        name: newCustomer.name.trim(),
        phone: newCustomer.phone.trim() || null,
        address: newCustomer.address.trim(),
      });
      setCustomerModalOpen(false);
      setNewCustomer({ name: '', phone: '', address: '' });
      await loadKhata();
      setSelectedId(created.id);
      onDataMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create customer.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-[#1A3338] dark:text-[#DDEFE3]">
            Digital Khata
          </h1>
          <p className="mt-1 text-sm text-[#546E74] dark:text-[#9EC4B2]">
            Udhaar aur wapsi ka immutable hisaab · Every entry appends safely to the ledger
          </p>
        </div>

        <button
          type="button"
          onClick={() => setCustomerModalOpen(true)}
          className="inline-flex items-center gap-1.5 self-start whitespace-nowrap rounded-lg bg-[#2A484E] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#1E353A] cursor-pointer sm:self-auto dark:bg-[#BCE3D0] dark:text-[#192D31]"
        >
          <UserPlus className="h-4 w-4" /> Add Customer
        </button>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-xl border border-[#E6ECE9] bg-white p-4 dark:border-[#35565D] dark:bg-[#233E44]">
          <div className="text-xs font-medium text-[#5A747A] dark:text-[#9EC4B2]">
            Total Outstanding
          </div>
          <div className="mt-1.5 font-mono-num text-2xl font-bold text-[#A15C07] dark:text-[#F4C982]">
            {formatCurrency(summary.total_outstanding, shop.currency)}
          </div>
        </div>
        <div className="rounded-xl border border-[#E6ECE9] bg-white p-4 dark:border-[#35565D] dark:bg-[#233E44]">
          <div className="text-xs font-medium text-[#5A747A] dark:text-[#9EC4B2]">
            Customers with balance
          </div>
          <div className="mt-1.5 font-mono-num text-2xl font-bold text-[#1A3338] dark:text-[#DDEFE3]">
            {summary.customers_with_balance}
          </div>
        </div>
        <div className="rounded-xl border border-[#E6ECE9] bg-white p-4 dark:border-[#35565D] dark:bg-[#233E44]">
          <div className="text-xs font-medium text-[#5A747A] dark:text-[#9EC4B2]">
            Total credit given
          </div>
          <div className="mt-1.5 font-mono-num text-2xl font-bold text-[#1A3338] dark:text-[#DDEFE3]">
            {formatCurrency(summary.total_credit, shop.currency)}
          </div>
        </div>
        <div className="rounded-xl border border-[#E6ECE9] bg-white p-4 dark:border-[#35565D] dark:bg-[#233E44]">
          <div className="text-xs font-medium text-[#5A747A] dark:text-[#9EC4B2]">
            Payments received
          </div>
          <div className="mt-1.5 font-mono-num text-2xl font-bold text-[#1E7E5A] dark:text-[#8EE0B9]">
            {formatCurrency(summary.total_payments, shop.currency)}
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

      {/* 2-Column Split (Matches PDF Page 7) */}
      <div className="grid gap-5 lg:grid-cols-12">
        {/* Left Customer List */}
        <section className="rounded-2xl border border-[#E6ECE9] bg-white p-5 lg:col-span-6 dark:border-[#35565D] dark:bg-[#233E44]">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B858B]" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search customer..."
                aria-label="Search customer"
                className="w-full rounded-lg border border-[#DCE6E1] bg-white py-2 pl-9 pr-3 text-sm text-[#1A3338] focus:border-[#2A484E] focus:outline-none dark:border-[#35565D] dark:bg-[#1B3136] dark:text-[#DDEFE3]"
              />
            </div>

            <select
              aria-label="Filter customers by balance"
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value as 'all' | 'pending' | 'clear')}
              className="rounded-lg border border-[#DCE6E1] bg-white px-3 py-2 text-xs font-medium text-[#1A3338] dark:border-[#35565D] dark:bg-[#1B3136] dark:text-[#DDEFE3]"
            >
              <option value="all">All customers</option>
              <option value="pending">Pending balance</option>
              <option value="clear">Clear</option>
            </select>
          </div>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[#E6ECE9] text-xs font-semibold text-[#607A80] dark:border-[#35565D] dark:text-[#9EC4B2]">
                  <th className="pb-2.5 pr-3">Customer</th>
                  <th className="pb-2.5 pr-3 text-right">Outstanding</th>
                  <th className="pb-2.5 pr-3">Last txn</th>
                  <th className="pb-2.5 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF3F0] dark:divide-[#2F5057]">
                {loading ? (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-sm text-[#607A80]">
                      Loading customers...
                    </td>
                  </tr>
                ) : filteredCustomers.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-sm text-[#607A80]">
                      No customers found.
                    </td>
                  </tr>
                ) : (
                  filteredCustomers.map((c) => {
                    const isSelected = c.id === selectedId;
                    const isPending = c.outstanding_balance > 0;
                    return (
                      <tr
                        key={c.id}
                        className={`transition-colors ${
                          isSelected
                            ? 'bg-[#EAF5EE] dark:bg-[#2F535A]'
                            : 'hover:bg-[#F7FAF8] dark:hover:bg-[#29484F]'
                        }`}
                      >
                        <td className="py-3 pr-3">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedId(c.id);
                              setEntryMode(null);
                            }}
                            className="w-full text-left cursor-pointer"
                          >
                            <div className="font-semibold text-[#1A3338] dark:text-[#DDEFE3]">
                              {c.name}
                            </div>
                            <div className="text-xs text-[#607A80] dark:text-[#9EC4B2]">
                              {c.phone || 'No phone'}
                            </div>
                          </button>
                        </td>
                        <td className="py-3 pr-3 text-right font-mono-num font-bold text-[#1A3338] dark:text-[#DDEFE3]">
                          {formatCurrency(c.outstanding_balance, shop.currency)}
                        </td>
                        <td className="py-3 pr-3 text-xs text-[#607A80] dark:text-[#9EC4B2]">
                          {formatShortDate(c.last_transaction_at)}
                        </td>
                        <td className="py-3 text-right">
                          <span
                            className={`text-xs font-semibold ${
                              isPending
                                ? 'text-[#A15C07] dark:text-[#F4C982]'
                                : 'text-[#1E7E5A] dark:text-[#8EE0B9]'
                            }`}
                          >
                            {isPending ? 'Pending' : 'Clear'}
                          </span>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* Right Customer Detail & Immutable History */}
        <section className="rounded-2xl border border-[#E6ECE9] bg-white p-5 lg:col-span-6 dark:border-[#35565D] dark:bg-[#233E44]">
          {!selectedCustomer ? (
            <div className="py-16 text-center text-sm text-[#607A80]">
              Select a customer to view their Digital Khata ledger.
            </div>
          ) : (
            <div>
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-center gap-3">
                  <span className="flex h-11 w-11 items-center justify-center rounded-full bg-[#366E6A] text-sm font-bold text-white">
                    {getInitials(selectedCustomer.name)}
                  </span>
                  <div>
                    <h2 className="text-lg font-bold text-[#1A3338] dark:text-[#DDEFE3]">
                      {selectedCustomer.name}
                    </h2>
                    <p className="text-xs text-[#607A80] dark:text-[#9EC4B2]">
                      {selectedCustomer.phone || 'No phone'}
                      {selectedCustomer.address ? ` · ${selectedCustomer.address}` : ''}
                    </p>
                  </div>
                </div>

                <div className="text-right">
                  <div className="text-xs text-[#607A80] dark:text-[#9EC4B2]">Outstanding</div>
                  <div
                    data-testid="selected-customer-outstanding"
                    className={`font-mono-num text-2xl font-extrabold ${
                      selectedCustomer.outstanding_balance > 0
                        ? 'text-[#A15C07] dark:text-[#F4C982]'
                        : 'text-[#1E7E5A] dark:text-[#8EE0B9]'
                    }`}
                  >
                    {formatCurrency(selectedCustomer.outstanding_balance, shop.currency)}
                  </div>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-3">
                <div className="rounded-xl bg-[#FDF2DC] p-3.5 dark:bg-[#3A3321]">
                  <div className="text-xs text-[#8A5614] dark:text-[#F4C982]">Total credit</div>
                  <div className="mt-1 font-mono-num text-lg font-bold text-[#6E4008] dark:text-[#F8DDB0]">
                    {formatCurrency(selectedCustomer.total_credit, shop.currency)}
                  </div>
                </div>
                <div className="rounded-xl bg-[#E4F4EB] p-3.5 dark:bg-[#1E3B34]">
                  <div className="text-xs text-[#1E6B52] dark:text-[#8EE0B9]">Total payments</div>
                  <div className="mt-1 font-mono-num text-lg font-bold text-[#175541] dark:text-[#BCE3D0]">
                    {formatCurrency(selectedCustomer.total_payments, shop.currency)}
                  </div>
                </div>
              </div>

              {/* Action buttons */}
              <div className="mt-4 grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setEntryMode('CREDIT');
                    setEntryAmount('');
                    setEntryDesc('');
                  }}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#8F5508] py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#764505] cursor-pointer"
                >
                  <Plus className="h-4 w-4" /> Add credit (Udhaar)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEntryMode('PAYMENT');
                    setEntryAmount('');
                    setEntryDesc('');
                  }}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#366E6A] py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#2A5855] cursor-pointer"
                >
                  <Minus className="h-4 w-4" /> Record payment
                </button>
              </div>

              {/* Inline Credit / Payment Form */}
              {entryMode && (
                <form
                  onSubmit={handleRecordKhata}
                  className="mt-4 rounded-xl border border-[#DCE6E1] bg-[#F9FAF8] p-4 dark:border-[#35565D] dark:bg-[#1B3136]"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-[#1A3338] dark:text-[#DDEFE3]">
                      {entryMode === 'CREDIT'
                        ? `Add Credit for ${selectedCustomer.name}`
                        : `Record Payment from ${selectedCustomer.name}`}
                    </span>
                    <button
                      type="button"
                      onClick={() => setEntryMode(null)}
                      aria-label="Cancel Khata entry"
                      className="text-xs text-[#607A80] hover:underline cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>

                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="khata-amount"
                        className="block text-xs font-medium text-[#546E74] dark:text-[#9EC4B2]"
                      >
                        Amount (₹)
                      </label>
                      <input
                        id="khata-amount"
                        type="number"
                        step="0.01"
                        min="0.01"
                        required
                        value={entryAmount}
                        onChange={(e) => setEntryAmount(e.target.value)}
                        placeholder="e.g. 200"
                        className="mt-1 w-full rounded-lg border border-[#D4E0DA] bg-white px-3 py-2 text-sm text-[#1A3338] dark:border-[#3A5D64] dark:bg-[#233E44] dark:text-[#DDEFE3]"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="khata-desc"
                        className="block text-xs font-medium text-[#546E74] dark:text-[#9EC4B2]"
                      >
                        Note / Description
                      </label>
                      <input
                        id="khata-desc"
                        type="text"
                        value={entryDesc}
                        onChange={(e) => setEntryDesc(e.target.value)}
                        placeholder={entryMode === 'CREDIT' ? 'Weekly ration' : 'Cash / UPI wapsi'}
                        className="mt-1 w-full rounded-lg border border-[#D4E0DA] bg-white px-3 py-2 text-sm text-[#1A3338] dark:border-[#3A5D64] dark:bg-[#233E44] dark:text-[#DDEFE3]"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="mt-3 w-full rounded-lg bg-[#2A484E] py-2 text-xs font-semibold text-white hover:bg-[#1E353A] disabled:opacity-60 cursor-pointer dark:bg-[#BCE3D0] dark:text-[#192D31]"
                  >
                    {submitting
                      ? 'Saving entry...'
                      : entryMode === 'CREDIT'
                        ? 'Save Credit Entry'
                        : 'Save Payment Entry'}
                  </button>
                </form>
              )}

              {/* Immutable Ledger History */}
              <div className="mt-6">
                <h3 className="text-sm font-bold text-[#1A3338] dark:text-[#DDEFE3]">
                  Transaction history
                </h3>
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-[#E6ECE9] text-xs font-semibold text-[#607A80] dark:border-[#35565D] dark:text-[#9EC4B2]">
                        <th className="pb-2 pr-3">Date &amp; Note</th>
                        <th className="pb-2 pr-3">Type</th>
                        <th className="pb-2 pr-3 text-right">Amount</th>
                        <th className="pb-2 text-right">Balance</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EEF3F0] dark:divide-[#2F5057]">
                      {history.length === 0 ? (
                        <tr>
                          <td colSpan={4} className="py-6 text-center text-xs text-[#607A80]">
                            No ledger transactions yet.
                          </td>
                        </tr>
                      ) : (
                        history.map((txn) => (
                          <tr key={txn.id}>
                            <td className="py-2.5 pr-3">
                              <div className="text-xs font-semibold text-[#1A3338] dark:text-[#DDEFE3]">
                                {formatShortDate(txn.created_at)}
                              </div>
                              <div className="text-xs text-[#607A80] dark:text-[#9EC4B2]">
                                {txn.description || 'Ledger entry'}
                              </div>
                            </td>
                            <td className="py-2.5 pr-3">
                              <span
                                className={`text-xs font-bold ${
                                  txn.transaction_type === 'CREDIT'
                                    ? 'text-[#A15C07] dark:text-[#F4C982]'
                                    : 'text-[#1E7E5A] dark:text-[#8EE0B9]'
                                }`}
                              >
                                {txn.transaction_type}
                              </span>
                            </td>
                            <td className="py-2.5 pr-3 text-right font-mono-num text-xs font-bold text-[#1A3338] dark:text-[#DDEFE3]">
                              {formatCurrency(txn.amount, shop.currency)}
                            </td>
                            <td className="py-2.5 text-right font-mono-num text-xs text-[#546E74] dark:text-[#B4D1C2]">
                              {formatCurrency(txn.running_balance ?? 0, shop.currency)}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Add Customer Modal */}
      {customerModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Add Customer"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
        >
          <div className="w-full max-w-md rounded-2xl border border-[#DCE6E1] bg-white p-6 dark:border-[#35565D] dark:bg-[#233E44]">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-[#1A3338] dark:text-[#DDEFE3]">Add Customer</h2>
              <button
                type="button"
                onClick={() => setCustomerModalOpen(false)}
                aria-label="Close add customer modal"
                className="rounded-lg p-1 text-[#607A80] cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleAddCustomer} className="mt-4 space-y-3.5">
              <div>
                <label htmlFor="cust-name" className="block text-xs font-semibold text-[#1A3338] dark:text-[#DDEFE3]">
                  Customer name
                </label>
                <input
                  id="cust-name"
                  type="text"
                  required
                  value={newCustomer.name}
                  onChange={(e) => setNewCustomer({ ...newCustomer, name: e.target.value })}
                  placeholder="e.g. Mahesh Verma"
                  className="mt-1 w-full rounded-lg border border-[#D4E0DA] bg-white px-3 py-2 text-sm text-[#1A3338] dark:border-[#3A5D64] dark:bg-[#1B3136] dark:text-[#DDEFE3]"
                />
              </div>
              <div>
                <label htmlFor="cust-phone" className="block text-xs font-semibold text-[#1A3338] dark:text-[#DDEFE3]">
                  Phone number
                </label>
                <input
                  id="cust-phone"
                  type="tel"
                  value={newCustomer.phone}
                  onChange={(e) => setNewCustomer({ ...newCustomer, phone: e.target.value })}
                  placeholder="9810122334"
                  className="mt-1 w-full rounded-lg border border-[#D4E0DA] bg-white px-3 py-2 text-sm text-[#1A3338] dark:border-[#3A5D64] dark:bg-[#1B3136] dark:text-[#DDEFE3]"
                />
              </div>
              <div>
                <label htmlFor="cust-addr" className="block text-xs font-semibold text-[#1A3338] dark:text-[#DDEFE3]">
                  Address (optional)
                </label>
                <input
                  id="cust-addr"
                  type="text"
                  value={newCustomer.address}
                  onChange={(e) => setNewCustomer({ ...newCustomer, address: e.target.value })}
                  placeholder="Sector 61, Noida"
                  className="mt-1 w-full rounded-lg border border-[#D4E0DA] bg-white px-3 py-2 text-sm text-[#1A3338] dark:border-[#3A5D64] dark:bg-[#1B3136] dark:text-[#DDEFE3]"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCustomerModalOpen(false)}
                  className="rounded-lg border border-[#DCE6E1] px-4 py-2 text-xs font-semibold text-[#4F686E] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-lg bg-[#2A484E] px-5 py-2 text-xs font-semibold text-white cursor-pointer dark:bg-[#BCE3D0] dark:text-[#192D31]"
                >
                  {submitting ? 'Saving...' : 'Save Customer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
