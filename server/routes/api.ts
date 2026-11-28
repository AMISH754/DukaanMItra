import { Router, type NextFunction, type Request, type Response } from 'express';
import { ZodError } from 'zod';
import { DEMO_ACCESS_TOKEN, requireAuth, requireShop } from '../middleware/auth.ts';
import { AppError, dataService } from '../lib/dataService.ts';
import { isSupabaseConfigured } from '../lib/supabase.ts';
import { createSupabaseDemoSession } from '../lib/supabaseDemo.ts';
import {
  customerCreateSchema,
  customerUpdateSchema,
  expenseCreateSchema,
  expenseUpdateSchema,
  khataEntrySchema,
  productCreateSchema,
  productUpdateSchema,
  profileUpdateSchema,
  saleCreateSchema,
  shopCreateSchema,
  shopUpdateSchema,
  stockAdjustSchema,
  uuidSchema,
  voiceCommandSchema,
} from '../lib/validation.ts';
import { computeRestockOrderQty } from '../lib/domainLogic.ts';
import { processVoiceCommand } from '../lib/geminiVoice.ts';

type AsyncHandler = (req: Request, res: Response, next: NextFunction) => Promise<void>;

const asyncHandler = (fn: AsyncHandler) => (req: Request, res: Response, next: NextFunction) => {
  fn(req, res, next).catch(next);
};

function getIdempotencyKey(req: Request, bodyKey?: string): string | undefined {
  const headerVal = req.headers['x-idempotency-key'];
  const key = (typeof headerVal === 'string' ? headerVal : bodyKey || '').trim();
  return key.length > 0 ? key : undefined;
}

function parseDaysParam(value: unknown, fallback = 7): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(365, Math.max(1, Math.floor(parsed)));
}

