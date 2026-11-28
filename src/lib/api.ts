import type {
  CustomerKhataSummary,
  DashboardSummary,
  Expense,
  KhataTransaction,
  PaymentMethod,
  PaymentStatus,
  PreferredLanguage,
  Product,
  Profile,
  Sale,
  SalesChartPoint,
  Shop,
  TopProductMetric,
  VoiceCommandRecord,
} from '../types/dukaan';

const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');

export class ApiClientError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

let activeAccessToken: string | null = null;

export function setApiAccessToken(token: string | null): void {
  activeAccessToken = token;
}

export function generateIdempotencyKey(prefix = 'op'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

async function request<T>(
  path: string,
  options: {
    method?: string;
    body?: unknown;
    idempotencyKey?: string;
    tokenOverride?: string | null;
  } = {},
): Promise<T> {
  const token = options.tokenOverride !== undefined ? options.tokenOverride : activeAccessToken;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (options.idempotencyKey) {
    headers['X-Idempotency-Key'] = options.idempotencyKey;
  }

  const res = await fetch(`${API_BASE}/api${path}`, {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const json = (await res.json().catch(() => null)) as
    | { success: boolean; data?: T; error?: { code?: string; message?: string } }
    | null;

  if (!res.ok || !json?.success) {
    throw new ApiClientError(
      res.status,
      json?.error?.code || 'REQUEST_FAILED',
      json?.error?.message || `Request failed with status ${res.status}`,
    );
  }

  return json.data as T;
}

export interface HealthStatus {
  status: string;
  mode: 'supabase' | 'demo';
  supabase_configured: boolean;
  gemini_configured: boolean;
  timestamp: string;
}

export interface KhataOverviewResponse {
  summary: {
    total_outstanding: number;
    customers_with_balance: number;
    total_credit: number;
    total_payments: number;
  };
  customers: CustomerKhataSummary[];
}

export interface VoiceCommandResponse {
  command: VoiceCommandRecord;
  reply: string;
  status: VoiceCommandRecord['execution_status'];
  requires_confirmation?: boolean;
  confirmation_prompt?: string;
  verified_data?: Record<string, unknown>;
}

export interface LowStockProductWithRestock extends Product {
  suggested_order_qty: number;
}

export interface DemoSessionResponse {
  mode: 'supabase' | 'demo';
  access_token?: string;
  refresh_token?: string;
  demo_token?: string;
}

export const api = {
  getHealth: () => request<HealthStatus>('/health', { tokenOverride: null }),
  enterDemoSession: () =>
    request<DemoSessionResponse>('/auth/demo', { method: 'POST', tokenOverride: null }),

  getProfile: () => request<Profile>('/profile'),
  updateProfile: (payload: { full_name: string; phone?: string | null }) =>
    request<Profile>('/profile', { method: 'PUT', body: payload }),

  getShop: () => request<Shop | null>('/shop'),
  createShop: (payload: {
    shop_name: string;
    address?: string;
    phone?: string;
    preferred_language?: PreferredLanguage;
    currency?: string;
  }) => request<Shop>('/shop', { method: 'POST', body: payload }),
  updateShop: (payload: Partial<Shop>) =>
    request<Shop>('/shop', { method: 'PUT', body: payload }),

  getProducts: () => request<Product[]>('/products'),
  getLowStockProducts: () => request<Product[]>('/products/low-stock'),
  createProduct: (payload: {
    name: string;
    description?: string;
    category?: string;
    sku?: string | null;
    barcode?: string | null;
    purchase_price?: number | null;
    selling_price: number;
    stock_quantity: number;
    low_stock_threshold: number;
    unit: string;
  }) => request<Product>('/products', { method: 'POST', body: payload }),
  updateProduct: (id: string, payload: Partial<Product>) =>
    request<Product>(`/products/${id}`, { method: 'PUT', body: payload }),
  adjustStock: (id: string, delta: number, idempotencyKey?: string) =>
    request<{ product: Product; delta: number; duplicate: boolean }>(`/products/${id}/stock`, {
      method: 'POST',
      body: { delta },
      idempotencyKey: idempotencyKey || generateIdempotencyKey('stock'),
    }),
  deleteProduct: (id: string) =>
    request<{ deleted: boolean; id: string }>(`/products/${id}`, { method: 'DELETE' }),

  getCustomers: () => request<CustomerKhataSummary[]>('/customers'),
  createCustomer: (payload: { name: string; phone?: string | null; address?: string }) =>
    request<CustomerKhataSummary>('/customers', { method: 'POST', body: payload }),
  updateCustomer: (id: string, payload: { name?: string; phone?: string | null; address?: string }) =>
    request<CustomerKhataSummary>(`/customers/${id}`, { method: 'PUT', body: payload }),

  getSales: () => request<Sale[]>('/sales'),
  createSale: (
    payload: {
      customer_id?: string | null;
      items: Array<{ product_id: string; quantity: number }>;
      discount?: number;
      payment_method: PaymentMethod;
      payment_status: PaymentStatus;
      notes?: string;
    },
    idempotencyKey?: string,
  ) =>
    request<{ sale: Sale; duplicate: boolean }>('/sales', {
      method: 'POST',
      body: payload,
      idempotencyKey: idempotencyKey || generateIdempotencyKey('sale'),
    }),

  getKhataOverview: () => request<KhataOverviewResponse>('/khata'),
  addKhataCredit: (
    payload: { customer_id: string; amount: number; description?: string },
    idempotencyKey?: string,
  ) =>
    request<{
      transaction: KhataTransaction;
      total_credit: number;
      total_payments: number;
      outstanding_balance: number;
      duplicate: boolean;
    }>('/khata/credit', {
      method: 'POST',
      body: payload,
      idempotencyKey: idempotencyKey || generateIdempotencyKey('credit'),
    }),
  recordKhataPayment: (
    payload: { customer_id: string; amount: number; description?: string },
    idempotencyKey?: string,
  ) =>
    request<{
      transaction: KhataTransaction;
      total_credit: number;
      total_payments: number;
      outstanding_balance: number;
      duplicate: boolean;
    }>('/khata/payment', {
      method: 'POST',
      body: payload,
      idempotencyKey: idempotencyKey || generateIdempotencyKey('payment'),
    }),
  getKhataHistory: (customerId: string) =>
    request<KhataTransaction[]>(`/khata/customer/${customerId}/history`),

  getExpenses: () => request<Expense[]>('/expenses'),
  createExpense: (payload: {
    title: string;
    category: string;
    amount: number;
    description?: string;
    expense_date?: string;
  }) => request<Expense>('/expenses', { method: 'POST', body: payload }),
  updateExpense: (id: string, payload: Partial<Expense>) =>
    request<Expense>(`/expenses/${id}`, { method: 'PUT', body: payload }),
  deleteExpense: (id: string) =>
    request<{ deleted: boolean; id: string }>(`/expenses/${id}`, { method: 'DELETE' }),

  getDashboardSummary: (days = 7) => request<DashboardSummary>(`/dashboard/summary?days=${days}`),
  getSalesChart: (days = 7) => request<SalesChartPoint[]>(`/dashboard/sales-chart?days=${days}`),
  getTopProducts: (days = 7) => request<TopProductMetric[]>(`/dashboard/top-products?days=${days}`),
  getDashboardLowStock: () => request<LowStockProductWithRestock[]>('/dashboard/low-stock'),
  getPendingPayments: () => request<CustomerKhataSummary[]>('/dashboard/pending-payments'),

  getVoiceHistory: () => request<VoiceCommandRecord[]>('/voice/history'),
  sendVoiceCommand: (
    payload: { text: string; language: PreferredLanguage; confirmed?: boolean },
    idempotencyKey?: string,
  ) =>
    request<VoiceCommandResponse>('/voice/command', {
      method: 'POST',
      body: payload,
      idempotencyKey: idempotencyKey || generateIdempotencyKey('voice'),
    }),
};
