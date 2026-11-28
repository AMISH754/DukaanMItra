import crypto from 'node:crypto';
import type {
  Customer,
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
import {
  attachRunningBalances,
  calculateAuthoritativeSale,
  computeKhataTotals,
  roundMoney,
  validateStockAdjustment,
} from './domainLogic.ts';

export const DEMO_USER_ID = '11111111-1111-4111-8111-111111111111';
export const DEMO_SHOP_ID = '22222222-2222-4222-8222-222222222222';

function daysAgoIso(days: number, hours = 10, minutes = 30): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  d.setHours(hours, minutes, 0, 0);
  return d.toISOString();
}

function daysAgoDate(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toISOString().slice(0, 10);
}

export class DemoStore {
  private profiles = new Map<string, Profile>();
  private shops = new Map<string, Shop>();
  private products = new Map<string, Product>();
  private customers = new Map<string, Customer>();
  private sales: Sale[] = [];
  private khata: KhataTransaction[] = [];
  private expenses = new Map<string, Expense>();
  private voiceCommands: VoiceCommandRecord[] = [];
  private idempotency = new Map<string, unknown>();
  private saleCounter = 1042;

  constructor() {
    this.seed();
  }

  reset(): void {
    this.profiles.clear();
    this.shops.clear();
    this.products.clear();
    this.customers.clear();
    this.sales = [];
    this.khata = [];
    this.expenses.clear();
    this.voiceCommands = [];
    this.idempotency.clear();
    this.saleCounter = 1042;
    this.seed();
  }