export function createApiRouter(): Router {
  const router = Router();

  // ---------------------------------------------------------------------------
  // Health & Environment Mode Check
  // ---------------------------------------------------------------------------
  router.get('/health', (_req, res) => {
    const supabaseReady = isSupabaseConfigured();
    const geminiReady = Boolean(
      process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY',
    );
    res.json({
      success: true,
      data: {
        status: 'ok',
        mode: supabaseReady ? 'supabase' : 'demo',
        supabase_configured: supabaseReady,
        gemini_configured: geminiReady,
        timestamp: new Date().toISOString(),
      },
    });
  });

  router.post(
    '/auth/demo',
    asyncHandler(async (_req, res) => {
      if (!isSupabaseConfigured()) {
        res.json({
          success: true,
          data: {
            mode: 'demo',
            demo_token: DEMO_ACCESS_TOKEN,
          },
        });
        return;
      }

      const demoSession = await createSupabaseDemoSession();
      res.json({ success: true, data: demoSession });
    }),
  );

  // ---------------------------------------------------------------------------
  // Authentication / Profile
  // ---------------------------------------------------------------------------
  router.get(
    '/profile',
    requireAuth,
    asyncHandler(async (req, res) => {
      const profile = await dataService.getProfile(req.auth!);
      res.json({ success: true, data: profile });
    }),
  );

  router.put(
    '/profile',
    requireAuth,
    asyncHandler(async (req, res) => {
      const payload = profileUpdateSchema.parse(req.body);
      const profile = await dataService.updateProfile(req.auth!, payload);
      res.json({ success: true, data: profile });
    }),
  );

  // ---------------------------------------------------------------------------
  // Shop
  // ---------------------------------------------------------------------------
  router.get(
    '/shop',
    requireAuth,
    asyncHandler(async (req, res) => {
      const shop = await dataService.getShop(req.auth!);
      res.json({ success: true, data: shop });
    }),
  );

  router.post(
    '/shop',
    requireAuth,
    asyncHandler(async (req, res) => {
      const payload = shopCreateSchema.parse(req.body);
      const existing = await dataService.getShop(req.auth!);
      if (existing) {
        const updated = await dataService.updateShop(req.auth!, existing.id, payload);
        res.status(200).json({ success: true, data: updated });
        return;
      }
      const shop = await dataService.createShop(req.auth!, payload);
      res.status(201).json({ success: true, data: shop });
    }),
  );

  router.put(
    '/shop',
    requireAuth,
    requireShop,
    asyncHandler(async (req, res) => {
      const payload = shopUpdateSchema.parse(req.body);
      const shop = await dataService.updateShop(req.auth!, req.shop!.id, payload);
      res.json({ success: true, data: shop });
    }),
  );

  // ---------------------------------------------------------------------------
  // Products (Inventory)
  // ---------------------------------------------------------------------------
  router.get(
    '/products',
    requireAuth,
    requireShop,
    asyncHandler(async (req, res) => {
      const products = await dataService.listProducts(req.auth!, req.shop!.id);
      res.json({ success: true, data: products });
    }),
  );

  router.get(
    '/products/low-stock',
    requireAuth,
    requireShop,
    asyncHandler(async (req, res) => {
      const products = await dataService.listLowStockProducts(req.auth!, req.shop!.id);
      res.json({ success: true, data: products });
    }),
  );

  router.get(
    '/products/:id',
    requireAuth,
    requireShop,
    asyncHandler(async (req, res) => {
      const id = uuidSchema.parse(req.params.id);
      const product = await dataService.getProduct(req.auth!, req.shop!.id, id);
      res.json({ success: true, data: product });
    }),
  );

  router.post(
    '/products',
    requireAuth,
    requireShop,
    asyncHandler(async (req, res) => {
      const payload = productCreateSchema.parse(req.body);
      const product = await dataService.createProduct(req.auth!, req.shop!.id, payload);
      res.status(201).json({ success: true, data: product });
    }),
  );

  router.put(
    '/products/:id',
    requireAuth,
    requireShop,
    asyncHandler(async (req, res) => {
      const id = uuidSchema.parse(req.params.id);
      const payload = productUpdateSchema.parse(req.body);
      const product = await dataService.updateProduct(req.auth!, req.shop!.id, id, payload);
      res.json({ success: true, data: product });
    }),
  );

  router.post(
    '/products/:id/stock',
    requireAuth,
    requireShop,
    asyncHandler(async (req, res) => {
      const id = uuidSchema.parse(req.params.id);
      const payload = stockAdjustSchema.parse(req.body);
      const idempotencyKey = getIdempotencyKey(req, payload.idempotency_key);
      const result = await dataService.adjustProductStock(
        req.auth!,
        req.shop!.id,
        id,
        payload.delta,
        idempotencyKey,
      );
      res.json({ success: true, data: result });
    }),
  );

  router.delete(
    '/products/:id',
    requireAuth,
    requireShop,
    asyncHandler(async (req, res) => {
      const id = uuidSchema.parse(req.params.id);
      await dataService.deleteProduct(req.auth!, req.shop!.id, id);
      res.json({ success: true, data: { deleted: true, id } });
    }),
  );

  // ---------------------------------------------------------------------------
  // Customers
  // ---------------------------------------------------------------------------
  router.get(
    '/customers',
    requireAuth,
    requireShop,
    asyncHandler(async (req, res) => {
      const customers = await dataService.listCustomers(req.auth!, req.shop!.id);
      res.json({ success: true, data: customers });
    }),
  );

  router.get(
    '/customers/:id',
    requireAuth,
    requireShop,
    asyncHandler(async (req, res) => {
      const id = uuidSchema.parse(req.params.id);
      const customer = await dataService.getCustomer(req.auth!, req.shop!.id, id);
      res.json({ success: true, data: customer });
    }),
  );

  router.post(
    '/customers',
    requireAuth,
    requireShop,
    asyncHandler(async (req, res) => {
      const payload = customerCreateSchema.parse(req.body);
      const customer = await dataService.createCustomer(req.auth!, req.shop!.id, payload);
      res.status(201).json({ success: true, data: customer });
    }),
  );

  router.put(
    '/customers/:id',
    requireAuth,
    requireShop,
    asyncHandler(async (req, res) => {
      const id = uuidSchema.parse(req.params.id);
      const payload = customerUpdateSchema.parse(req.body);
      const customer = await dataService.updateCustomer(req.auth!, req.shop!.id, id, payload);
      res.json({ success: true, data: customer });
    }),
  );

  // ---------------------------------------------------------------------------
  // Sales (Atomic creation & stock deduction)
  // ---------------------------------------------------------------------------
  router.get(
    '/sales',
    requireAuth,
    requireShop,
    asyncHandler(async (req, res) => {
      const sales = await dataService.listSales(req.auth!, req.shop!.id);
      res.json({ success: true, data: sales });
    }),
  );

  router.get(
    '/sales/summary',
    requireAuth,
    requireShop,
    asyncHandler(async (req, res) => {
      const days = parseDaysParam(req.query.days, 7);
      const summary = await dataService.getDashboardSummary(req.auth!, req.shop!.id, days);
      res.json({
        success: true,
        data: {
          today_sales: summary.today_sales,
          today_transactions: summary.today_transactions,
          period_sales: summary.period_sales,
          period_transactions: summary.period_transactions,
          cash_collected: summary.cash_collected,
          credit_sales: summary.credit_sales,
        },
      });
    }),
  );

  router.get(
    '/sales/:id',
    requireAuth,
    requireShop,
    asyncHandler(async (req, res) => {
      const id = uuidSchema.parse(req.params.id);
      const sale = await dataService.getSale(req.auth!, req.shop!.id, id);
      res.json({ success: true, data: sale });
    }),
  );

  router.post(
    '/sales',
    requireAuth,
    requireShop,
    asyncHandler(async (req, res) => {
      const payload = saleCreateSchema.parse(req.body);
      const idempotencyKey = getIdempotencyKey(req, payload.idempotency_key);
      const result = await dataService.createSale(req.auth!, req.shop!.id, {
        ...payload,
        idempotency_key: idempotencyKey,
      });
      res.status(result.duplicate ? 200 : 201).json({ success: true, data: result });
    }),
  );

  // ---------------------------------------------------------------------------
  // Digital Khata (Immutable ledger)
  // ---------------------------------------------------------------------------
  router.get(
    '/khata',
    requireAuth,
    requireShop,
    asyncHandler(async (req, res) => {
      const customers = await dataService.listCustomers(req.auth!, req.shop!.id);
      const totalOutstanding = customers.reduce(
        (acc, c) => acc + Math.max(0, c.outstanding_balance),
        0,
      );
      const totalCredit = customers.reduce((acc, c) => acc + c.total_credit, 0);
      const totalPayments = customers.reduce((acc, c) => acc + c.total_payments, 0);
      const customersWithBalance = customers.filter((c) => c.outstanding_balance > 0).length;

      res.json({
        success: true,
        data: {
          summary: {
            total_outstanding: Math.round(totalOutstanding * 100) / 100,
            customers_with_balance: customersWithBalance,
            total_credit: Math.round(totalCredit * 100) / 100,
            total_payments: Math.round(totalPayments * 100) / 100,
          },
          customers,
        },
      });
    }),
  );

  router.post(
    '/khata/credit',
    requireAuth,
    requireShop,
    asyncHandler(async (req, res) => {
      const payload = khataEntrySchema.parse(req.body);
      const idempotencyKey = getIdempotencyKey(req, payload.idempotency_key);
      const result = await dataService.recordKhata(req.auth!, req.shop!.id, {
        ...payload,
        transaction_type: 'CREDIT',
        idempotency_key: idempotencyKey,
      });
      res.status(result.duplicate ? 200 : 201).json({ success: true, data: result });
    }),
  );

  router.post(
    '/khata/payment',
    requireAuth,
    requireShop,
    asyncHandler(async (req, res) => {
      const payload = khataEntrySchema.parse(req.body);
      const idempotencyKey = getIdempotencyKey(req, payload.idempotency_key);
      const result = await dataService.recordKhata(req.auth!, req.shop!.id, {
        ...payload,
        transaction_type: 'PAYMENT',
        idempotency_key: idempotencyKey,
      });
      res.status(result.duplicate ? 200 : 201).json({ success: true, data: result });
    }),
  );

  router.get(
    '/khata/customer/:customerId',
    requireAuth,
    requireShop,
    asyncHandler(async (req, res) => {
      const customerId = uuidSchema.parse(req.params.customerId);
      const customer = await dataService.getCustomer(req.auth!, req.shop!.id, customerId);
      res.json({ success: true, data: customer });
    }),
  );

  router.get(
    '/khata/customer/:customerId/history',
    requireAuth,
    requireShop,
    asyncHandler(async (req, res) => {
      const customerId = uuidSchema.parse(req.params.customerId);
      await dataService.getCustomer(req.auth!, req.shop!.id, customerId);
      const history = await dataService.getCustomerKhataHistory(
        req.auth!,
        req.shop!.id,
        customerId,
      );
      res.json({ success: true, data: history });
    }),
  );

  // ---------------------------------------------------------------------------
  // Expenses
  // ---------------------------------------------------------------------------
  router.get(
    '/expenses',
    requireAuth,
    requireShop,
    asyncHandler(async (req, res) => {
      const expenses = await dataService.listExpenses(req.auth!, req.shop!.id);
      res.json({ success: true, data: expenses });
    }),
  );

  router.post(
    '/expenses',
    requireAuth,
    requireShop,
    asyncHandler(async (req, res) => {
      const payload = expenseCreateSchema.parse(req.body);
      const expense = await dataService.createExpense(req.auth!, req.shop!.id, {
        ...payload,
        expense_date: payload.expense_date || new Date().toISOString().slice(0, 10),
      });
      res.status(201).json({ success: true, data: expense });
    }),
  );

  router.put(
    '/expenses/:id',
    requireAuth,
    requireShop,
    asyncHandler(async (req, res) => {
      const id = uuidSchema.parse(req.params.id);
      const payload = expenseUpdateSchema.parse(req.body);
      const expense = await dataService.updateExpense(req.auth!, req.shop!.id, id, payload);
      res.json({ success: true, data: expense });
    }),
  );

  router.delete(
    '/expenses/:id',
    requireAuth,
    requireShop,
    asyncHandler(async (req, res) => {
      const id = uuidSchema.parse(req.params.id);
      await dataService.deleteExpense(req.auth!, req.shop!.id, id);
      res.json({ success: true, data: { deleted: true, id } });
    }),
  );

  // ---------------------------------------------------------------------------
  // Dashboard & Analytics
  // ---------------------------------------------------------------------------
  router.get(
    '/dashboard/summary',
    requireAuth,
    requireShop,
    asyncHandler(async (req, res) => {
      const days = parseDaysParam(req.query.days, 7);
      const summary = await dataService.getDashboardSummary(req.auth!, req.shop!.id, days);
      res.json({ success: true, data: summary });
    }),
  );

  router.get(
    '/dashboard/sales-chart',
    requireAuth,
    requireShop,
    asyncHandler(async (req, res) => {
      const days = parseDaysParam(req.query.days, 7);
      const points = await dataService.getSalesChart(req.auth!, req.shop!.id, days);
      res.json({ success: true, data: points });
    }),
  );

  router.get(
    '/dashboard/top-products',
    requireAuth,
    requireShop,
    asyncHandler(async (req, res) => {
      const days = parseDaysParam(req.query.days, 7);
      const top = await dataService.getTopProducts(req.auth!, req.shop!.id, days);
      res.json({ success: true, data: top });
    }),
  );

  router.get(
    '/dashboard/low-stock',
    requireAuth,
    requireShop,
    asyncHandler(async (req, res) => {
      const [lowStock, topProducts] = await Promise.all([
        dataService.listLowStockProducts(req.auth!, req.shop!.id),
        dataService.getTopProducts(req.auth!, req.shop!.id, 7),
      ]);
      const salesByProd = new Map(topProducts.map((t) => [t.product_id, t.quantity_sold]));
      const withRestock = lowStock.map((p) => ({
        ...p,
        suggested_order_qty: computeRestockOrderQty(p, salesByProd.get(p.id) ?? 0),
      }));
      res.json({ success: true, data: withRestock });
    }),
  );

  router.get(
    '/dashboard/pending-payments',
    requireAuth,
    requireShop,
    asyncHandler(async (req, res) => {
      const customers = await dataService.listCustomers(req.auth!, req.shop!.id);
      res.json({
        success: true,
        data: customers.filter((c) => c.outstanding_balance > 0),
      });
    }),
  );

  // ---------------------------------------------------------------------------
  // Voice AI Command Pipeline
  // ---------------------------------------------------------------------------
  router.get(
    '/voice/history',
    requireAuth,
    requireShop,
    asyncHandler(async (req, res) => {
      const history = await dataService.listVoiceCommands(req.auth!, req.shop!.id);
      res.json({ success: true, data: history });
    }),
  );

  router.post(
    '/voice/command',
    requireAuth,
    requireShop,
    asyncHandler(async (req, res) => {
      const payload = voiceCommandSchema.parse(req.body);
      const idempotencyKey = getIdempotencyKey(req, payload.idempotency_key);
      const result = await processVoiceCommand(req.auth!, req.shop!, {
        text: payload.text,
        language: payload.language,
        idempotencyKey,
        confirmed: payload.confirmed,
      });
      res.json({ success: true, data: result });
    }),
  );

  // ---------------------------------------------------------------------------
  // Centralized API Error Handler
  // ---------------------------------------------------------------------------
  router.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof ZodError) {
      res.status(400).json({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: err.issues.map((i) => `${i.path.join('.') || 'input'}: ${i.message}`).join('; '),
          details: err.issues,
        },
      });
      return;
    }

    if (err instanceof AppError) {
      res.status(err.statusCode).json({
        success: false,
        error: {
          code: err.code,
          message: err.message,
        },
      });
      return;
    }

    console.error('Unhandled API error:', err instanceof Error ? err.message : 'unknown');
    res.status(500).json({
      success: false,
      error: {
        code: 'INTERNAL_ERROR',
        message: 'An unexpected server error occurred.',
      },
    });
  });

  return router;
}
