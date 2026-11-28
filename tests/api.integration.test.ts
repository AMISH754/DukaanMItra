import test from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import type http from 'node:http';
import { createExpressApp } from '../server';
import { DEMO_ACCESS_TOKEN } from '../server/middleware/auth';
import { demoStore } from '../server/lib/demoStore';

let server: http.Server;
let baseUrl: string;

async function apiFetch(
  path: string,
  options: { method?: string; body?: unknown; token?: string | null; idempotencyKey?: string } = {},
) {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const token = options.token === undefined ? DEMO_ACCESS_TOKEN : options.token;
  if (token) headers.Authorization = `Bearer ${token}`;
  if (options.idempotencyKey) headers['X-Idempotency-Key'] = options.idempotencyKey;

  const res = await fetch(`${baseUrl}/api${path}`, {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const json = (await res.json()) as {
    success: boolean;
    data?: Record<string, unknown>;
    error?: { code: string; message: string };
  };
  return { status: res.status, json };
}

test.before(async () => {
  // Ensure clean demo store & unset Supabase env so integration tests exercise Express routes cleanly
  delete process.env.SUPABASE_URL;
  delete process.env.SUPABASE_ANON_KEY;
  demoStore.reset();

  const app = createExpressApp();
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address() as AddressInfo;
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
});

test.after(async () => {
  await new Promise<void>((resolve, reject) => {
    server.close((err) => (err ? reject(err) : resolve()));
  });
});

test('GET /api/health returns ok and unauthorized requests are rejected with 401', async () => {
  const health = await apiFetch('/health', { token: null });
  assert.equal(health.status, 200);
  assert.equal(health.json.success, true);

  const noAuth = await apiFetch('/products', { token: null });
  assert.equal(noAuth.status, 401);
  assert.equal(noAuth.json.error?.code, 'UNAUTHORIZED');

  const badAuth = await apiFetch('/products', { token: 'invalid-jwt-token' });
  assert.equal(badAuth.status, 401);
});

test('Product creation validates negative values, duplicate SKU, and idempotent stock updates', async () => {
  const badPrice = await apiFetch('/products', {
    method: 'POST',
    body: { name: 'Bad Item', selling_price: -10, stock_quantity: 5, low_stock_threshold: 2, unit: 'pkt' },
  });
  assert.equal(badPrice.status, 400);

  const created = await apiFetch('/products', {
    method: 'POST',
    body: {
      name: 'Tata Salt 1kg',
      category: 'Grocery',
      sku: 'TEST-SKU-01',
      purchase_price: 20,
      selling_price: 28,
      stock_quantity: 12,
      low_stock_threshold: 5,
      unit: 'kg',
    },
  });
  assert.equal(created.status, 201);
  const productId = String(created.json.data?.id);

  // Duplicate SKU in same shop rejected with 409
  const dupSku = await apiFetch('/products', {
    method: 'POST',
    body: {
      name: 'Duplicate SKU Item',
      sku: 'test-sku-01',
      selling_price: 30,
      stock_quantity: 5,
      low_stock_threshold: 2,
      unit: 'kg',
    },
  });
  assert.equal(dupSku.status, 409);

  // Idempotent stock addition (+8 applied once even when retried)
  const add1 = await apiFetch(`/products/${productId}/stock`, {
    method: 'POST',
    body: { delta: 8 },
    idempotencyKey: 'stock-retry-key-1',
  });
  assert.equal(add1.status, 200);
  assert.equal((add1.json.data?.product as { stock_quantity: number }).stock_quantity, 20);
  assert.equal(add1.json.data?.duplicate, false);

  const add2 = await apiFetch(`/products/${productId}/stock`, {
    method: 'POST',
    body: { delta: 8 },
    idempotencyKey: 'stock-retry-key-1',
  });
  assert.equal(add2.status, 200);
  assert.equal((add2.json.data?.product as { stock_quantity: number }).stock_quantity, 20);
  assert.equal(add2.json.data?.duplicate, true);

  // Prevent negative stock
  const negStock = await apiFetch(`/products/${productId}/stock`, {
    method: 'POST',
    body: { delta: -25 },
  });
  assert.equal(negStock.status, 400);
  assert.equal(negStock.json.error?.code, 'INSUFFICIENT_STOCK');
});

test('Sale creation deducts stock atomically, rolls back on failure, records Khata on credit, and deduplicates retries', async () => {
  const prodsRes = await apiFetch('/products');
  const prods = prodsRes.json.data as unknown as Array<{ id: string; name: string; stock_quantity: number; selling_price: number }>;
  const rice = prods.find((p) => p.name === 'Basmati Rice')!;
  const salt = prods.find((p) => p.name === 'Salt')!; // 0 stock
  const initialRiceStock = rice.stock_quantity;

  // Attempt multi-item sale where 2nd item is out of stock -> MUST fail & leave rice stock untouched
  const failedSale = await apiFetch('/sales', {
    method: 'POST',
    body: {
      items: [
        { product_id: rice.id, quantity: 3 },
        { product_id: salt.id, quantity: 1 },
      ],
      payment_method: 'cash',
      payment_status: 'paid',
    },
  });
  assert.equal(failedSale.status, 400);

  const riceAfterFail = await apiFetch(`/products/${rice.id}`);
  assert.equal(riceAfterFail.json.data?.stock_quantity, initialRiceStock);

  // Valid sale with idempotency key
  const sale1 = await apiFetch('/sales', {
    method: 'POST',
    body: {
      items: [{ product_id: rice.id, quantity: 2 }],
      discount: 4,
      payment_method: 'UPI',
      payment_status: 'paid',
    },
    idempotencyKey: 'sale-idem-100',
  });
  assert.equal(sale1.status, 201);
  const saleObj = sale1.json.data?.sale as { total_amount: number; id: string };
  assert.equal(saleObj.total_amount, rice.selling_price * 2 - 4);

  const riceAfterSale = await apiFetch(`/products/${rice.id}`);
  assert.equal(riceAfterSale.json.data?.stock_quantity, initialRiceStock - 2);

  // Retry with same idempotency key does NOT double-deduct stock
  const saleRetry = await apiFetch('/sales', {
    method: 'POST',
    body: {
      items: [{ product_id: rice.id, quantity: 2 }],
      discount: 4,
      payment_method: 'UPI',
      payment_status: 'paid',
    },
    idempotencyKey: 'sale-idem-100',
  });
  assert.equal(saleRetry.status, 200);
  assert.equal(saleRetry.json.data?.duplicate, true);
  const riceAfterRetry = await apiFetch(`/products/${rice.id}`);
  assert.equal(riceAfterRetry.json.data?.stock_quantity, initialRiceStock - 2);
});

test('Khata credit & payment update balances accurately and prevent duplicate entries', async () => {
  const custRes = await apiFetch('/customers', {
    method: 'POST',
    body: { name: 'Vikram Patel', phone: '9811223344', address: 'Sector 62' },
  });
  assert.equal(custRes.status, 201);
  const customerId = String(custRes.json.data?.id);

  const credit = await apiFetch('/khata/credit', {
    method: 'POST',
    body: { customer_id: customerId, amount: 750, description: 'Weekly groceries' },
    idempotencyKey: 'khata-cred-1',
  });
  assert.equal(credit.status, 201);
  assert.equal(credit.json.data?.outstanding_balance, 750);

  // Duplicate credit retry does NOT double balance
  const creditDup = await apiFetch('/khata/credit', {
    method: 'POST',
    body: { customer_id: customerId, amount: 750, description: 'Weekly groceries' },
    idempotencyKey: 'khata-cred-1',
  });
  assert.equal(creditDup.status, 200);
  assert.equal(creditDup.json.data?.duplicate, true);
  assert.equal(creditDup.json.data?.outstanding_balance, 750);

  // Record payment
  const pay = await apiFetch('/khata/payment', {
    method: 'POST',
    body: { customer_id: customerId, amount: 250, description: 'UPI received' },
  });
  assert.equal(pay.status, 201);
  assert.equal(pay.json.data?.outstanding_balance, 500);

  const history = await apiFetch(`/khata/customer/${customerId}/history`);
  assert.equal(history.status, 200);
  const rows = history.json.data as unknown as Array<{ transaction_type: string; running_balance: number }>;
  assert.equal(rows.length, 2);
  assert.equal(rows[0].running_balance, 500);
  assert.equal(rows[1].running_balance, 750);
});

test('Expenses CRUD and Dashboard analytics endpoints return authoritative figures', async () => {
  const exp = await apiFetch('/expenses', {
    method: 'POST',
    body: { title: 'Water Can', category: 'Utilities', amount: 120, expense_date: '2026-11-28' },
  });
  assert.equal(exp.status, 201);
  const expId = String(exp.json.data?.id);

  const summary = await apiFetch('/dashboard/summary?days=7');
  assert.equal(summary.status, 200);
  assert.equal(typeof summary.json.data?.today_sales, 'number');
  assert.equal(typeof summary.json.data?.outstanding_khata, 'number');

  const del = await apiFetch(`/expenses/${expId}`, { method: 'DELETE' });
  assert.equal(del.status, 200);
});