  private seed(): void {
    const createdAt = daysAgoIso(30, 9, 0);
    this.profiles.set(DEMO_USER_ID, {
      id: DEMO_USER_ID,
      full_name: 'Rahul Sharma',
      phone: '9876543210',
      email: 'rahul@example.com',
      created_at: createdAt,
      updated_at: createdAt,
    });

    this.shops.set(DEMO_SHOP_ID, {
      id: DEMO_SHOP_ID,
      owner_id: DEMO_USER_ID,
      shop_name: 'Rahul Kirana Store',
      address: 'Shop 12, Sector 61, Noida 201301',
      phone: '9876543210',
      preferred_language: 'Hinglish',
      currency: 'INR',
      created_at: createdAt,
      updated_at: createdAt,
    });

    const seedProducts: Array<Omit<Product, 'shop_id' | 'created_at' | 'updated_at'>> = [
      { id: '33333333-3333-4333-8333-000000000001', name: 'Basmati Rice', description: 'Premium long-grain basmati rice', category: 'Grocery', sku: 'GR-002', barcode: null, purchase_price: 78, selling_price: 92, stock_quantity: 25, low_stock_threshold: 30, unit: 'kg' },
      { id: '33333333-3333-4333-8333-000000000002', name: 'Cooking Oil', description: 'Refined sunflower oil 1L pouch', category: 'Grocery', sku: 'GR-007', barcode: null, purchase_price: 128, selling_price: 145, stock_quantity: 0, low_stock_threshold: 10, unit: 'L' },
      { id: '33333333-3333-4333-8333-000000000003', name: 'Lux Soap', description: 'Bath soap bar 100g', category: 'Household', sku: 'HH-010', barcode: null, purchase_price: 28, selling_price: 35, stock_quantity: 48, low_stock_threshold: 20, unit: 'piece' },
      { id: '33333333-3333-4333-8333-000000000004', name: 'Maggi Noodles', description: '2-Minute Masala Noodles 70g', category: 'Snacks', sku: 'SN-001', barcode: null, purchase_price: 11, selling_price: 14, stock_quantity: 8, low_stock_threshold: 20, unit: 'pkt' },
      { id: '33333333-3333-4333-8333-000000000005', name: 'Milk 500 ml', description: 'Full cream fresh pouch', category: 'Dairy', sku: 'DA-005', barcode: null, purchase_price: 26, selling_price: 30, stock_quantity: 42, low_stock_threshold: 20, unit: 'pkt' },
      { id: '33333333-3333-4333-8333-000000000006', name: 'Parle-G Biscuits', description: 'Original Gluco biscuits', category: 'Snacks', sku: 'SN-006', barcode: null, purchase_price: 8, selling_price: 10, stock_quantity: 70, low_stock_threshold: 30, unit: 'pkt' },
      { id: '33333333-3333-4333-8333-000000000007', name: 'Salt', description: 'Iodised crystal salt 1kg', category: 'Grocery', sku: 'GR-008', barcode: null, purchase_price: 18, selling_price: 24, stock_quantity: 0, low_stock_threshold: 8, unit: 'kg' },
      { id: '33333333-3333-4333-8333-000000000008', name: 'Sugar', description: 'Refined white sugar', category: 'Grocery', sku: 'GR-004', barcode: null, purchase_price: 40, selling_price: 46, stock_quantity: 6, low_stock_threshold: 15, unit: 'kg' },
      { id: '33333333-3333-4333-8333-000000000009', name: 'Tea 250 g', description: 'Assam CTC leaf tea pack', category: 'Grocery', sku: 'GR-009', barcode: null, purchase_price: 92, selling_price: 110, stock_quantity: 34, low_stock_threshold: 15, unit: 'box' },
      { id: '33333333-3333-4333-8333-000000000010', name: 'Wheat Flour (Atta)', description: 'Chakki fresh whole wheat atta', category: 'Grocery', sku: 'GR-003', barcode: null, purchase_price: 38, selling_price: 45, stock_quantity: 60, low_stock_threshold: 25, unit: 'kg' },
    ];

    for (const p of seedProducts) {
      this.products.set(p.id, {
        ...p,
        shop_id: DEMO_SHOP_ID,
        created_at: createdAt,
        updated_at: createdAt,
      });
    }

    const seedCustomers: Array<Omit<Customer, 'shop_id' | 'created_at' | 'updated_at'>> = [
      { id: '44444444-4444-4444-8444-000000000001', name: 'Ramesh', phone: '9810122334', address: 'Block B, Sector 61' },
      { id: '44444444-4444-4444-8444-000000000002', name: 'Suresh', phone: '9911067788', address: 'Block C, Sector 61' },
      { id: '44444444-4444-4444-8444-000000000003', name: 'Amit', phone: '9873345120', address: 'Near Main Market' },
      { id: '44444444-4444-4444-8444-000000000004', name: 'Rahul Sharma', phone: '9711055421', address: 'Gali 4, Noida' },
      { id: '44444444-4444-4444-8444-000000000005', name: 'Priya', phone: '9899011223', address: 'Block A, Sector 61' },
    ];

    for (const c of seedCustomers) {
      this.customers.set(c.id, {
        ...c,
        shop_id: DEMO_SHOP_ID,
        created_at: createdAt,
        updated_at: createdAt,
      });
    }

    // Seed Khata ledger matching PDF Page 7 (Ramesh: ₹1,200, Suresh: ₹1,100, Amit: ₹800, Rahul Sharma: ₹800, Priya: ₹0 -> Total ₹3,900)
    this.khata = [
      { id: '55555555-5555-4555-8555-000000000001', shop_id: DEMO_SHOP_ID, customer_id: '44444444-4444-4444-8444-000000000001', transaction_type: 'CREDIT', amount: 1400, description: 'Monthly ration', reference_sale_id: null, created_at: daysAgoIso(25, 11, 0) },
      { id: '55555555-5555-4555-8555-000000000002', shop_id: DEMO_SHOP_ID, customer_id: '44444444-4444-4444-8444-000000000001', transaction_type: 'PAYMENT', amount: 900, description: 'Cash wapsi', reference_sale_id: null, created_at: daysAgoIso(20, 14, 15) },
      { id: '55555555-5555-4555-8555-000000000003', shop_id: DEMO_SHOP_ID, customer_id: '44444444-4444-4444-8444-000000000001', transaction_type: 'CREDIT', amount: 500, description: 'Weekly samaan', reference_sale_id: null, created_at: daysAgoIso(12, 17, 45) },
      { id: '55555555-5555-4555-8555-000000000004', shop_id: DEMO_SHOP_ID, customer_id: '44444444-4444-4444-8444-000000000001', transaction_type: 'PAYMENT', amount: 300, description: 'Cash wapsi', reference_sale_id: null, created_at: daysAgoIso(6, 12, 0) },
      { id: '55555555-5555-4555-8555-000000000005', shop_id: DEMO_SHOP_ID, customer_id: '44444444-4444-4444-8444-000000000001', transaction_type: 'CREDIT', amount: 500, description: 'Udhaar (voice)', reference_sale_id: null, created_at: daysAgoIso(0, 9, 48) },

      { id: '55555555-5555-4555-8555-000000000006', shop_id: DEMO_SHOP_ID, customer_id: '44444444-4444-4444-8444-000000000002', transaction_type: 'CREDIT', amount: 2600, description: 'Monthly kirana', reference_sale_id: null, created_at: daysAgoIso(14, 16, 0) },
      { id: '55555555-5555-4555-8555-000000000007', shop_id: DEMO_SHOP_ID, customer_id: '44444444-4444-4444-8444-000000000002', transaction_type: 'PAYMENT', amount: 1500, description: 'UPI received', reference_sale_id: null, created_at: daysAgoIso(8, 18, 20) },

      { id: '55555555-5555-4555-8555-000000000008', shop_id: DEMO_SHOP_ID, customer_id: '44444444-4444-4444-8444-000000000003', transaction_type: 'CREDIT', amount: 2100, description: 'Grocery supplies', reference_sale_id: null, created_at: daysAgoIso(10, 13, 0) },
      { id: '55555555-5555-4555-8555-000000000009', shop_id: DEMO_SHOP_ID, customer_id: '44444444-4444-4444-8444-000000000003', transaction_type: 'PAYMENT', amount: 1300, description: 'Partial cash', reference_sale_id: null, created_at: daysAgoIso(2, 19, 10) },

      { id: '55555555-5555-4555-8555-000000000010', shop_id: DEMO_SHOP_ID, customer_id: '44444444-4444-4444-8444-000000000004', transaction_type: 'CREDIT', amount: 1800, description: 'Household provisions', reference_sale_id: null, created_at: daysAgoIso(16, 11, 30) },
      { id: '55555555-5555-4555-8555-000000000011', shop_id: DEMO_SHOP_ID, customer_id: '44444444-4444-4444-8444-000000000004', transaction_type: 'PAYMENT', amount: 1000, description: 'Cash wapsi', reference_sale_id: null, created_at: daysAgoIso(15, 10, 0) },

      { id: '55555555-5555-4555-8555-000000000012', shop_id: DEMO_SHOP_ID, customer_id: '44444444-4444-4444-8444-000000000005', transaction_type: 'CREDIT', amount: 1800, description: 'Festival groceries', reference_sale_id: null, created_at: daysAgoIso(9, 15, 0) },
      { id: '55555555-5555-4555-8555-000000000013', shop_id: DEMO_SHOP_ID, customer_id: '44444444-4444-4444-8444-000000000005', transaction_type: 'PAYMENT', amount: 1800, description: 'Full UPI settlement', reference_sale_id: null, created_at: daysAgoIso(4, 11, 45) },
    ];

    // Seed sales across last 7 days so charts, analytics, and sales history are rich & consistent
    const makeSale = (
      id: string,
      saleNumber: string,
      customerId: string | null,
      paymentMethod: PaymentMethod,
      paymentStatus: PaymentStatus,
      createdAtIso: string,
      rawItems: Array<{ productId: string; qty: number }>,
      discount = 0,
    ): Sale => {
      const items = rawItems.map((ri, idx) => {
        const prod = this.products.get(ri.productId)!;
        const subtotal = roundMoney(prod.selling_price * ri.qty);
        return {
          id: `${id.slice(0, 24)}${String(idx + 1).padStart(12, '0')}`,
          sale_id: id,
          shop_id: DEMO_SHOP_ID,
          product_id: prod.id,
          product_name_snapshot: prod.name,
          unit: prod.unit,
          quantity: ri.qty,
          unit_price: prod.selling_price,
          purchase_price_snapshot: prod.purchase_price,
          subtotal,
          created_at: createdAtIso,
        };
      });
      const gross = roundMoney(items.reduce((acc, i) => acc + i.subtotal, 0));
      const customer = customerId ? this.customers.get(customerId) : null;
      return {
        id,
        shop_id: DEMO_SHOP_ID,
        customer_id: customerId,
        customer_name: customer?.name ?? null,
        sale_number: saleNumber,
        total_amount: roundMoney(gross - discount),
        discount,
        payment_method: paymentMethod,
        payment_status: paymentStatus,
        notes: '',
        created_at: createdAtIso,
        items,
      };
    };

    this.sales = [
      makeSale('66666666-6666-4666-8666-000000001042', 'S-1042', '44444444-4444-4444-8444-000000000001', 'credit', 'unpaid', daysAgoIso(0, 10, 42), [
        { productId: '33333333-3333-4333-8333-000000000001', qty: 2 },
        { productId: '33333333-3333-4333-8333-000000000004', qty: 6 },
        { productId: '33333333-3333-4333-8333-000000000005', qty: 4 },
        { productId: '33333333-3333-4333-8333-000000000008', qty: 2 },
        { productId: '33333333-3333-4333-8333-000000000009', qty: 1 },
      ]),
      makeSale('66666666-6666-4666-8666-000000001041', 'S-1041', null, 'UPI', 'paid', daysAgoIso(0, 10, 31), [
        { productId: '33333333-3333-4333-8333-000000000004', qty: 5 },
        { productId: '33333333-3333-4333-8333-000000000005', qty: 3 },
        { productId: '33333333-3333-4333-8333-000000000006', qty: 4 },
      ]),
      makeSale('66666666-6666-4666-8666-000000001040', 'S-1040', '44444444-4444-4444-8444-000000000005', 'cash', 'paid', daysAgoIso(0, 10, 12), [
        { productId: '33333333-3333-4333-8333-000000000001', qty: 5 },
        { productId: '33333333-3333-4333-8333-000000000010', qty: 10 },
        { productId: '33333333-3333-4333-8333-000000000009', qty: 2 },
        { productId: '33333333-3333-4333-8333-000000000003', qty: 3 },
      ]),
      makeSale('66666666-6666-4666-8666-000000001039', 'S-1039', '44444444-4444-4444-8444-000000000003', 'cash', 'partially_paid', daysAgoIso(0, 9, 55), [
        { productId: '33333333-3333-4333-8333-000000000001', qty: 4 },
        { productId: '33333333-3333-4333-8333-000000000008', qty: 3 },
      ]),
      makeSale('66666666-6666-4666-8666-000000001038', 'S-1038', '44444444-4444-4444-8444-000000000002', 'UPI', 'paid', daysAgoIso(0, 9, 40), [
        { productId: '33333333-3333-4333-8333-000000000004', qty: 8 },
        { productId: '33333333-3333-4333-8333-000000000005', qty: 4 },
        { productId: '33333333-3333-4333-8333-000000000006', qty: 7 },
      ]),
      // Earlier 6 days for trend chart
      makeSale('66666666-6666-4666-8666-000000001037', 'S-1037', '44444444-4444-4444-8444-000000000004', 'credit', 'unpaid', daysAgoIso(1, 19, 20), [
        { productId: '33333333-3333-4333-8333-000000000001', qty: 8 },
        { productId: '33333333-3333-4333-8333-000000000004', qty: 24 },
        { productId: '33333333-3333-4333-8333-000000000005', qty: 20 },
      ]),
      makeSale('66666666-6666-4666-8666-000000001036', 'S-1036', null, 'cash', 'paid', daysAgoIso(2, 16, 10), [
        { productId: '33333333-3333-4333-8333-000000000010', qty: 22 },
        { productId: '33333333-3333-4333-8333-000000000009', qty: 12 },
        { productId: '33333333-3333-4333-8333-000000000004', qty: 30 },
      ]),
      makeSale('66666666-6666-4666-8666-000000001035', 'S-1035', null, 'UPI', 'paid', daysAgoIso(3, 15, 0), [
        { productId: '33333333-3333-4333-8333-000000000001', qty: 15 },
        { productId: '33333333-3333-4333-8333-000000000005', qty: 35 },
        { productId: '33333333-3333-4333-8333-000000000006', qty: 28 },
      ]),
      makeSale('66666666-6666-4666-8666-000000001034', 'S-1034', null, 'cash', 'paid', daysAgoIso(4, 14, 0), [
        { productId: '33333333-3333-4333-8333-000000000001', qty: 10 },
        { productId: '33333333-3333-4333-8333-000000000004', qty: 25 },
        { productId: '33333333-3333-4333-8333-000000000008', qty: 18 },
      ]),
      makeSale('66666666-6666-4666-8666-000000001033', 'S-1033', null, 'cash', 'paid', daysAgoIso(5, 13, 30), [
        { productId: '33333333-3333-4333-8333-000000000009', qty: 14 },
        { productId: '33333333-3333-4333-8333-000000000005', qty: 28 },
        { productId: '33333333-3333-4333-8333-000000000004', qty: 24 },
      ]),
      makeSale('66666666-6666-4666-8666-000000001032', 'S-1032', null, 'UPI', 'paid', daysAgoIso(6, 11, 20), [
        { productId: '33333333-3333-4333-8333-000000000001', qty: 14 },
        { productId: '33333333-3333-4333-8333-000000000006', qty: 35 },
        { productId: '33333333-3333-4333-8333-000000000004', qty: 20 },
      ]),
    ];

    const seedExpenses: Array<Omit<Expense, 'shop_id' | 'created_at' | 'updated_at'>> = [
      { id: '77777777-7777-4777-8777-000000000001', title: 'Shop Electricity Bill', category: 'Utilities', amount: 1450, description: 'Commercial meter bill', expense_date: daysAgoDate(2) },
      { id: '77777777-7777-4777-8777-000000000002', title: 'Wholesale Mandi Transport', category: 'Logistics', amount: 420, description: 'Auto rickshaw delivery', expense_date: daysAgoDate(0) },
      { id: '77777777-7777-4777-8777-000000000003', title: 'Packaging Carry Bags', category: 'Supplies', amount: 310, description: '2 kg cloth & paper bags', expense_date: daysAgoDate(4) },
    ];
    for (const e of seedExpenses) {
      this.expenses.set(e.id, {
        ...e,
        shop_id: DEMO_SHOP_ID,
        created_at: createdAt,
        updated_at: createdAt,
      });
    }

    this.voiceCommands = [
      {
        id: '88888888-8888-4888-8888-000000000001',
        shop_id: DEMO_SHOP_ID,
        user_id: DEMO_USER_ID,
        original_text: 'Aaj 10 packet Maggi add karo',
        detected_language: 'Hinglish',
        interpreted_intent: 'ADD_STOCK',
        extracted_entities: { product_query: 'Maggi', quantity: 10 },
        execution_status: 'executed',
        execution_result: { reply: '10 packets Maggi successfully added. Current stock is 45 packets.' },
        error_message: null,
        created_at: daysAgoIso(0, 10, 42),
      },
      {
        id: '88888888-8888-4888-8888-000000000002',
        shop_id: DEMO_SHOP_ID,
        user_id: DEMO_USER_ID,
        original_text: '5 kilo chawal bike',
        detected_language: 'Hinglish',
        interpreted_intent: 'CREATE_SALE',
        extracted_entities: { product_query: 'chawal', quantity: 5 },
        execution_status: 'executed',
        execution_result: { reply: 'Sale recorded successfully. 5 kg Basmati Rice sold for ₹460.' },
        error_message: null,
        created_at: daysAgoIso(0, 10, 15),
      },
      {
        id: '88888888-8888-4888-8888-000000000003',
        shop_id: DEMO_SHOP_ID,
        user_id: DEMO_USER_ID,
        original_text: 'Ramesh ne 500 rupaye udhaar liye',
        detected_language: 'Hinglish',
        interpreted_intent: 'ADD_KHATA_CREDIT',
        extracted_entities: { customer_query: 'Ramesh', amount: 500 },
        execution_status: 'executed',
        execution_result: { reply: '₹500 credit added for Ramesh. His outstanding balance is ₹1,200.' },
        error_message: null,
        created_at: daysAgoIso(0, 9, 48),
      },
    ];
  }

