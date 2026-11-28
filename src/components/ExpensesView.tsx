import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pencil, Plus, Trash2, X } from 'lucide-react';
import type { Expense, Shop } from '../types/dukaan';
import { api } from '../lib/api';
import { formatCurrency } from '../lib/format';

interface ExpensesViewProps {
  shop: Shop;
  onDataMutated: () => void;
  refreshTrigger: number;
}

const EXPENSE_CATEGORIES = ['Utilities', 'Logistics', 'Supplies', 'Rent', 'Staff', 'Maintenance', 'General'];

export function ExpensesView({ shop, onDataMutated, refreshTrigger }: ExpensesViewProps) {
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [categoryFilter, setCategoryFilter] = useState('all');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Expense | null>(null);
  const [form, setForm] = useState({
    title: '',
    category: 'General',
    amount: '',
    description: '',
    expense_date: new Date().toISOString().slice(0, 10),
  });
  const [saving, setSaving] = useState(false);

  const loadExpenses = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.getExpenses();
      setExpenses(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load expenses.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadExpenses();
  }, [loadExpenses, refreshTrigger]);

  const filtered = useMemo(
    () =>
      categoryFilter === 'all'
        ? expenses
        : expenses.filter((e) => e.category === categoryFilter),
    [expenses, categoryFilter],
  );

  const stats = useMemo(() => {
    const total = expenses.reduce((acc, e) => acc + e.amount, 0);
    const todayIso = new Date().toISOString().slice(0, 10);
    const todayTotal = expenses
      .filter((e) => e.expense_date === todayIso)
      .reduce((acc, e) => acc + e.amount, 0);
    const byCat = new Map<string, number>();
    for (const e of expenses) {
      byCat.set(e.category, (byCat.get(e.category) || 0) + e.amount);
    }
    const topCategory =
      [...byCat.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || '—';
    return { total, todayTotal, topCategory, count: expenses.length };
  }, [expenses]);

  const openAdd = () => {
    setEditing(null);
    setForm({
      title: '',
      category: 'Utilities',
      amount: '',
      description: '',
      expense_date: new Date().toISOString().slice(0, 10),
    });
    setModalOpen(true);
  };

  const openEdit = (exp: Expense) => {
    setEditing(exp);
    setForm({
      title: exp.title,
      category: exp.category,
      amount: String(exp.amount),
      description: exp.description || '',
      expense_date: exp.expense_date,
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const amount = Number(form.amount);
    if (!form.title.trim() || !Number.isFinite(amount) || amount <= 0) {
      setError('Title and positive amount are required.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        title: form.title.trim(),
        category: form.category,
        amount,
        description: form.description.trim(),
        expense_date: form.expense_date,
      };
      if (editing) {
        await api.updateExpense(editing.id, payload);
      } else {
        await api.createExpense(payload);
      }
      setModalOpen(false);
      await loadExpenses();
      onDataMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save expense.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (exp: Expense) => {
    setError(null);
    try {
      await api.deleteExpense(exp.id);
      await loadExpenses();
      onDataMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete expense.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-[#1A3338] dark:text-[#DDEFE3]">
            Expenses
          </h1>
          <p className="mt-1 text-sm text-[#546E74] dark:text-[#9EC4B2]">
            Track shop electricity, transport, supplies, and daily operating costs
          </p>
        </div>

        <button
          type="button"
          onClick={openAdd}
          className="inline-flex items-center gap-1.5 self-start whitespace-nowrap rounded-lg bg-[#2A484E] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#1E353A] cursor-pointer sm:self-auto dark:bg-[#BCE3D0] dark:text-[#192D31]"
        >
          <Plus className="h-4 w-4" /> Add Expense
        </button>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-xl border border-[#E6ECE9] bg-white p-4 dark:border-[#35565D] dark:bg-[#233E44]">
          <div className="text-xs font-medium text-[#5A747A] dark:text-[#9EC4B2]">Total Expenses</div>
          <div className="mt-1.5 font-mono-num text-2xl font-bold text-[#1A3338] dark:text-[#DDEFE3]">
            {formatCurrency(stats.total, shop.currency)}
          </div>
        </div>
        <div className="rounded-xl border border-[#E6ECE9] bg-white p-4 dark:border-[#35565D] dark:bg-[#233E44]">
          <div className="text-xs font-medium text-[#5A747A] dark:text-[#9EC4B2]">Today</div>
          <div className="mt-1.5 font-mono-num text-2xl font-bold text-[#1A3338] dark:text-[#DDEFE3]">
            {formatCurrency(stats.todayTotal, shop.currency)}
          </div>
        </div>
        <div className="rounded-xl border border-[#E6ECE9] bg-white p-4 dark:border-[#35565D] dark:bg-[#233E44]">
          <div className="text-xs font-medium text-[#5A747A] dark:text-[#9EC4B2]">Top Category</div>
          <div className="mt-1.5 text-xl font-bold text-[#1A3338] dark:text-[#DDEFE3]">
            {stats.topCategory}
          </div>
        </div>
        <div className="rounded-xl border border-[#E6ECE9] bg-white p-4 dark:border-[#35565D] dark:bg-[#233E44]">
          <div className="text-xs font-medium text-[#5A747A] dark:text-[#9EC4B2]">Entries</div>
          <div className="mt-1.5 font-mono-num text-2xl font-bold text-[#1A3338] dark:text-[#DDEFE3]">
            {stats.count}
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

      {/* List Card */}
      <div className="rounded-2xl border border-[#E6ECE9] bg-white p-5 dark:border-[#35565D] dark:bg-[#233E44]">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-base font-bold text-[#1A3338] dark:text-[#DDEFE3]">Expense ledger</h2>
          <select
            aria-label="Filter expenses by category"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="rounded-lg border border-[#DCE6E1] bg-white px-3 py-1.5 text-xs text-[#1A3338] dark:border-[#35565D] dark:bg-[#1B3136] dark:text-[#DDEFE3]"
          >
            <option value="all">All categories</option>
            {EXPENSE_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-[#E6ECE9] text-xs font-semibold text-[#607A80] dark:border-[#35565D] dark:text-[#9EC4B2]">
                <th className="pb-2.5 pr-3">Date</th>
                <th className="pb-2.5 pr-3">Title &amp; Note</th>
                <th className="pb-2.5 pr-3">Category</th>
                <th className="pb-2.5 pr-3 text-right">Amount</th>
                <th className="pb-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF3F0] dark:divide-[#2F5057]">
              {loading ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-sm text-[#607A80]">
                    Loading expenses...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-sm text-[#607A80]">
                    No expenses recorded yet.
                  </td>
                </tr>
              ) : (
                filtered.map((exp) => (
                  <tr key={exp.id} className="hover:bg-[#F7FAF8] dark:hover:bg-[#29484F]">
                    <td className="py-3 pr-3 font-mono-num text-xs text-[#607A80] dark:text-[#9EC4B2]">
                      {exp.expense_date}
                    </td>
                    <td className="py-3 pr-3">
                      <div className="font-semibold text-[#1A3338] dark:text-[#DDEFE3]">
                        {exp.title}
                      </div>
                      {exp.description && (
                        <div className="text-xs text-[#607A80] dark:text-[#9EC4B2]">
                          {exp.description}
                        </div>
                      )}
                    </td>
                    <td className="py-3 pr-3 text-xs text-[#4F686E] dark:text-[#B4D1C2]">
                      {exp.category}
                    </td>
                    <td className="py-3 pr-3 text-right font-mono-num font-bold text-[#1A3338] dark:text-[#DDEFE3]">
                      {formatCurrency(exp.amount, shop.currency)}
                    </td>
                    <td className="py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEdit(exp)}
                          aria-label={`Edit ${exp.title}`}
                          className="rounded-lg border border-[#DCE6E1] p-1.5 text-[#2A484E] hover:bg-[#EAF5EE] cursor-pointer dark:border-[#3A5D64] dark:text-[#BCE3D0]"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(exp)}
                          aria-label={`Delete ${exp.title}`}
                          className="rounded-lg border border-[#DCE6E1] p-1.5 text-[#A62B1E] hover:bg-[#FDECEB] cursor-pointer dark:border-[#3A5D64] dark:text-[#F4A69D]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add/Edit Expense Modal */}
      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={editing ? 'Edit Expense' : 'Add Expense'}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
        >
          <div className="w-full max-w-md rounded-2xl border border-[#DCE6E1] bg-white p-6 dark:border-[#35565D] dark:bg-[#233E44]">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-[#1A3338] dark:text-[#DDEFE3]">
                {editing ? 'Edit Expense' : 'Add Expense'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close expense modal"
                className="rounded-lg p-1 text-[#607A80] cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="mt-4 space-y-3.5">
              <div>
                <label htmlFor="exp-title" className="block text-xs font-semibold text-[#1A3338] dark:text-[#DDEFE3]">
                  Title
                </label>
                <input
                  id="exp-title"
                  type="text"
                  required
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder="e.g. Shop Electricity Bill"
                  className="mt-1 w-full rounded-lg border border-[#D4E0DA] bg-white px-3 py-2 text-sm text-[#1A3338] dark:border-[#3A5D64] dark:bg-[#1B3136] dark:text-[#DDEFE3]"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="exp-cat" className="block text-xs font-semibold text-[#1A3338] dark:text-[#DDEFE3]">
                    Category
                  </label>
                  <select
                    id="exp-cat"
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-[#D4E0DA] bg-white px-2.5 py-2 text-sm text-[#1A3338] dark:border-[#3A5D64] dark:bg-[#1B3136] dark:text-[#DDEFE3]"
                  >
                    {EXPENSE_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="exp-amount" className="block text-xs font-semibold text-[#1A3338] dark:text-[#DDEFE3]">
                    Amount (₹)
                  </label>
                  <input
                    id="exp-amount"
                    type="number"
                    min="0.01"
                    step="0.01"
                    required
                    value={form.amount}
                    onChange={(e) => setForm({ ...form, amount: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-[#D4E0DA] bg-white px-3 py-2 text-sm text-[#1A3338] dark:border-[#3A5D64] dark:bg-[#1B3136] dark:text-[#DDEFE3]"
                  />
                </div>
              </div>
              <div>
                <label htmlFor="exp-date" className="block text-xs font-semibold text-[#1A3338] dark:text-[#DDEFE3]">
                  Expense date
                </label>
                <input
                  id="exp-date"
                  type="date"
                  required
                  value={form.expense_date}
                  onChange={(e) => setForm({ ...form, expense_date: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#D4E0DA] bg-white px-3 py-2 text-sm text-[#1A3338] dark:border-[#3A5D64] dark:bg-[#1B3136] dark:text-[#DDEFE3]"
                />
              </div>
              <div>
                <label htmlFor="exp-desc" className="block text-xs font-semibold text-[#1A3338] dark:text-[#DDEFE3]">
                  Notes (optional)
                </label>
                <input
                  id="exp-desc"
                  type="text"
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  placeholder="Optional details..."
                  className="mt-1 w-full rounded-lg border border-[#D4E0DA] bg-white px-3 py-2 text-sm text-[#1A3338] dark:border-[#3A5D64] dark:bg-[#1B3136] dark:text-[#DDEFE3]"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-lg border border-[#DCE6E1] px-4 py-2 text-xs font-semibold text-[#4F686E] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-[#2A484E] px-5 py-2 text-xs font-semibold text-white cursor-pointer dark:bg-[#BCE3D0] dark:text-[#192D31]"
                >
                  {saving ? 'Saving...' : 'Save Expense'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
