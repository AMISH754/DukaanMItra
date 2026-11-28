import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const migrationsDir = path.resolve(process.cwd(), 'supabase/migrations');

function readMigration(filename: string): string {
  return fs.readFileSync(path.join(migrationsDir, filename), 'utf8');
}

test('001_initial_schema defines all required DukaanMitra tables with numeric financial types and safe ON DELETE rules', () => {
  const sql = readMigration('20261128000001_initial_schema.sql');

  const requiredTables = [
    'public.profiles',
    'public.shops',
    'public.products',
    'public.customers',
    'public.sales',
    'public.sale_items',
    'public.khata_transactions',
    'public.expenses',
    'public.voice_commands',
    'public.idempotency_keys',
  ];

  for (const tbl of requiredTables) {
    assert.ok(sql.includes(`CREATE TABLE IF NOT EXISTS ${tbl}`), `Missing table ${tbl}`);
  }

  // Must use NUMERIC/DECIMAL for money, never floating-point types
  assert.doesNotMatch(sql, /\b(REAL|FLOAT|DOUBLE PRECISION)\b/i);
  assert.match(sql, /NUMERIC\(12,\s*2\)/i);

  // Protect financial history from casual cascade deletion
  assert.match(sql, /REFERENCES public\.sales\(id\) ON DELETE RESTRICT/);
  assert.match(sql, /REFERENCES public\.customers\(id\) ON DELETE RESTRICT/);
  assert.match(sql, /REFERENCES public\.products\(id\) ON DELETE RESTRICT/);

  // Immutable ledger triggers
  assert.match(sql, /trg_khata_immutable/);
  assert.match(sql, /trg_sales_immutable/);
  assert.match(sql, /trg_sale_items_immutable/);

  // Unique SKU per shop when provided
  assert.match(sql, /uq_products_shop_sku/);
});

test('002_rls_policies enables and forces RLS on every table with zero USING(true) policies', () => {
  const sql = readMigration('20261128000002_rls_policies.sql');

  const tables = [
    'profiles',
    'shops',
    'products',
    'customers',
    'sales',
    'sale_items',
    'khata_transactions',
    'expenses',
    'voice_commands',
    'idempotency_keys',
  ];

  for (const tbl of tables) {
    assert.ok(
      sql.includes(`ALTER TABLE public.${tbl} ENABLE ROW LEVEL SECURITY;`),
      `RLS not enabled on ${tbl}`,
    );
    assert.ok(
      sql.includes(`ALTER TABLE public.${tbl} FORCE ROW LEVEL SECURITY;`),
      `RLS not forced on ${tbl}`,
    );
  }

  const sqlNoComments = sql.replace(/--.*$/gm, '');

  // Never allow overly permissive USING (true)
  assert.doesNotMatch(sqlNoComments, /USING\s*\(\s*true\s*\)/i);
  assert.doesNotMatch(sqlNoComments, /WITH CHECK\s*\(\s*true\s*\)/i);

  // Financial tables must not have UPDATE or DELETE policies
  assert.doesNotMatch(sqlNoComments, /ON public\.khata_transactions[^;]*?FOR (UPDATE|DELETE)/i);
  assert.doesNotMatch(sqlNoComments, /ON public\.sales[^;]*?FOR (UPDATE|DELETE)/i);
  assert.doesNotMatch(sqlNoComments, /ON public\.sale_items[^;]*?FOR (UPDATE|DELETE)/i);
});

test('003_functions_and_views defines atomic RPCs and RLS-invoker balance view', () => {
  const sql = readMigration('20261128000003_functions_and_views.sql');

  assert.match(sql, /CREATE OR REPLACE VIEW public\.customer_khata_balances/);
  assert.match(sql, /security_invoker\s*=\s*true/i);
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.create_sale_atomic/);
  assert.match(sql, /FOR UPDATE/);
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.adjust_product_stock_atomic/);
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.record_khata_transaction_atomic/);
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.get_dashboard_insights/);
});