  getProfile(userId: string): Profile | null {
    return this.profiles.get(userId) ?? null;
  }

  updateProfile(userId: string, patch: { full_name: string; phone?: string | null }): Profile {
    const existing = this.profiles.get(userId);
    const now = new Date().toISOString();
    const updated: Profile = {
      id: userId,
      full_name: patch.full_name,
      phone: patch.phone ?? existing?.phone ?? null,
      email: existing?.email ?? 'rahul@example.com',
      created_at: existing?.created_at ?? now,
      updated_at: now,
    };
    this.profiles.set(userId, updated);
    return updated;
  }

  getShopByOwner(ownerId: string): Shop | null {
    for (const shop of this.shops.values()) {
      if (shop.owner_id === ownerId) return shop;
    }
    return null;
  }

  createShop(ownerId: string, input: Omit<Shop, 'id' | 'owner_id' | 'created_at' | 'updated_at'>): Shop {
    const now = new Date().toISOString();
    const shop: Shop = {
      id: crypto.randomUUID(),
      owner_id: ownerId,
      ...input,
      created_at: now,
      updated_at: now,
    };
    this.shops.set(shop.id, shop);
    return shop;
  }

  updateShop(shopId: string, patch: Partial<Omit<Shop, 'id' | 'owner_id' | 'created_at' | 'updated_at'>>): Shop {
    const existing = this.shops.get(shopId);
    if (!existing) throw new Error('Shop not found');
    const updated: Shop = {
      ...existing,
      ...patch,
      updated_at: new Date().toISOString(),
    };
    this.shops.set(shopId, updated);
    return updated;
  }

