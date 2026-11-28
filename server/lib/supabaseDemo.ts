import type { SupabaseClient } from '@supabase/supabase-js';
import { AppError } from './dataService.ts';
import {
  createAdminSupabaseClient,
  createAuthVerificationClient,
  createUserSupabaseClient,
  isSupabaseConfigured,
} from './supabase.ts';

const DEFAULT_DEMO_EMAIL = 'demo@dukaanmitra.app';
const DEFAULT_DEMO_PASSWORD = 'DukaanMitraDemo#2026';

export interface DemoSessionResult {
  mode: 'supabase';
  access_token: string;
  refresh_token: string;
}

function getDemoCredentials(): { email: string; password: string } {
  const email = (process.env.DEMO_USER_EMAIL || DEFAULT_DEMO_EMAIL).trim();
  const password = (process.env.DEMO_USER_PASSWORD || DEFAULT_DEMO_PASSWORD).trim();
  return { email, password };
}

/**
 * Idempotently seeds the demo shop, products, customers, Khata entries,
 * and expenses matching supabase/seed.sql under the authenticated user's RLS.
 */
async function ensureDemoShopSeeded(
  supabase: SupabaseClient,
  userId: string,
  email: string,
): Promise<void> {
  // 1. Ensure profile exists
  const { data: existingProfile, error: profileErr } = await supabase
    .from('profiles')
    .select('id')
    .eq('id', userId)
    .maybeSingle();
  if (profileErr) {
    throw new AppError(500, 'DEMO_SEED_ERROR', profileErr.message);
  }

  if (!existingProfile) {
    const { error: upsertProfileErr } = await supabase.from('profiles').upsert(
      {
        id: userId,
        full_name: 'Rahul Sharma',
        phone: '9876543210',
        email,
      },
      { onConflict: 'id' },
    );
    if (upsertProfileErr) {
      throw new AppError(500, 'DEMO_SEED_ERROR', upsertProfileErr.message);
    }
  }

  // 2. Ensure shop exists
  const { data: existingShop, error: shopFetchErr } = await supabase
    .from('shops')
    .select('id')
    .eq('owner_id', userId)
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle();
  if (shopFetchErr) {
    throw new AppError(500, 'DEMO_SEED_ERROR', shopFetchErr.message);
  }

  let shopId = existingShop?.id as string | undefined;
  if (!shopId) {
    const { data: createdShop, error: shopCreateErr } = await supabase
      .from('shops')
      .insert({
        owner_id: userId,
        shop_name: 'Rahul Kirana Store',
        address: 'Shop 12, Sector 61, Noida 201301',
        phone: '9876543210',
        preferred_language: 'Hinglish',
        currency: 'INR',
      })
      .select('id')
      .single();
    if (shopCreateErr || !createdShop) {
      throw new AppError(500, 'DEMO_SEED_ERROR', shopCreateErr?.message || 'Unable to create demo shop.');
    }
    shopId = createdShop.id as string;
  }

  // 3. Seed products if shop has none
  const { count: productCount, error: prodCountErr } = await supabase
    .from('products')
    .select('id', { count: 'exact', head: true })
    .eq('shop_id', shopId);
  if (prodCountErr) {
    throw new AppError(500, 'DEMO_SEED_ERROR', prodCountErr.message);
  }

  if ((productCount ?? 0) === 0) {
    const { error: prodInsertErr } = await supabase.from('products').insert([
      { shop_id: shopId, name: 'Maggi Noodles', category: 'Snacks', sku: 'SN-001', purchase_price: 11.0, selling_price: 14.0, stock_quantity: 8, low_stock_threshold: 20, unit: 'pkt' },
      { shop_id: shopId, name: 'Basmati Rice', category: 'Grocery', sku: 'GR-002', purchase_price: 78.0, selling_price: 92.0, stock_quantity: 25, low_stock_threshold: 30, unit: 'kg' },
      { shop_id: shopId, name: 'Wheat Flour (Atta)', category: 'Grocery', sku: 'GR-003', purchase_price: 38.0, selling_price: 45.0, stock_quantity: 60, low_stock_threshold: 25, unit: 'kg' },
      { shop_id: shopId, name: 'Sugar', category: 'Grocery', sku: 'GR-004', purchase_price: 40.0, selling_price: 46.0, stock_quantity: 6, low_stock_threshold: 15, unit: 'kg' },
      { shop_id: shopId, name: 'Milk 500 ml', category: 'Dairy', sku: 'DA-005', purchase_price: 26.0, selling_price: 30.0, stock_quantity: 42, low_stock_threshold: 20, unit: 'pkt' },
      { shop_id: shopId, name: 'Parle-G Biscuits', category: 'Snacks', sku: 'SN-006', purchase_price: 8.0, selling_price: 10.0, stock_quantity: 70, low_stock_threshold: 30, unit: 'pkt' },
      { shop_id: shopId, name: 'Cooking Oil', category: 'Grocery', sku: 'GR-007', purchase_price: 128.0, selling_price: 145.0, stock_quantity: 0, low_stock_threshold: 10, unit: 'L' },
      { shop_id: shopId, name: 'Salt', category: 'Grocery', sku: 'GR-008', purchase_price: 18.0, selling_price: 24.0, stock_quantity: 0, low_stock_threshold: 8, unit: 'kg' },
      { shop_id: shopId, name: 'Tea 250 g', category: 'Grocery', sku: 'GR-009', purchase_price: 92.0, selling_price: 110.0, stock_quantity: 34, low_stock_threshold: 15, unit: 'box' },
      { shop_id: shopId, name: 'Lux Soap', category: 'Household', sku: 'HH-010', purchase_price: 28.0, selling_price: 35.0, stock_quantity: 48, low_stock_threshold: 20, unit: 'piece' },
    ]);
    if (prodInsertErr) {
      throw new AppError(500, 'DEMO_SEED_ERROR', prodInsertErr.message);
    }
  }

  // 4. Seed customers & Khata ledger if shop has none
  const { count: customerCount, error: custCountErr } = await supabase
    .from('customers')
    .select('id', { count: 'exact', head: true })
    .eq('shop_id', shopId);
  if (custCountErr) {
    throw new AppError(500, 'DEMO_SEED_ERROR', custCountErr.message);
  }

  if ((customerCount ?? 0) === 0) {
    const { data: insertedCustomers, error: custInsertErr } = await supabase
      .from('customers')
      .insert([
        { shop_id: shopId, name: 'Ramesh', phone: '9810122334', address: 'Block B, Sector 61' },
        { shop_id: shopId, name: 'Suresh', phone: '9911067788', address: 'Block C, Sector 61' },
        { shop_id: shopId, name: 'Amit', phone: '9873345120', address: 'Near Main Market' },
        { shop_id: shopId, name: 'Priya', phone: '9899011223', address: 'Block A, Sector 61' },
      ])
      .select('id, name');
    if (custInsertErr || !insertedCustomers) {
      throw new AppError(500, 'DEMO_SEED_ERROR', custInsertErr?.message || 'Unable to seed customers.');
    }

    const byName = new Map(insertedCustomers.map((c) => [String(c.name), String(c.id)]));
    const rameshId = byName.get('Ramesh');
    const sureshId = byName.get('Suresh');
    const amitId = byName.get('Amit');

    const khataRows: Array<{
      shop_id: string;
      customer_id: string;
      transaction_type: 'CREDIT' | 'PAYMENT';
      amount: number;
      description: string;
    }> = [];
    if (rameshId) {
      khataRows.push(
        { shop_id: shopId, customer_id: rameshId, transaction_type: 'CREDIT', amount: 1900.0, description: 'Monthly & weekly ration' },
        { shop_id: shopId, customer_id: rameshId, transaction_type: 'PAYMENT', amount: 1200.0, description: 'Cash wapsi' },
        { shop_id: shopId, customer_id: rameshId, transaction_type: 'CREDIT', amount: 500.0, description: 'Udhaar (voice)' },
      );
    }
    if (sureshId) {
      khataRows.push(
        { shop_id: shopId, customer_id: sureshId, transaction_type: 'CREDIT', amount: 1500.0, description: 'Grocery supplies' },
        { shop_id: shopId, customer_id: sureshId, transaction_type: 'PAYMENT', amount: 400.0, description: 'UPI payment' },
      );
    }
    if (amitId) {
      khataRows.push({
        shop_id: shopId,
        customer_id: amitId,
        transaction_type: 'CREDIT',
        amount: 800.0,
        description: 'Household items',
      });
    }

    if (khataRows.length > 0) {
      const { error: khataErr } = await supabase.from('khata_transactions').insert(khataRows);
      if (khataErr) {
        throw new AppError(500, 'DEMO_SEED_ERROR', khataErr.message);
      }
    }
  }

  // 5. Seed sample expenses if shop has none
  const { count: expenseCount, error: expCountErr } = await supabase
    .from('expenses')
    .select('id', { count: 'exact', head: true })
    .eq('shop_id', shopId);
  if (expCountErr) {
    throw new AppError(500, 'DEMO_SEED_ERROR', expCountErr.message);
  }

  if ((expenseCount ?? 0) === 0) {
    const twoDaysAgo = new Date(Date.now() - 2 * 86_400_000).toISOString().slice(0, 10);
    const today = new Date().toISOString().slice(0, 10);
    const { error: expInsertErr } = await supabase.from('expenses').insert([
      { shop_id: shopId, title: 'Shop Electricity Bill', category: 'Utilities', amount: 1450.0, description: 'Monthly commercial meter', expense_date: twoDaysAgo },
      { shop_id: shopId, title: 'Wholesale Transport', category: 'Logistics', amount: 420.0, description: 'Tempo delivery from mandi', expense_date: today },
    ]);
    if (expInsertErr) {
      throw new AppError(500, 'DEMO_SEED_ERROR', expInsertErr.message);
    }
  }
}

