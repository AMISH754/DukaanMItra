import type { AuthContext } from '../middleware/auth.ts';
import type {
  CustomerKhataSummary,
  DashboardSummary,
  Expense,
  KhataTransaction,
  PaymentMethod,
  PaymentStatus,
  Product,
  Profile,
  Sale,
  SalesChartPoint,
  Shop,
  TopProductMetric,
  VoiceCommandRecord,
} from '../../src/types/dukaan.ts';
import { attachRunningBalances, roundMoney } from './domainLogic.ts';
import { demoStore } from './demoStore.ts';

export class AppError extends Error {
  statusCode: number;
  code: string;

  constructor(statusCode: number, code: string, message: string) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

function mapSupabaseError(error: { code?: string; message?: string; details?: string }): AppError {
  const msg = error.message || 'Database operation failed.';
  if (error.code === '23505') {
    return new AppError(409, 'DUPLICATE_RECORD', msg.includes('sku') ? 'A product with this SKU already exists in your shop.' : msg);
  }
  if (error.code === 'P0001') {
    return new AppError(400, 'INSUFFICIENT_STOCK', msg);
  }
  if (error.code === '22023' || error.code === '23514') {
    return new AppError(400, 'VALIDATION_ERROR', msg);
  }
  if (error.code === '23503') {
    return new AppError(409, 'REFERENTIAL_INTEGRITY', msg);
  }
  if (error.code === '42501') {
    return new AppError(403, 'FORBIDDEN', msg);
  }
  if (error.code === 'PGRST116') {
    return new AppError(404, 'NOT_FOUND', 'Requested record was not found.');
  }
  return new AppError(500, 'DATABASE_ERROR', msg);
}

function mapDemoError(err: unknown): AppError {
  if (err instanceof AppError) return err;
  const e = err as Error & { code?: string };
  const code = e?.code || 'INTERNAL_ERROR';
  if (code === 'NOT_FOUND') return new AppError(404, code, e.message);
  if (code === 'DUPLICATE_SKU' || code === 'CONFLICT') return new AppError(409, code, e.message);
  if (code === 'INSUFFICIENT_STOCK' || code === 'VALIDATION_ERROR') {
    return new AppError(400, code, e.message);
  }
  return new AppError(500, code, e?.message || 'Unexpected error');
}

function toNumber(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function normalizeProduct(row: Record<string, unknown>): Product {
  return {
    id: String(row.id),
    shop_id: String(row.shop_id),
    name: String(row.name),
    description: String(row.description ?? ''),
    category: String(row.category ?? 'Grocery'),
    sku: row.sku ? String(row.sku) : null,
    barcode: row.barcode ? String(row.barcode) : null,
    purchase_price: row.purchase_price !== null && row.purchase_price !== undefined ? toNumber(row.purchase_price) : null,
    selling_price: toNumber(row.selling_price),
    stock_quantity: toNumber(row.stock_quantity),
    low_stock_threshold: toNumber(row.low_stock_threshold),
    unit: String(row.unit ?? 'piece'),
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

export const dataService = {
  async getProfile(auth: AuthContext): Promise<Profile> {
    if (auth.isDemo) {
      const profile = demoStore.getProfile(auth.userId);
      if (!profile) throw new AppError(404, 'NOT_FOUND', 'Profile not found');
      return profile;
    }

    const { data, error } = await auth.supabase!
      .from('profiles')
      .select('*')
      .eq('id', auth.userId)
      .maybeSingle();

    if (error) throw mapSupabaseError(error);
    if (data) return data as Profile;

    // Auto-create profile if auth trigger didn't run on an older account
    const { data: created, error: insertError } = await auth.supabase!
      .from('profiles')
      .insert({
        id: auth.userId,
        full_name: auth.email?.split('@')[0] || 'Shop Owner',
        email: auth.email,
      })
      .select('*')
      .single();

    if (insertError) throw mapSupabaseError(insertError);
    return created as Profile;
  },

  async updateProfile(auth: AuthContext, patch: { full_name: string; phone?: string | null }): Promise<Profile> {
    if (auth.isDemo) {
      return demoStore.updateProfile(auth.userId, patch);
    }

    const { data, error } = await auth.supabase!
      .from('profiles')
      .upsert(
        {
          id: auth.userId,
          full_name: patch.full_name,
          phone: patch.phone ?? null,
          email: auth.email,
        },
        { onConflict: 'id' },
      )
      .select('*')
      .single();

    if (error) throw mapSupabaseError(error);
    return data as Profile;
  },

  async getShop(auth: AuthContext): Promise<Shop | null> {
    if (auth.isDemo) {
      return demoStore.getShopByOwner(auth.userId);
    }

    const { data, error } = await auth.supabase!
      .from('shops')
      .select('*')
      .eq('owner_id', auth.userId)
      .order('created_at', { ascending: true })
      .limit(1)
      .maybeSingle();

    if (error) throw mapSupabaseError(error);
    return (data as Shop | null) ?? null;
  },

  async createShop(
    auth: AuthContext,
    input: {
      shop_name: string;
      address: string;
      phone: string;
      preferred_language: 'Hindi' | 'English' | 'Hinglish';
      currency: string;
    },
  ): Promise<Shop> {
    if (auth.isDemo) {
      return demoStore.createShop(auth.userId, input);
    }

    // Ensure profile exists before referencing owner_id
    await this.getProfile(auth);

    const { data, error } = await auth.supabase!
      .from('shops')
      .insert({
        owner_id: auth.userId,
        ...input,
      })
      .select('*')
      .single();

    if (error) throw mapSupabaseError(error);
    return data as Shop;
  },

  async updateShop(
    auth: AuthContext,
    shopId: string,
    patch: Partial<{
      shop_name: string;
      address: string;
      phone: string;
      preferred_language: 'Hindi' | 'English' | 'Hinglish';
      currency: string;
    }>,
  ): Promise<Shop> {
    if (auth.isDemo) {
      return demoStore.updateShop(shopId, patch);
    }

    const { data, error } = await auth.supabase!
      .from('shops')
      .update(patch)
      .eq('id', shopId)
      .eq('owner_id', auth.userId)
      .select('*')
      .single();

    if (error) throw mapSupabaseError(error);
    return data as Shop;
  },

  async listProducts(auth: AuthContext, shopId: string): Promise<Product[]> {
    if (auth.isDemo) return demoStore.listProducts(shopId);

    const { data, error } = await auth.supabase!
      .from('products')
      .select('*')
      .eq('shop_id', shopId)
      .order('name', { ascending: true });

    if (error) throw mapSupabaseError(error);
    return (data || []).map((row) => normalizeProduct(row as Record<string, unknown>));
  },

  async getProduct(auth: AuthContext, shopId: string, productId: string): Promise<Product> {
    if (auth.isDemo) {
      const p = demoStore.getProduct(shopId, productId);
      if (!p) throw new AppError(404, 'NOT_FOUND', 'Product not found');
      return p;
    }

    const { data, error } = await auth.supabase!
      .from('products')
      .select('*')
      .eq('shop_id', shopId)
      .eq('id', productId)
      .maybeSingle();

    if (error) throw mapSupabaseError(error);
    if (!data) throw new AppError(404, 'NOT_FOUND', 'Product not found');
    return normalizeProduct(data as Record<string, unknown>);
  },

  async createProduct(
    auth: AuthContext,
    shopId: string,
    input: Omit<Product, 'id' | 'shop_id' | 'created_at' | 'updated_at'>,
  ): Promise<Product> {
    if (auth.isDemo) {
      try {
        return demoStore.createProduct(shopId, input);
      } catch (e) {
        throw mapDemoError(e);
      }
    }

    const { data, error } = await auth.supabase!
      .from('products')
      .insert({
        shop_id: shopId,
        ...input,
      })
      .select('*')
      .single();

    if (error) throw mapSupabaseError(error);
    return normalizeProduct(data as Record<string, unknown>);
  },

  async updateProduct(
    auth: AuthContext,
    shopId: string,
    productId: string,
    patch: Partial<Omit<Product, 'id' | 'shop_id' | 'created_at' | 'updated_at'>>,
  ): Promise<Product> {
    if (auth.isDemo) {
      try {
        return demoStore.updateProduct(shopId, productId, patch);
      } catch (e) {
        throw mapDemoError(e);
      }
    }

    const { data, error } = await auth.supabase!
      .from('products')
      .update(patch)
      .eq('id', productId)
      .eq('shop_id', shopId)
      .select('*')
      .single();

    if (error) throw mapSupabaseError(error);
    return normalizeProduct(data as Record<string, unknown>);
  },

  async deleteProduct(auth: AuthContext, shopId: string, productId: string): Promise<void> {
    if (auth.isDemo) {
      try {
        demoStore.deleteProduct(shopId, productId);
        return;
      } catch (e) {
        throw mapDemoError(e);
      }
    }

    const { error } = await auth.supabase!
      .from('products')
      .delete()
      .eq('id', productId)
      .eq('shop_id', shopId);

    if (error) throw mapSupabaseError(error);
  },

  async adjustProductStock(
    auth: AuthContext,
    shopId: string,
    productId: string,
    delta: number,
    idempotencyKey?: string,
  ): Promise<{ product: Product; delta: number; duplicate: boolean }> {
    if (auth.isDemo) {
      try {
        return demoStore.adjustProductStock(shopId, productId, delta, idempotencyKey);
      } catch (e) {
        throw mapDemoError(e);
      }
    }

    const { data, error } = await auth.supabase!.rpc('adjust_product_stock_atomic', {
      p_shop_id: shopId,
      p_product_id: productId,
      p_delta: delta,
      p_idempotency_key: idempotencyKey ?? null,
    });

    if (error) throw mapSupabaseError(error);
    const payload = data as { product: Record<string, unknown>; delta: number; duplicate: boolean };
    return {
      product: normalizeProduct(payload.product),
      delta: toNumber(payload.delta),
      duplicate: Boolean(payload.duplicate),
    };
  },

  async listLowStockProducts(auth: AuthContext, shopId: string): Promise<Product[]> {
    const all = await this.listProducts(auth, shopId);
    return all
      .filter((p) => p.stock_quantity <= p.low_stock_threshold)
      .sort((a, b) => a.stock_quantity - b.stock_quantity);
  },

  async listCustomers(auth: AuthContext, shopId: string): Promise<CustomerKhataSummary[]> {
    if (auth.isDemo) return demoStore.listCustomers(shopId);

    const { data, error } = await auth.supabase!
      .from('customer_khata_balances')
      .select('*')
      .eq('shop_id', shopId)
      .order('outstanding_balance', { ascending: false });

    if (error) throw mapSupabaseError(error);
    return (data || []).map((row: Record<string, unknown>) => ({
      id: String(row.customer_id),
      shop_id: String(row.shop_id),
      name: String(row.name),
      phone: row.phone ? String(row.phone) : null,
      address: String(row.address ?? ''),
      total_credit: toNumber(row.total_credit),
      total_payments: toNumber(row.total_payments),
      outstanding_balance: toNumber(row.outstanding_balance),
      last_transaction_at: row.last_transaction_at ? String(row.last_transaction_at) : null,
      transaction_count: toNumber(row.transaction_count),
      created_at: row.last_transaction_at ? String(row.last_transaction_at) : new Date().toISOString(),
      updated_at: row.last_transaction_at ? String(row.last_transaction_at) : new Date().toISOString(),
    }));
  },

  async getCustomer(auth: AuthContext, shopId: string, customerId: string): Promise<CustomerKhataSummary> {
    if (auth.isDemo) {
      const c = demoStore.getCustomer(shopId, customerId);
      if (!c) throw new AppError(404, 'NOT_FOUND', 'Customer not found');
      return c;
    }

    const { data, error } = await auth.supabase!
      .from('customer_khata_balances')
      .select('*')
      .eq('shop_id', shopId)
      .eq('customer_id', customerId)
      .maybeSingle();

    if (error) throw mapSupabaseError(error);
    if (!data) throw new AppError(404, 'NOT_FOUND', 'Customer not found');
    const row = data as Record<string, unknown>;
    return {
      id: String(row.customer_id),
      shop_id: String(row.shop_id),
      name: String(row.name),
      phone: row.phone ? String(row.phone) : null,
      address: String(row.address ?? ''),
      total_credit: toNumber(row.total_credit),
      total_payments: toNumber(row.total_payments),
      outstanding_balance: toNumber(row.outstanding_balance),
      last_transaction_at: row.last_transaction_at ? String(row.last_transaction_at) : null,
      transaction_count: toNumber(row.transaction_count),
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
  },

  async createCustomer(
    auth: AuthContext,
    shopId: string,
    input: { name: string; phone: string | null; address: string },
  ): Promise<CustomerKhataSummary> {
    if (auth.isDemo) return demoStore.createCustomer(shopId, input);

    const { data, error } = await auth.supabase!
      .from('customers')
      .insert({ shop_id: shopId, ...input })
      .select('*')
      .single();

    if (error) throw mapSupabaseError(error);
    const row = data as Record<string, unknown>;
    return {
      id: String(row.id),
      shop_id: String(row.shop_id),
      name: String(row.name),
      phone: row.phone ? String(row.phone) : null,
      address: String(row.address ?? ''),
      total_credit: 0,
      total_payments: 0,
      outstanding_balance: 0,
      last_transaction_at: null,
      transaction_count: 0,
      created_at: String(row.created_at),
      updated_at: String(row.updated_at),
    };
  },

  async updateCustomer(
    auth: AuthContext,
    shopId: string,
    customerId: string,
    patch: Partial<{ name: string; phone: string | null; address: string }>,
  ): Promise<CustomerKhataSummary> {
    if (auth.isDemo) {
      try {
        return demoStore.updateCustomer(shopId, customerId, patch);
      } catch (e) {
        throw mapDemoError(e);
      }
    }

    const { error } = await auth.supabase!
      .from('customers')
      .update(patch)
      .eq('id', customerId)
      .eq('shop_id', shopId)
      .select('id')
      .single();

    if (error) throw mapSupabaseError(error);
    return this.getCustomer(auth, shopId, customerId);
  },

  async listSales(auth: AuthContext, shopId: string): Promise<Sale[]> {
    if (auth.isDemo) return demoStore.listSales(shopId);

    const { data, error } = await auth.supabase!
      .from('sales')
      .select(
        '*, customers(name), sale_items(id, sale_id, shop_id, product_id, product_name_snapshot, quantity, unit_price, purchase_price_snapshot, subtotal, created_at)',
      )
      .eq('shop_id', shopId)
      .order('created_at', { ascending: false })
      .limit(100);

    if (error) throw mapSupabaseError(error);
    return (data || []).map((row: Record<string, unknown>) => {
      const cust = row.customers as { name?: string } | null;
      const itemsRaw = (row.sale_items as Array<Record<string, unknown>> | null) || [];
      return {
        id: String(row.id),
        shop_id: String(row.shop_id),
        customer_id: row.customer_id ? String(row.customer_id) : null,
        customer_name: cust?.name ?? null,
        sale_number: String(row.sale_number ?? `S-${String(row.id).slice(0, 6)}`),
        total_amount: toNumber(row.total_amount),
        discount: toNumber(row.discount),
        payment_method: row.payment_method as PaymentMethod,
        payment_status: row.payment_status as PaymentStatus,
        notes: String(row.notes ?? ''),
        created_at: String(row.created_at),
        items: itemsRaw.map((i) => ({
          id: String(i.id),
          sale_id: String(i.sale_id),
          shop_id: String(i.shop_id),
          product_id: String(i.product_id),
          product_name_snapshot: String(i.product_name_snapshot),
          quantity: toNumber(i.quantity),
          unit_price: toNumber(i.unit_price),
          purchase_price_snapshot:
            i.purchase_price_snapshot !== null && i.purchase_price_snapshot !== undefined
              ? toNumber(i.purchase_price_snapshot)
              : null,
          subtotal: toNumber(i.subtotal),
          created_at: String(i.created_at),
        })),
      };
    });
  },

  async getSale(auth: AuthContext, shopId: string, saleId: string): Promise<Sale> {
    if (auth.isDemo) {
      const s = demoStore.getSale(shopId, saleId);
      if (!s) throw new AppError(404, 'NOT_FOUND', 'Sale not found');
      return s;
    }

    const sales = await this.listSales(auth, shopId);
    const found = sales.find((s) => s.id === saleId);
    if (!found) throw new AppError(404, 'NOT_FOUND', 'Sale not found');
    return found;
  },

  async createSale(
    auth: AuthContext,
    shopId: string,
    input: {
      customer_id: string | null;
      items: Array<{ product_id: string; quantity: number }>;
      discount: number;
      payment_method: PaymentMethod;
      payment_status: PaymentStatus;
      notes: string;
      idempotency_key?: string;
    },
  ): Promise<{ sale: Sale; duplicate: boolean }> {
    if (auth.isDemo) {
      try {
        return demoStore.createSaleAtomic(shopId, input);
      } catch (e) {
        throw mapDemoError(e);
      }
    }

    const { data, error } = await auth.supabase!.rpc('create_sale_atomic', {
      p_shop_id: shopId,
      p_items: input.items,
      p_customer_id: input.customer_id,
      p_discount: input.discount,
      p_payment_method: input.payment_method,
      p_payment_status: input.payment_status,
      p_notes: input.notes,
      p_idempotency_key: input.idempotency_key ?? null,
    });

    if (error) throw mapSupabaseError(error);
    const payload = data as Record<string, unknown>;
    const sale = await this.getSale(auth, shopId, String(payload.id));
    return {
      sale,
      duplicate: Boolean(payload.duplicate),
    };
  },

  async recordKhata(
    auth: AuthContext,
    shopId: string,
    input: {
      customer_id: string;
      transaction_type: 'CREDIT' | 'PAYMENT';
      amount: number;
      description: string;
      reference_sale_id: string | null;
      idempotency_key?: string;
    },
  ): Promise<{
    transaction: KhataTransaction;
    total_credit: number;
    total_payments: number;
    outstanding_balance: number;
    duplicate: boolean;
  }> {
    if (auth.isDemo) {
      try {
        return demoStore.recordKhataTransaction(shopId, input);
      } catch (e) {
        throw mapDemoError(e);
      }
    }

    const { data, error } = await auth.supabase!.rpc('record_khata_transaction_atomic', {
      p_shop_id: shopId,
      p_customer_id: input.customer_id,
      p_transaction_type: input.transaction_type,
      p_amount: input.amount,
      p_description: input.description,
      p_reference_sale_id: input.reference_sale_id,
      p_idempotency_key: input.idempotency_key ?? null,
    });

    if (error) throw mapSupabaseError(error);
    const payload = data as Record<string, unknown>;
    const txnRaw = payload.transaction as Record<string, unknown>;
    return {
      transaction: {
        id: String(txnRaw.id),
        shop_id: String(txnRaw.shop_id),
        customer_id: String(txnRaw.customer_id),
        transaction_type: txnRaw.transaction_type as 'CREDIT' | 'PAYMENT',
        amount: toNumber(txnRaw.amount),
        description: String(txnRaw.description ?? ''),
        reference_sale_id: txnRaw.reference_sale_id ? String(txnRaw.reference_sale_id) : null,
        created_at: String(txnRaw.created_at),
      },
      total_credit: toNumber(payload.total_credit),
      total_payments: toNumber(payload.total_payments),
      outstanding_balance: toNumber(payload.outstanding_balance),
      duplicate: Boolean(payload.duplicate),
    };
  },

  async getCustomerKhataHistory(
    auth: AuthContext,
    shopId: string,
    customerId: string,
  ): Promise<KhataTransaction[]> {
    if (auth.isDemo) return demoStore.getCustomerKhataHistory(shopId, customerId);

    const { data, error } = await auth.supabase!
      .from('khata_transactions')
      .select('*')
      .eq('shop_id', shopId)
      .eq('customer_id', customerId)
      .order('created_at', { ascending: true });

    if (error) throw mapSupabaseError(error);
    const entries: KhataTransaction[] = (data || []).map((row: Record<string, unknown>) => ({
      id: String(row.id),
      shop_id: String(row.shop_id),
      customer_id: String(row.customer_id),
      transaction_type: row.transaction_type as 'CREDIT' | 'PAYMENT',
      amount: toNumber(row.amount),
      description: String(row.description ?? ''),
      reference_sale_id: row.reference_sale_id ? String(row.reference_sale_id) : null,
      created_at: String(row.created_at),
    }));

    return attachRunningBalances(entries);
  },

  async listExpenses(auth: AuthContext, shopId: string): Promise<Expense[]> {
    if (auth.isDemo) return demoStore.listExpenses(shopId);

    const { data, error } = await auth.supabase!
      .from('expenses')
      .select('*')
      .eq('shop_id', shopId)
      .order('expense_date', { ascending: false });

    if (error) throw mapSupabaseError(error);
    return (data || []).map((row: Record<string, unknown>) => ({
      id: String(row.id),
      shop_id: String(row.shop_id),
      title: String(row.title),
      category: String(row.category),
      amount: toNumber(row.amount),
      description: String(row.description ?? ''),
      expense_date: String(row.expense_date),
      created_at: String(row.created_at),
      updated_at: String(row.updated_at),
    }));
  },

  async createExpense(
    auth: AuthContext,
    shopId: string,
    input: { title: string; category: string; amount: number; description: string; expense_date: string },
  ): Promise<Expense> {
    if (auth.isDemo) return demoStore.createExpense(shopId, input);

    const { data, error } = await auth.supabase!
      .from('expenses')
      .insert({ shop_id: shopId, ...input })
      .select('*')
      .single();

    if (error) throw mapSupabaseError(error);
    const row = data as Record<string, unknown>;
    return {
      id: String(row.id),
      shop_id: String(row.shop_id),
      title: String(row.title),
      category: String(row.category),
      amount: toNumber(row.amount),
      description: String(row.description ?? ''),
      expense_date: String(row.expense_date),
      created_at: String(row.created_at),
      updated_at: String(row.updated_at),
    };
  },

  async updateExpense(
    auth: AuthContext,
    shopId: string,
    expenseId: string,
    patch: Partial<{ title: string; category: string; amount: number; description: string; expense_date: string }>,
  ): Promise<Expense> {
    if (auth.isDemo) {
      try {
        return demoStore.updateExpense(shopId, expenseId, patch);
      } catch (e) {
        throw mapDemoError(e);
      }
    }

    const { data, error } = await auth.supabase!
      .from('expenses')
      .update(patch)
      .eq('id', expenseId)
      .eq('shop_id', shopId)
      .select('*')
      .single();

    if (error) throw mapSupabaseError(error);
    const row = data as Record<string, unknown>;
    return {
      id: String(row.id),
      shop_id: String(row.shop_id),
      title: String(row.title),
      category: String(row.category),
      amount: toNumber(row.amount),
      description: String(row.description ?? ''),
      expense_date: String(row.expense_date),
      created_at: String(row.created_at),
      updated_at: String(row.updated_at),
    };
  },

  async deleteExpense(auth: AuthContext, shopId: string, expenseId: string): Promise<void> {
    if (auth.isDemo) {
      try {
        demoStore.deleteExpense(shopId, expenseId);
        return;
      } catch (e) {
        throw mapDemoError(e);
      }
    }

    const { error } = await auth.supabase!
      .from('expenses')
      .delete()
      .eq('id', expenseId)
      .eq('shop_id', shopId);

    if (error) throw mapSupabaseError(error);
  },

  async getDashboardSummary(auth: AuthContext, shopId: string, days = 7): Promise<DashboardSummary> {
    if (auth.isDemo) return demoStore.getDashboardSummary(shopId, days);

    const endDate = new Date();
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - Math.max(0, days - 1));
    startDate.setHours(0, 0, 0, 0);

    const { data, error } = await auth.supabase!.rpc('get_dashboard_insights', {
      p_shop_id: shopId,
      p_start_date: startDate.toISOString(),
      p_end_date: endDate.toISOString(),
    });

    if (error) throw mapSupabaseError(error);
    const d = data as Record<string, unknown>;
    return {
      today_sales: toNumber(d.today_sales),
      today_transactions: toNumber(d.today_transactions),
      period_sales: toNumber(d.period_sales),
      period_transactions: toNumber(d.period_transactions),
      cash_collected: toNumber(d.cash_collected),
      credit_sales: toNumber(d.credit_sales),
      total_expenses: toNumber(d.total_expenses),
      outstanding_khata: toNumber(d.outstanding_khata),
      pending_customers_count: toNumber(d.pending_customers_count),
      estimated_gross_profit:
        d.estimated_gross_profit !== null && d.estimated_gross_profit !== undefined
          ? toNumber(d.estimated_gross_profit)
          : null,
      total_inventory_value: toNumber(d.total_inventory_value),
      low_stock_count: toNumber(d.low_stock_count),
      out_of_stock_count: toNumber(d.out_of_stock_count),
    };
  },

  async getSalesChart(auth: AuthContext, shopId: string, days = 7): Promise<SalesChartPoint[]> {
    if (auth.isDemo) return demoStore.getSalesChart(shopId, days);

    const sales = await this.listSales(auth, shopId);
    const buckets = new Map<string, { revenue: number; transactions: number; label: string }>();
    const formatter = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short' });

    for (let i = days - 1; i >= 0; i -= 1) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const iso = d.toISOString().slice(0, 10);
      buckets.set(iso, { revenue: 0, transactions: 0, label: formatter.format(d) });
    }

    for (const s of sales) {
      const dayKey = s.created_at.slice(0, 10);
      const bucket = buckets.get(dayKey);
      if (bucket) {
        bucket.revenue = roundMoney(bucket.revenue + s.total_amount);
        bucket.transactions += 1;
      }
    }

    return [...buckets.entries()].map(([date, val]) => ({
      date,
      label: val.label,
      revenue: val.revenue,
      transactions: val.transactions,
    }));
  },

  async getTopProducts(auth: AuthContext, shopId: string, days = 7): Promise<TopProductMetric[]> {
    if (auth.isDemo) return demoStore.getTopProducts(shopId, days);

    const sales = await this.listSales(auth, shopId);
    const cutoff = Date.now() - days * 86400000;
    const map = new Map<string, TopProductMetric>();

    for (const sale of sales) {
      if (new Date(sale.created_at).getTime() < cutoff) continue;
      for (const item of sale.items) {
        const existing = map.get(item.product_id);
        if (existing) {
          existing.quantity_sold += item.quantity;
          existing.revenue = roundMoney(existing.revenue + item.subtotal);
        } else {
          map.set(item.product_id, {
            product_id: item.product_id,
            name: item.product_name_snapshot,
            unit: item.unit ?? 'unit',
            quantity_sold: item.quantity,
            revenue: item.subtotal,
          });
        }
      }
    }

    return [...map.values()].sort((a, b) => b.quantity_sold - a.quantity_sold).slice(0, 8);
  },

  async listVoiceCommands(auth: AuthContext, shopId: string): Promise<VoiceCommandRecord[]> {
    if (auth.isDemo) return demoStore.listVoiceCommands(shopId);

    const { data, error } = await auth.supabase!
      .from('voice_commands')
      .select('*')
      .eq('shop_id', shopId)
      .order('created_at', { ascending: false })
      .limit(40);

    if (error) throw mapSupabaseError(error);
    return (data || []) as VoiceCommandRecord[];
  },

  async logVoiceCommand(
    auth: AuthContext,
    record: Omit<VoiceCommandRecord, 'id' | 'created_at'>,
  ): Promise<VoiceCommandRecord> {
    if (auth.isDemo) return demoStore.addVoiceCommand(record);

    const { data, error } = await auth.supabase!
      .from('voice_commands')
      .insert(record)
      .select('*')
      .single();

    if (error) throw mapSupabaseError(error);
    return data as VoiceCommandRecord;
  },
};