  listProducts(shopId: string): Product[] {
    return [...this.products.values()]
      .filter((p) => p.shop_id === shopId)
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  getProduct(shopId: string, productId: string): Product | null {
    const p = this.products.get(productId);
    return p && p.shop_id === shopId ? p : null;
  }

  createProduct(
    shopId: string,
    input: Omit<Product, 'id' | 'shop_id' | 'created_at' | 'updated_at'>,
  ): Product {
    if (input.sku && input.sku.trim()) {
      const normalized = input.sku.trim().toLowerCase();
      for (const existing of this.products.values()) {
        if (existing.shop_id === shopId && existing.sku?.trim().toLowerCase() === normalized) {
          const err = new Error(`A product with SKU "${input.sku}" already exists in this shop.`);
          (err as Error & { code?: string }).code = 'DUPLICATE_SKU';
          throw err;
        }
      }
    }

    const now = new Date().toISOString();
    const product: Product = {
      id: crypto.randomUUID(),
      shop_id: shopId,
      ...input,
      created_at: now,
      updated_at: now,
    };
    this.products.set(product.id, product);
    return product;
  }

  updateProduct(
    shopId: string,
    productId: string,
    patch: Partial<Omit<Product, 'id' | 'shop_id' | 'created_at' | 'updated_at'>>,
  ): Product {
    const existing = this.getProduct(shopId, productId);
    if (!existing) {
      const err = new Error('Product not found');
      (err as Error & { code?: string }).code = 'NOT_FOUND';
      throw err;
    }

    if (patch.sku && patch.sku.trim()) {
      const normalized = patch.sku.trim().toLowerCase();
      for (const p of this.products.values()) {
        if (p.shop_id === shopId && p.id !== productId && p.sku?.trim().toLowerCase() === normalized) {
          const err = new Error(`A product with SKU "${patch.sku}" already exists in this shop.`);
          (err as Error & { code?: string }).code = 'DUPLICATE_SKU';
          throw err;
        }
      }
    }

    const updated: Product = {
      ...existing,
      ...patch,
      updated_at: new Date().toISOString(),
    };
    this.products.set(productId, updated);
    return updated;
  }

  deleteProduct(shopId: string, productId: string): void {
    const existing = this.getProduct(shopId, productId);
    if (!existing) {
      const err = new Error('Product not found');
      (err as Error & { code?: string }).code = 'NOT_FOUND';
      throw err;
    }
    const referencedInSales = this.sales.some(
      (s) => s.shop_id === shopId && s.items.some((i) => i.product_id === productId),
    );
    if (referencedInSales) {
      const err = new Error(
        'Cannot delete product because it appears in historical sales records. Set stock to 0 instead.',
      );
      (err as Error & { code?: string }).code = 'CONFLICT';
      throw err;
    }
    this.products.delete(productId);
  }

  adjustProductStock(
    shopId: string,
    productId: string,
    delta: number,
    idempotencyKey?: string,
  ): { product: Product; delta: number; duplicate: boolean } {
    if (idempotencyKey) {
      const cacheKey = `${shopId}:adjust_stock:${idempotencyKey}`;
      const cached = this.idempotency.get(cacheKey) as
        | { product: Product; delta: number; duplicate: boolean }
        | undefined;
      if (cached) {
        return { ...cached, duplicate: true };
      }
    }

    const existing = this.getProduct(shopId, productId);
    if (!existing) {
      const err = new Error('Product not found');
      (err as Error & { code?: string }).code = 'NOT_FOUND';
      throw err;
    }

    let nextStock: number;
    try {
      nextStock = validateStockAdjustment(existing.stock_quantity, delta);
    } catch (e) {
      const err = new Error(e instanceof Error ? e.message : 'Invalid stock adjustment');
      (err as Error & { code?: string }).code = 'INSUFFICIENT_STOCK';
      throw err;
    }

    const updated: Product = {
      ...existing,
      stock_quantity: nextStock,
      updated_at: new Date().toISOString(),
    };
    this.products.set(productId, updated);

    const result = { product: updated, delta, duplicate: false };
    if (idempotencyKey) {
      this.idempotency.set(`${shopId}:adjust_stock:${idempotencyKey}`, result);
    }
    return result;
  }

  listCustomers(shopId: string): CustomerKhataSummary[] {
    return [...this.customers.values()]
      .filter((c) => c.shop_id === shopId)
      .map((c) => this.buildCustomerSummary(shopId, c))
      .sort((a, b) => b.outstanding_balance - a.outstanding_balance);
  }

  getCustomer(shopId: string, customerId: string): CustomerKhataSummary | null {
    const c = this.customers.get(customerId);
    if (!c || c.shop_id !== shopId) return null;
    return this.buildCustomerSummary(shopId, c);
  }

  private buildCustomerSummary(shopId: string, customer: Customer): CustomerKhataSummary {
    const entries = this.khata.filter(
      (k) => k.shop_id === shopId && k.customer_id === customer.id,
    );
    const totals = computeKhataTotals(entries);
    const sorted = [...entries].sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
    );
    return {
      ...customer,
      ...totals,
      last_transaction_at: sorted[0]?.created_at ?? null,
      transaction_count: entries.length,
    };
  }