/**
 * Signs into (or provisions and seeds) a real Supabase Auth demo account
 * so users can skip login while working directly against Supabase PostgreSQL + RLS.
 */
export async function createSupabaseDemoSession(): Promise<DemoSessionResult> {
  if (!isSupabaseConfigured()) {
    throw new AppError(400, 'SUPABASE_NOT_CONFIGURED', 'Supabase is not configured.');
  }

  const { email, password } = getDemoCredentials();
  const authClient = createAuthVerificationClient();

  let signInResult = await authClient.auth.signInWithPassword({ email, password });

  if (signInResult.error || !signInResult.data.session) {
    const admin = createAdminSupabaseClient();
    if (admin) {
      await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { full_name: 'Rahul Sharma', phone: '9876543210' },
      });
      signInResult = await authClient.auth.signInWithPassword({ email, password });
    } else {
      const signUpResult = await authClient.auth.signUp({
        email,
        password,
        options: {
          data: { full_name: 'Rahul Sharma', phone: '9876543210' },
        },
      });

      if (signUpResult.data.session) {
        signInResult = { data: signUpResult.data, error: null } as typeof signInResult;
      } else if (signUpResult.data.user && !signUpResult.data.session) {
        throw new AppError(
          409,
          'DEMO_EMAIL_CONFIRMATION_REQUIRED',
          `Demo account (${email}) was created, but Email Confirmation is enabled in Supabase. Confirm it in Supabase Auth -> Users, disable "Confirm email" under Authentication -> Providers -> Email, or set DEMO_USER_EMAIL / DEMO_USER_PASSWORD in .env.`,
        );
      } else {
        throw new AppError(
          401,
          'DEMO_LOGIN_FAILED',
          signUpResult.error?.message ||
            signInResult.error?.message ||
            'Unable to sign in to the Supabase demo user. Set DEMO_USER_EMAIL and DEMO_USER_PASSWORD in .env.',
        );
      }
    }
  }

  const session = signInResult.data.session;
  const user = signInResult.data.user;
  if (!session || !user) {
    throw new AppError(
      401,
      'DEMO_LOGIN_FAILED',
      signInResult.error?.message || 'Unable to establish a Supabase demo session.',
    );
  }

  const userClient = createUserSupabaseClient(session.access_token);
  await ensureDemoShopSeeded(userClient, user.id, user.email || email);

  return {
    mode: 'supabase',
    access_token: session.access_token,
    refresh_token: session.refresh_token,
  };
}
