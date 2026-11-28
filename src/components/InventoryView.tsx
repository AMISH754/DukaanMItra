import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Mic, Pencil, Plus, Search, SlidersHorizontal, Trash2, X } from 'lucide-react';
import type { Product, Shop } from '../types/dukaan';
import { api } from '../lib/api';
import { formatCurrency } from '../lib/format';

interface InventoryViewProps {
  shop: Shop;
  onOpenVoice: () => void;
  onDataMutated: () => void;
  refreshTrigger: number;
}

const CATEGORIES = ['Grocery', 'Snacks', 'Dairy', 'Household', 'Beverages', 'Personal Care', 'General'];
const UNITS = ['piece', 'pkt', 'kg', 'g', 'L', 'ml', 'box', 'dozen'];

export function InventoryView({
  shop,
  onOpenVoice,
  onDataMutated,
  refreshTrigger,
}: InventoryViewProps) {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'in_stock' | 'low_stock' | 'out_of_stock'>('all');
  const [sortBy, setSortBy] = useState<'name' | 'stock_asc' | 'price_desc'>('name');

  // Product modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [formState, setFormState] = useState({
    name: '',
    category: 'Grocery',
    sku: '',
    unit: 'piece',
    purchase_price: '',
    selling_price: '',
    stock_quantity: '0',
    low_stock_threshold: '10',
    description: '',
  });
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Stock adjust modal
  const [stockTarget, setStockTarget] = useState<Product | null>(null);
  const [stockDelta, setStockDelta] = useState('10');
  const [stockMode, setStockMode] = useState<'add' | 'reduce'>('add');
  const [stockError, setStockError] = useState<string | null>(null);

  const loadProducts = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await api.getProducts();
      setProducts(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load inventory.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadProducts();
  }, [loadProducts, refreshTrigger]);

  const categories = useMemo(() => {
    const set = new Set(products.map((p) => p.category));
    return ['all', ...Array.from(set).sort()];
  }, [products]);

  const filteredProducts = useMemo(() => {
    let list = [...products];
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      list = list.filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          (p.sku || '').toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q),
      );
    }
    if (categoryFilter !== 'all') {
      list = list.filter((p) => p.category === categoryFilter);
    }
    if (statusFilter !== 'all') {
      list = list.filter((p) => {
        if (statusFilter === 'out_of_stock') return p.stock_quantity <= 0;
        if (statusFilter === 'low_stock')
          return p.stock_quantity > 0 && p.stock_quantity <= p.low_stock_threshold;
        return p.stock_quantity > p.low_stock_threshold;
      });
    }
    if (sortBy === 'name') list.sort((a, b) => a.name.localeCompare(b.name));
    if (sortBy === 'stock_asc') list.sort((a, b) => a.stock_quantity - b.stock_quantity);
    if (sortBy === 'price_desc') list.sort((a, b) => b.selling_price - a.selling_price);
    return list;
  }, [products, search, categoryFilter, statusFilter, sortBy]);

  const stats = useMemo(() => {
    const totalUnits = products.reduce((acc, p) => acc + p.stock_quantity, 0);
    const lowOrOut = products.filter((p) => p.stock_quantity <= p.low_stock_threshold).length;
    const estValue = products.reduce(
      (acc, p) => acc + p.stock_quantity * (p.purchase_price ?? p.selling_price),
      0,
    );
    return { totalProducts: products.length, totalUnits, lowOrOut, estValue };
  }, [products]);

  const openCreateModal = () => {
    setEditingProduct(null);
    setFormError(null);
    setFormState({
      name: '',
      category: 'Grocery',
      sku: '',
      unit: 'pkt',
      purchase_price: '',
      selling_price: '',
      stock_quantity: '0',
      low_stock_threshold: '10',
      description: '',
    });
    setModalOpen(true);
  };

  const openEditModal = (product: Product) => {
    setEditingProduct(product);
    setFormError(null);
    setFormState({
      name: product.name,
      category: product.category,
      sku: product.sku || '',
      unit: product.unit,
      purchase_price: product.purchase_price !== null ? String(product.purchase_price) : '',
      selling_price: String(product.selling_price),
      stock_quantity: String(product.stock_quantity),
      low_stock_threshold: String(product.low_stock_threshold),
      description: product.description || '',
    });
    setModalOpen(true);
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const sellingPrice = Number(formState.selling_price);
    const purchasePrice = formState.purchase_price.trim() ? Number(formState.purchase_price) : null;
    const stockQty = Number(formState.stock_quantity);
    const lowThreshold = Number(formState.low_stock_threshold);

    if (!formState.name.trim()) {
      setFormError('Product name is required.');
      return;
    }
    if (!Number.isFinite(sellingPrice) || sellingPrice < 0) {
      setFormError('Selling price must be 0 or greater.');
      return;
    }
    if (purchasePrice !== null && (!Number.isFinite(purchasePrice) || purchasePrice < 0)) {
      setFormError('Purchase price cannot be negative.');
      return;
    }
    if (!Number.isFinite(stockQty) || stockQty < 0) {
      setFormError('Stock quantity cannot be negative.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        name: formState.name.trim(),
        category: formState.category,
        sku: formState.sku.trim() || null,
        unit: formState.unit,
        purchase_price: purchasePrice,
        selling_price: sellingPrice,
        stock_quantity: stockQty,
        low_stock_threshold: Math.max(0, lowThreshold),
        description: formState.description.trim(),
      };

      if (editingProduct) {
        await api.updateProduct(editingProduct.id, payload);
      } else {
        await api.createProduct(payload);
      }
      setModalOpen(false);
      await loadProducts();
      onDataMutated();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save product.');
    } finally {
      setSaving(false);
    }
  };

  const handleAdjustStockSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stockTarget) return;
    setStockError(null);
    const qty = Number(stockDelta);
    if (!Number.isFinite(qty) || qty <= 0) {
      setStockError('Enter a positive quantity.');
      return;
    }
    const signedDelta = stockMode === 'add' ? qty : -qty;
    setSaving(true);
    try {
      await api.adjustStock(stockTarget.id, signedDelta);
      setStockTarget(null);
      await loadProducts();
      onDataMutated();
    } catch (err) {
      setStockError(err instanceof Error ? err.message : 'Stock adjustment failed.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteProduct = async (product: Product) => {
    setError(null);
    try {
      await api.deleteProduct(product.id);
      await loadProducts();
      onDataMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete product.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-[#1A3338] dark:text-[#DDEFE3]">
            Inventory
          </h1>
          <p className="mt-1 text-sm text-[#546E74] dark:text-[#9EC4B2]">
            Bolkar bhi stock badha sakte ho: “Aaj 10 packet Maggi add karo”
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onOpenVoice}
            className="inline-flex items-center gap-2 whitespace-nowrap rounded-lg bg-[#E6F4EC] px-4 py-2.5 text-xs font-semibold text-[#1E5C45] transition-colors hover:bg-[#D5ECDF] cursor-pointer dark:bg-[#2E5259] dark:text-[#BCE3D0]"
          >
            <Mic className="h-3.5 w-3.5" /> Voice se add karo
          </button>
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#2A484E] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#1E353A] cursor-pointer dark:bg-[#BCE3D0] dark:text-[#192D31]"
          >
            <Plus className="h-4 w-4" /> Add Product
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-xl border border-[#E6ECE9] bg-white p-4 dark:border-[#35565D] dark:bg-[#233E44]">
          <div className="text-xs font-medium text-[#5A747A] dark:text-[#9EC4B2]">Total Products</div>
          <div className="mt-1.5 font-mono-num text-2xl font-bold text-[#1A3338] dark:text-[#DDEFE3]">
            {stats.totalProducts}
          </div>
        </div>
        <div className="rounded-xl border border-[#E6ECE9] bg-white p-4 dark:border-[#35565D] dark:bg-[#233E44]">
          <div className="text-xs font-medium text-[#5A747A] dark:text-[#9EC4B2]">Total Stock Units</div>
          <div className="mt-1.5 font-mono-num text-2xl font-bold text-[#1A3338] dark:text-[#DDEFE3]">
            {stats.totalUnits}
          </div>
        </div>
        <div className="rounded-xl border border-[#E6ECE9] bg-white p-4 dark:border-[#35565D] dark:bg-[#233E44]">
          <div className="text-xs font-medium text-[#5A747A] dark:text-[#9EC4B2]">Low / Out of Stock</div>
          <div className="mt-1.5 font-mono-num text-2xl font-bold text-[#A15C07] dark:text-[#F4C982]">
            {stats.lowOrOut}
          </div>
        </div>
        <div className="rounded-xl border border-[#E6ECE9] bg-white p-4 dark:border-[#35565D] dark:bg-[#233E44]">
          <div className="text-xs font-medium text-[#5A747A] dark:text-[#9EC4B2]">Est. Inventory Value</div>
          <div className="mt-1.5 font-mono-num text-2xl font-bold text-[#1A3338] dark:text-[#DDEFE3]">
            {formatCurrency(stats.estValue, shop.currency)}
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

      {/* Table Card */}
      <div className="rounded-2xl border border-[#E6ECE9] bg-white p-5 dark:border-[#35565D] dark:bg-[#233E44]">
        <div className="flex flex-col gap-3 md:flex-row md:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B858B]" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search product name or SKU..."
              aria-label="Search inventory"
              className="w-full rounded-lg border border-[#DCE6E1] bg-white py-2 pl-9 pr-3 text-sm text-[#1A3338] focus:border-[#2A484E] focus:outline-none dark:border-[#35565D] dark:bg-[#1B3136] dark:text-[#DDEFE3]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter by category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="rounded-lg border border-[#DCE6E1] bg-white px-3 py-2 text-xs font-medium text-[#1A3338] dark:border-[#35565D] dark:bg-[#1B3136] dark:text-[#DDEFE3]"
            >
              {categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat === 'all' ? 'All categories' : cat}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by stock status"
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(e.target.value as 'all' | 'in_stock' | 'low_stock' | 'out_of_stock')
              }
              className="rounded-lg border border-[#DCE6E1] bg-white px-3 py-2 text-xs font-medium text-[#1A3338] dark:border-[#35565D] dark:bg-[#1B3136] dark:text-[#DDEFE3]"
            >
              <option value="all">All status</option>
              <option value="in_stock">In Stock</option>
              <option value="low_stock">Low Stock</option>
              <option value="out_of_stock">Out of Stock</option>
            </select>

            <select
              aria-label="Sort products"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'name' | 'stock_asc' | 'price_desc')}
              className="rounded-lg border border-[#DCE6E1] bg-white px-3 py-2 text-xs font-medium text-[#1A3338] dark:border-[#35565D] dark:bg-[#1B3136] dark:text-[#DDEFE3]"
            >
              <option value="name">Sort: Name</option>
              <option value="stock_asc">Sort: Lowest stock</option>
              <option value="price_desc">Sort: Highest price</option>
            </select>
          </div>
        </div>

        <div className="mt-5 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-[#E6ECE9] text-xs font-semibold text-[#607A80] dark:border-[#35565D] dark:text-[#9EC4B2]">
                <th className="pb-3 pr-3">Product</th>
                <th className="pb-3 pr-3">Category</th>
                <th className="pb-3 pr-3">SKU</th>
                <th className="pb-3 pr-3 text-right">Qty</th>
                <th className="pb-3 pr-3 text-right">Buy</th>
                <th className="pb-3 pr-3 text-right">Sell</th>
                <th className="pb-3 pr-3 text-right">Min</th>
                <th className="pb-3 pr-3">Status</th>
                <th className="pb-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF3F0] dark:divide-[#2F5057]">
              {loading ? (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-sm text-[#607A80]">
                    Loading inventory...
                  </td>
                </tr>
              ) : filteredProducts.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-sm text-[#607A80]">
                    No products match your filter.
                  </td>
                </tr>
              ) : (
                filteredProducts.map((p) => {
                  const status =
                    p.stock_quantity <= 0
                      ? { label: 'Out of Stock', cls: 'text-[#C23B2B] dark:text-[#F4A69D]' }
                      : p.stock_quantity <= p.low_stock_threshold
                        ? { label: 'Low Stock', cls: 'text-[#A15C07] dark:text-[#F4C982]' }
                        : { label: 'In Stock', cls: 'text-[#1E7E5A] dark:text-[#8EE0B9]' };

                  return (
                    <tr key={p.id} className="hover:bg-[#F7FAF8] dark:hover:bg-[#29484F]">
                      <td className="py-3 pr-3 font-semibold text-[#1A3338] dark:text-[#DDEFE3]">
                        {p.name}
                      </td>
                      <td className="py-3 pr-3 text-xs text-[#546E74] dark:text-[#B4D1C2]">
                        {p.category}
                      </td>
                      <td className="py-3 pr-3 font-mono-num text-xs text-[#607A80] dark:text-[#9EC4B2]">
                        {p.sku || '—'}
                      </td>
                      <td className="py-3 pr-3 text-right font-mono-num font-bold text-[#1A3338] dark:text-[#DDEFE3]">
                        {p.stock_quantity} {p.unit}
                      </td>
                      <td className="py-3 pr-3 text-right font-mono-num text-xs text-[#546E74] dark:text-[#B4D1C2]">
                        {p.purchase_price !== null
                          ? formatCurrency(p.purchase_price, shop.currency)
                          : '—'}
                      </td>
                      <td className="py-3 pr-3 text-right font-mono-num font-semibold text-[#1A3338] dark:text-[#DDEFE3]">
                        {formatCurrency(p.selling_price, shop.currency)}
                      </td>
                      <td className="py-3 pr-3 text-right font-mono-num text-xs text-[#607A80] dark:text-[#9EC4B2]">
                        {p.low_stock_threshold}
                      </td>
                      <td className={`py-3 pr-3 text-xs font-semibold ${status.cls}`}>
                        {status.label}
                      </td>
                      <td className="py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setStockTarget(p);
                              setStockDelta('10');
                              setStockMode('add');
                              setStockError(null);
                            }}
                            aria-label={`Adjust stock for ${p.name}`}
                            title="Adjust stock"
                            className="rounded-lg border border-[#DCE6E1] p-1.5 text-[#2A484E] hover:bg-[#EAF5EE] cursor-pointer dark:border-[#3A5D64] dark:text-[#BCE3D0]"
                          >
                            <SlidersHorizontal className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditModal(p)}
                            aria-label={`Edit ${p.name}`}
                            title="Edit product"
                            className="rounded-lg border border-[#DCE6E1] p-1.5 text-[#2A484E] hover:bg-[#EAF5EE] cursor-pointer dark:border-[#3A5D64] dark:text-[#BCE3D0]"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteProduct(p)}
                            aria-label={`Delete ${p.name}`}
                            title="Delete product"
                            className="rounded-lg border border-[#DCE6E1] p-1.5 text-[#A62B1E] hover:bg-[#FDECEB] cursor-pointer dark:border-[#3A5D64] dark:text-[#F4A69D]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Product Modal */}
      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={editingProduct ? 'Edit Product' : 'Add Product'}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
        >
          <div className="w-full max-w-lg rounded-2xl border border-[#DCE6E1] bg-white p-6 dark:border-[#35565D] dark:bg-[#233E44]">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-[#1A3338] dark:text-[#DDEFE3]">
                {editingProduct ? `Edit ${editingProduct.name}` : 'Add Product'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close modal"
                className="rounded-lg p-1 text-[#607A80] hover:bg-[#EEF4F0] cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {formError && (
              <div
                role="alert"
                className="mt-3 rounded-lg border border-[#F2C6C2] bg-[#FDECEB] px-3.5 py-2 text-xs text-[#A62B1E]"
              >
                {formError}
              </div>
            )}

            <form onSubmit={handleSaveProduct} className="mt-4 space-y-3.5">
              <div>
                <label htmlFor="prod-name" className="block text-xs font-semibold text-[#1A3338] dark:text-[#DDEFE3]">
                  Product name
                </label>
                <input
                  id="prod-name"
                  type="text"
                  required
                  value={formState.name}
                  onChange={(e) => setFormState({ ...formState, name: e.target.value })}
                  placeholder="e.g. Tata Salt 1kg"
                  className="mt-1 w-full rounded-lg border border-[#D4E0DA] bg-white px-3 py-2 text-sm text-[#1A3338] dark:border-[#3A5D64] dark:bg-[#1B3136] dark:text-[#DDEFE3]"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label htmlFor="prod-cat" className="block text-xs font-semibold text-[#1A3338] dark:text-[#DDEFE3]">
                    Category
                  </label>
                  <select
                    id="prod-cat"
                    value={formState.category}
                    onChange={(e) => setFormState({ ...formState, category: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-[#D4E0DA] bg-white px-2.5 py-2 text-sm text-[#1A3338] dark:border-[#3A5D64] dark:bg-[#1B3136] dark:text-[#DDEFE3]"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="prod-sku" className="block text-xs font-semibold text-[#1A3338] dark:text-[#DDEFE3]">
                    SKU (optional)
                  </label>
                  <input
                    id="prod-sku"
                    type="text"
                    value={formState.sku}
                    onChange={(e) => setFormState({ ...formState, sku: e.target.value })}
                    placeholder="GR-011"
                    className="mt-1 w-full rounded-lg border border-[#D4E0DA] bg-white px-3 py-2 text-sm text-[#1A3338] dark:border-[#3A5D64] dark:bg-[#1B3136] dark:text-[#DDEFE3]"
                  />
                </div>
                <div>
                  <label htmlFor="prod-unit" className="block text-xs font-semibold text-[#1A3338] dark:text-[#DDEFE3]">
                    Unit
                  </label>
                  <select
                    id="prod-unit"
                    value={formState.unit}
                    onChange={(e) => setFormState({ ...formState, unit: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-[#D4E0DA] bg-white px-2.5 py-2 text-sm text-[#1A3338] dark:border-[#3A5D64] dark:bg-[#1B3136] dark:text-[#DDEFE3]"
                  >
                    {UNITS.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="prod-buy" className="block text-xs font-semibold text-[#1A3338] dark:text-[#DDEFE3]">
                    Purchase price (₹)
                  </label>
                  <input
                    id="prod-buy"
                    type="number"
                    step="0.01"
                    min="0"
                    value={formState.purchase_price}
                    onChange={(e) => setFormState({ ...formState, purchase_price: e.target.value })}
                    placeholder="20"
                    className="mt-1 w-full rounded-lg border border-[#D4E0DA] bg-white px-3 py-2 text-sm text-[#1A3338] dark:border-[#3A5D64] dark:bg-[#1B3136] dark:text-[#DDEFE3]"
                  />
                </div>
                <div>
                  <label htmlFor="prod-sell" className="block text-xs font-semibold text-[#1A3338] dark:text-[#DDEFE3]">
                    Selling price (₹)
                  </label>
                  <input
                    id="prod-sell"
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={formState.selling_price}
                    onChange={(e) => setFormState({ ...formState, selling_price: e.target.value })}
                    placeholder="28"
                    className="mt-1 w-full rounded-lg border border-[#D4E0DA] bg-white px-3 py-2 text-sm text-[#1A3338] dark:border-[#3A5D64] dark:bg-[#1B3136] dark:text-[#DDEFE3]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="prod-qty" className="block text-xs font-semibold text-[#1A3338] dark:text-[#DDEFE3]">
                    Stock quantity
                  </label>
                  <input
                    id="prod-qty"
                    type="number"
                    step="0.001"
                    min="0"
                    required
                    value={formState.stock_quantity}
                    onChange={(e) => setFormState({ ...formState, stock_quantity: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-[#D4E0DA] bg-white px-3 py-2 text-sm text-[#1A3338] dark:border-[#3A5D64] dark:bg-[#1B3136] dark:text-[#DDEFE3]"
                  />
                </div>
                <div>
                  <label htmlFor="prod-min" className="block text-xs font-semibold text-[#1A3338] dark:text-[#DDEFE3]">
                    Low stock alert threshold
                  </label>
                  <input
                    id="prod-min"
                    type="number"
                    step="0.001"
                    min="0"
                    required
                    value={formState.low_stock_threshold}
                    onChange={(e) =>
                      setFormState({ ...formState, low_stock_threshold: e.target.value })
                    }
                    className="mt-1 w-full rounded-lg border border-[#D4E0DA] bg-white px-3 py-2 text-sm text-[#1A3338] dark:border-[#3A5D64] dark:bg-[#1B3136] dark:text-[#DDEFE3]"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-lg border border-[#DCE6E1] px-4 py-2 text-xs font-semibold text-[#4F686E] hover:bg-[#F3F8F5] cursor-pointer dark:border-[#3A5D64] dark:text-[#B4D1C2]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-[#2A484E] px-5 py-2 text-xs font-semibold text-white hover:bg-[#1E353A] disabled:opacity-60 cursor-pointer dark:bg-[#BCE3D0] dark:text-[#192D31]"
                >
                  {saving ? 'Saving...' : editingProduct ? 'Save Changes' : 'Save Product'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Quick Stock Adjustment Modal */}
      {stockTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Adjust stock for ${stockTarget.name}`}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
        >
          <div className="w-full max-w-sm rounded-2xl border border-[#DCE6E1] bg-white p-6 dark:border-[#35565D] dark:bg-[#233E44]">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-[#1A3338] dark:text-[#DDEFE3]">
                Adjust Stock · {stockTarget.name}
              </h2>
              <button
                type="button"
                onClick={() => setStockTarget(null)}
                aria-label="Close stock modal"
                className="rounded-lg p-1 text-[#607A80] hover:bg-[#EEF4F0] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-1 text-xs text-[#546E74] dark:text-[#9EC4B2]">
              Current stock:{' '}
              <strong className="font-mono-num">
                {stockTarget.stock_quantity} {stockTarget.unit}
              </strong>
            </p>

            {stockError && (
              <div
                role="alert"
                className="mt-3 rounded-lg border border-[#F2C6C2] bg-[#FDECEB] px-3 py-2 text-xs text-[#A62B1E]"
              >
                {stockError}
              </div>
            )}

            <form onSubmit={handleAdjustStockSubmit} className="mt-4 space-y-4">
              <div className="grid grid-cols-2 gap-2 rounded-lg bg-[#EEF4F0] p-1 dark:bg-[#1B3136]">
                <button
                  type="button"
                  onClick={() => setStockMode('add')}
                  className={`rounded-md py-1.5 text-xs font-semibold cursor-pointer ${
                    stockMode === 'add' ? 'bg-[#2A484E] text-white' : 'text-[#4F686E]'
                  }`}
                >
                  + Add Stock
                </button>
                <button
                  type="button"
                  onClick={() => setStockMode('reduce')}
                  className={`rounded-md py-1.5 text-xs font-semibold cursor-pointer ${
                    stockMode === 'reduce' ? 'bg-[#A62B1E] text-white' : 'text-[#4F686E]'
                  }`}
                >
                  - Reduce Stock
                </button>
              </div>

              <div>
                <label htmlFor="stock-delta" className="block text-xs font-semibold text-[#1A3338] dark:text-[#DDEFE3]">
                  Quantity ({stockTarget.unit})
                </label>
                <input
                  id="stock-delta"
                  type="number"
                  step="0.001"
                  min="0.001"
                  required
                  value={stockDelta}
                  onChange={(e) => setStockDelta(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#D4E0DA] bg-white px-3 py-2 text-sm text-[#1A3338] dark:border-[#3A5D64] dark:bg-[#1B3136] dark:text-[#DDEFE3]"
                />
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setStockTarget(null)}
                  className="rounded-lg border border-[#DCE6E1] px-4 py-2 text-xs font-semibold text-[#4F686E] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-[#2A484E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1E353A] cursor-pointer dark:bg-[#BCE3D0] dark:text-[#192D31]"
                >
                  {saving ? 'Updating...' : 'Update Stock'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