  createCustomer(
    shopId: string,
    input: Omit<Customer, 'id' | 'shop_id' | 'created_at' | 'updated_at'>,
  ): CustomerKhataSummary {
    const now = new Date().toISOString();
    const customer: Customer = {
      id: crypto.randomUUID(),
      shop_id: shopId,
      ...input,
      created_at: now,
      updated_at: now,
    };
    this.customers.set(customer.id, customer);
    return this.buildCustomerSummary(shopId, customer);
  }

  updateCustomer(
    shopId: string,
    customerId: string,
    patch: Partial<Omit<Customer, 'id' | 'shop_id' | 'created_at' | 'updated_at'>>,
  ): CustomerKhataSummary {
    const existing = this.customers.get(customerId);
    if (!existing || existing.shop_id !== shopId) {
      const err = new Error('Customer not found');
      (err as Error & { code?: string }).code = 'NOT_FOUND';
      throw err;
    }
    const updated: Customer = {
      ...existing,
      ...patch,
      updated_at: new Date().toISOString(),
    };
    this.customers.set(customerId, updated);
    return this.buildCustomerSummary(shopId, updated);
  }

  listSales(shopId: string): Sale[] {
    return this.sales
      .filter((s) => s.shop_id === shopId)
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  }

  getSale(shopId: string, saleId: string): Sale | null {
    return this.sales.find((s) => s.shop_id === shopId && s.id === saleId) ?? null;
  }

  createSaleAtomic(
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
  ): { sale: Sale; duplicate: boolean } {
    if (input.idempotency_key) {
      const cacheKey = `${shopId}:create_sale:${input.idempotency_key}`;
      const cached = this.idempotency.get(cacheKey) as { sale: Sale; duplicate: boolean } | undefined;
      if (cached) {
        return { ...cached, duplicate: true };
      }
    }

    if (input.customer_id) {
      const customer = this.customers.get(input.customer_id);
      if (!customer || customer.shop_id !== shopId) {
        const err = new Error('Customer not found in this shop');
        (err as Error & { code?: string }).code = 'NOT_FOUND';
        throw err;
      }
    }

    const pricedLines = input.items.map((item) => {
      const product = this.getProduct(shopId, item.product_id);
      if (!product) {
        const err = new Error(`Product ${item.product_id} not found in this shop`);
        (err as Error & { code?: string }).code = 'NOT_FOUND';
        throw err;
      }
      return {
        product_id: product.id,
        product_name: product.name,
        quantity: item.quantity,
        unit_price: product.selling_price,
        available_stock: product.stock_quantity,
        purchase_price: product.purchase_price,
      };
    });

    let calc;
    try {
      calc = calculateAuthoritativeSale(pricedLines, input.discount);
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Invalid sale payload';
      const err = new Error(msg);
      (err as Error & { code?: string }).code = msg.startsWith('Insufficient stock')
        ? 'INSUFFICIENT_STOCK'
        : 'VALIDATION_ERROR';
      throw err;
    }

    // All validation passed; mutate atomically
    const now = new Date().toISOString();
    const saleId = crypto.randomUUID();
    this.saleCounter += 1;
    const saleNumber = `S-${this.saleCounter}`;

    const saleItems = calc.items.map((line) => {
      const prod = this.products.get(line.product_id)!;
      prod.stock_quantity = validateStockAdjustment(prod.stock_quantity, -line.quantity);
      prod.updated_at = now;
      return {
        id: crypto.randomUUID(),
        sale_id: saleId,
        shop_id: shopId,
        product_id: line.product_id,
        product_name_snapshot: line.product_name,
        unit: prod.unit,
        quantity: line.quantity,
        unit_price: line.unit_price,
        purchase_price_snapshot: line.purchase_price_snapshot,
        subtotal: line.subtotal,
        created_at: now,
      };
    });

    const customer = input.customer_id ? this.customers.get(input.customer_id) : null;
    const sale: Sale = {
      id: saleId,
      shop_id: shopId,
      customer_id: input.customer_id,
      customer_name: customer?.name ?? null,
      sale_number: saleNumber,
      total_amount: calc.total_amount,
      discount: calc.discount,
      payment_method: input.payment_method,
      payment_status: input.payment_status,
      notes: input.notes,
      created_at: now,
      items: saleItems,
    };

    this.sales.unshift(sale);

    if (
      input.customer_id &&
      (input.payment_method === 'credit' || input.payment_status === 'unpaid') &&
      calc.total_amount > 0
    ) {
      this.khata.push({
        id: crypto.randomUUID(),
        shop_id: shopId,
        customer_id: input.customer_id,
        transaction_type: 'CREDIT',
        amount: calc.total_amount,
        description: `Sale #${saleNumber}`,
        reference_sale_id: saleId,
        created_at: now,
      });
    }

    const result = { sale, duplicate: false };
    if (input.idempotency_key) {
      this.idempotency.set(`${shopId}:create_sale:${input.idempotency_key}`, result);
    }
    return result;
  }

  recordKhataTransaction(
    shopId: string,
    input: {
      customer_id: string;
      transaction_type: 'CREDIT' | 'PAYMENT';
      amount: number;
      description: string;
      reference_sale_id: string | null;
      idempotency_key?: string;
    },
  ): {
    transaction: KhataTransaction;
    total_credit: number;
    total_payments: number;
    outstanding_balance: number;
    duplicate: boolean;
  } {
    if (input.idempotency_key) {
      const cacheKey = `${shopId}:khata_${input.transaction_type.toLowerCase()}:${input.idempotency_key}`;
      const cached = this.idempotency.get(cacheKey) as
        | {
            transaction: KhataTransaction;
            total_credit: number;
            total_payments: number;
            outstanding_balance: number;
            duplicate: boolean;
          }
        | undefined;
      if (cached) {
        return { ...cached, duplicate: true };
      }
    }

    const customer = this.customers.get(input.customer_id);
    if (!customer || customer.shop_id !== shopId) {
      const err = new Error('Customer not found in this shop');
      (err as Error & { code?: string }).code = 'NOT_FOUND';
      throw err;
    }

    const txn: KhataTransaction = {
      id: crypto.randomUUID(),
      shop_id: shopId,
      customer_id: input.customer_id,
      transaction_type: input.transaction_type,
      amount: roundMoney(input.amount),
      description: input.description,
      reference_sale_id: input.reference_sale_id,
      created_at: new Date().toISOString(),
    };
    this.khata.push(txn);

    const summary = this.buildCustomerSummary(shopId, customer);
    const result = {
      transaction: txn,
      total_credit: summary.total_credit,
      total_payments: summary.total_payments,
      outstanding_balance: summary.outstanding_balance,
      duplicate: false,
    };

    if (input.idempotency_key) {
      this.idempotency.set(
        `${shopId}:khata_${input.transaction_type.toLowerCase()}:${input.idempotency_key}`,
        result,
      );
    }
    return result;
  }

  getCustomerKhataHistory(shopId: string, customerId: string): KhataTransaction[] {
    const entries = this.khata.filter((k) => k.shop_id === shopId && k.customer_id === customerId);
    return attachRunningBalances(entries);
  }

  listExpenses(shopId: string): Expense[] {
    return [...this.expenses.values()]
      .filter((e) => e.shop_id === shopId)
      .sort((a, b) => b.expense_date.localeCompare(a.expense_date));
  }

  createExpense(
    shopId: string,
    input: Omit<Expense, 'id' | 'shop_id' | 'created_at' | 'updated_at'>,
  ): Expense {
    const now = new Date().toISOString();
    const expense: Expense = {
      id: crypto.randomUUID(),
      shop_id: shopId,
      ...input,
      amount: roundMoney(input.amount),
      created_at: now,
      updated_at: now,
    };
    this.expenses.set(expense.id, expense);
    return expense;
  }

  updateExpense(
    shopId: string,
    expenseId: string,
    patch: Partial<Omit<Expense, 'id' | 'shop_id' | 'created_at' | 'updated_at'>>,
  ): Expense {
    const existing = this.expenses.get(expenseId);
    if (!existing || existing.shop_id !== shopId) {
      const err = new Error('Expense not found');
      (err as Error & { code?: string }).code = 'NOT_FOUND';
      throw err;
    }
    const updated: Expense = {
      ...existing,
      ...patch,
      amount: patch.amount !== undefined ? roundMoney(patch.amount) : existing.amount,
      updated_at: new Date().toISOString(),
    };
    this.expenses.set(expenseId, updated);
    return updated;
  }

  deleteExpense(shopId: string, expenseId: string): void {
    const existing = this.expenses.get(expenseId);
    if (!existing || existing.shop_id !== shopId) {
      const err = new Error('Expense not found');
      (err as Error & { code?: string }).code = 'NOT_FOUND';
      throw err;
    }
    this.expenses.delete(expenseId);
  }

  listVoiceCommands(shopId: string): VoiceCommandRecord[] {
    return this.voiceCommands
      .filter((v) => v.shop_id === shopId)
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  }

  addVoiceCommand(record: Omit<VoiceCommandRecord, 'id' | 'created_at'>): VoiceCommandRecord {
    const full: VoiceCommandRecord = {
      ...record,
      id: crypto.randomUUID(),
      created_at: new Date().toISOString(),
    };
    this.voiceCommands.unshift(full);
    return full;
  }

  getDashboardSummary(shopId: string, days = 7): DashboardSummary {
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const periodStart = todayStart - Math.max(0, days - 1) * 86400000;

    const shopSales = this.sales.filter((s) => s.shop_id === shopId);
    const todaySales = shopSales.filter((s) => new Date(s.created_at).getTime() >= todayStart);
    const periodSales = shopSales.filter((s) => new Date(s.created_at).getTime() >= periodStart);

    const todayRevenue = roundMoney(todaySales.reduce((acc, s) => acc + s.total_amount, 0));
    const periodRevenue = roundMoney(periodSales.reduce((acc, s) => acc + s.total_amount, 0));
    const cashCollected = roundMoney(
      periodSales
        .filter((s) => s.payment_method !== 'credit' && s.payment_status === 'paid')
        .reduce((acc, s) => acc + s.total_amount, 0),
    );
    const creditSales = roundMoney(
      periodSales
        .filter((s) => s.payment_method === 'credit' || s.payment_status === 'unpaid')
        .reduce((acc, s) => acc + s.total_amount, 0),
    );

    let estProfit = 0;
    let hasCostData = false;
    for (const s of periodSales) {
      for (const item of s.items) {
        if (item.purchase_price_snapshot !== null) {
          hasCostData = true;
          estProfit += (item.unit_price - item.purchase_price_snapshot) * item.quantity;
        }
      }
    }

    const periodStartDate = new Date(periodStart).toISOString().slice(0, 10);
    const totalExpenses = roundMoney(
      this.listExpenses(shopId)
        .filter((e) => e.expense_date >= periodStartDate)
        .reduce((acc, e) => acc + e.amount, 0),
    );

    const customers = this.listCustomers(shopId);
    const pendingCustomers = customers.filter((c) => c.outstanding_balance > 0);
    const outstandingKhata = roundMoney(
      pendingCustomers.reduce((acc, c) => acc + c.outstanding_balance, 0),
    );

    const products = this.listProducts(shopId);
    const totalInventoryValue = roundMoney(
      products.reduce(
        (acc, p) => acc + p.stock_quantity * (p.purchase_price ?? p.selling_price),
        0,
      ),
    );
    const lowStockCount = products.filter((p) => p.stock_quantity <= p.low_stock_threshold).length;
    const outOfStockCount = products.filter((p) => p.stock_quantity <= 0).length;

    return {
      today_sales: todayRevenue,
      today_transactions: todaySales.length,
      period_sales: periodRevenue,
      period_transactions: periodSales.length,
      cash_collected: cashCollected,
      credit_sales: creditSales,
      total_expenses: totalExpenses,
      outstanding_khata: outstandingKhata,
      pending_customers_count: pendingCustomers.length,
      estimated_gross_profit: hasCostData ? roundMoney(estProfit) : null,
      total_inventory_value: totalInventoryValue,
      low_stock_count: lowStockCount,
      out_of_stock_count: outOfStockCount,
    };
  }

  getSalesChart(shopId: string, days = 7): SalesChartPoint[] {
    const buckets = new Map<string, { revenue: number; transactions: number; label: string }>();
    const formatter = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short' });

    for (let i = days - 1; i >= 0; i -= 1) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const iso = d.toISOString().slice(0, 10);
      buckets.set(iso, { revenue: 0, transactions: 0, label: formatter.format(d) });
    }

    for (const s of this.sales) {
      if (s.shop_id !== shopId) continue;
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
  }

  getTopProducts(shopId: string, days = 7): TopProductMetric[] {
    const cutoff = Date.now() - days * 86400000;
    const map = new Map<string, TopProductMetric>();

    for (const sale of this.sales) {
      if (sale.shop_id !== shopId || new Date(sale.created_at).getTime() < cutoff) continue;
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
  }
}

export const demoStore = new DemoStore();
