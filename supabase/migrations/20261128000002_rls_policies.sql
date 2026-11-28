-- ============================================================================
-- Migration 002: Strict Row Level Security (RLS) Policies
-- Enforces complete tenant isolation per authenticated shop owner.
-- Zero USING(true) policies; no RLS recursion; immutable financial history.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Secure non-recursive ownership helper
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_shop_owner(p_shop_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.shops s
    WHERE s.id = p_shop_id
      AND s.owner_id = auth.uid()
  );
$$;

REVOKE ALL ON FUNCTION public.is_shop_owner(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_shop_owner(UUID) TO authenticated;

-- ----------------------------------------------------------------------------
-- Enable & Force RLS on all user-facing tables
-- ----------------------------------------------------------------------------
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles FORCE ROW LEVEL SECURITY;

ALTER TABLE public.shops ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shops FORCE ROW LEVEL SECURITY;

ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products FORCE ROW LEVEL SECURITY;

ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customers FORCE ROW LEVEL SECURITY;

ALTER TABLE public.sales ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales FORCE ROW LEVEL SECURITY;

ALTER TABLE public.sale_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sale_items FORCE ROW LEVEL SECURITY;

ALTER TABLE public.khata_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.khata_transactions FORCE ROW LEVEL SECURITY;

ALTER TABLE public.expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expenses FORCE ROW LEVEL SECURITY;

ALTER TABLE public.voice_commands ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.voice_commands FORCE ROW LEVEL SECURITY;

ALTER TABLE public.idempotency_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.idempotency_keys FORCE ROW LEVEL SECURITY;

-- ----------------------------------------------------------------------------
-- A. profiles policies
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS profiles_select_own ON public.profiles;
CREATE POLICY profiles_select_own ON public.profiles
  FOR SELECT TO authenticated
  USING (id = auth.uid());

DROP POLICY IF EXISTS profiles_insert_own ON public.profiles;
CREATE POLICY profiles_insert_own ON public.profiles
  FOR INSERT TO authenticated
  WITH CHECK (id = auth.uid());

DROP POLICY IF EXISTS profiles_update_own ON public.profiles;
CREATE POLICY profiles_update_own ON public.profiles
  FOR UPDATE TO authenticated
  USING (id = auth.uid())
  WITH CHECK (id = auth.uid());

-- ----------------------------------------------------------------------------
-- B. shops policies
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS shops_select_own ON public.shops;
CREATE POLICY shops_select_own ON public.shops
  FOR SELECT TO authenticated
  USING (owner_id = auth.uid());

DROP POLICY IF EXISTS shops_insert_own ON public.shops;
CREATE POLICY shops_insert_own ON public.shops
  FOR INSERT TO authenticated
  WITH CHECK (owner_id = auth.uid());

DROP POLICY IF EXISTS shops_update_own ON public.shops;
CREATE POLICY shops_update_own ON public.shops
  FOR UPDATE TO authenticated
  USING (owner_id = auth.uid())
  WITH CHECK (owner_id = auth.uid());

-- ----------------------------------------------------------------------------
-- C. products policies
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS products_select_own_shop ON public.products;
CREATE POLICY products_select_own_shop ON public.products
  FOR SELECT TO authenticated
  USING (public.is_shop_owner(shop_id));

DROP POLICY IF EXISTS products_insert_own_shop ON public.products;
CREATE POLICY products_insert_own_shop ON public.products
  FOR INSERT TO authenticated
  WITH CHECK (public.is_shop_owner(shop_id));

DROP POLICY IF EXISTS products_update_own_shop ON public.products;
CREATE POLICY products_update_own_shop ON public.products
  FOR UPDATE TO authenticated
  USING (public.is_shop_owner(shop_id))
  WITH CHECK (public.is_shop_owner(shop_id));

DROP POLICY IF EXISTS products_delete_own_shop ON public.products;
CREATE POLICY products_delete_own_shop ON public.products
  FOR DELETE TO authenticated
  USING (public.is_shop_owner(shop_id));

-- ----------------------------------------------------------------------------
-- D. customers policies
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS customers_select_own_shop ON public.customers;
CREATE POLICY customers_select_own_shop ON public.customers
  FOR SELECT TO authenticated
  USING (public.is_shop_owner(shop_id));

DROP POLICY IF EXISTS customers_insert_own_shop ON public.customers;
CREATE POLICY customers_insert_own_shop ON public.customers
  FOR INSERT TO authenticated
  WITH CHECK (public.is_shop_owner(shop_id));

DROP POLICY IF EXISTS customers_update_own_shop ON public.customers;
CREATE POLICY customers_update_own_shop ON public.customers
  FOR UPDATE TO authenticated
  USING (public.is_shop_owner(shop_id))
  WITH CHECK (public.is_shop_owner(shop_id));

-- Customers with ledger/sale history cannot be deleted casually; no DELETE policy granted.

-- ----------------------------------------------------------------------------
-- E. sales policies (append-only: SELECT and INSERT only)
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS sales_select_own_shop ON public.sales;
CREATE POLICY sales_select_own_shop ON public.sales
  FOR SELECT TO authenticated
  USING (public.is_shop_owner(shop_id));

DROP POLICY IF EXISTS sales_insert_own_shop ON public.sales;
CREATE POLICY sales_insert_own_shop ON public.sales
  FOR INSERT TO authenticated
  WITH CHECK (
    public.is_shop_owner(shop_id)
    AND (
      customer_id IS NULL
      OR EXISTS (
        SELECT 1 FROM public.customers c
        WHERE c.id = customer_id AND c.shop_id = sales.shop_id
      )
    )
  );

-- ----------------------------------------------------------------------------
-- F. sale_items policies (append-only: SELECT and INSERT only)
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS sale_items_select_own_shop ON public.sale_items;
CREATE POLICY sale_items_select_own_shop ON public.sale_items
  FOR SELECT TO authenticated
  USING (public.is_shop_owner(shop_id));

DROP POLICY IF EXISTS sale_items_insert_own_shop ON public.sale_items;
CREATE POLICY sale_items_insert_own_shop ON public.sale_items
  FOR INSERT TO authenticated
  WITH CHECK (
    public.is_shop_owner(shop_id)
    AND EXISTS (
      SELECT 1 FROM public.sales s
      WHERE s.id = sale_id AND s.shop_id = sale_items.shop_id
    )
    AND EXISTS (
      SELECT 1 FROM public.products p
      WHERE p.id = product_id AND p.shop_id = sale_items.shop_id
    )
  );

-- ----------------------------------------------------------------------------
-- G. khata_transactions policies (append-only immutable ledger: SELECT & INSERT)
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS khata_select_own_shop ON public.khata_transactions;
CREATE POLICY khata_select_own_shop ON public.khata_transactions
  FOR SELECT TO authenticated
  USING (public.is_shop_owner(shop_id));

DROP POLICY IF EXISTS khata_insert_own_shop ON public.khata_transactions;
CREATE POLICY khata_insert_own_shop ON public.khata_transactions
  FOR INSERT TO authenticated
  WITH CHECK (
    public.is_shop_owner(shop_id)
    AND EXISTS (
      SELECT 1 FROM public.customers c
      WHERE c.id = customer_id AND c.shop_id = khata_transactions.shop_id
    )
    AND (
      reference_sale_id IS NULL
      OR EXISTS (
        SELECT 1 FROM public.sales s
        WHERE s.id = reference_sale_id AND s.shop_id = khata_transactions.shop_id
      )
    )
  );

-- ----------------------------------------------------------------------------
-- H. expenses policies
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS expenses_select_own_shop ON public.expenses;
CREATE POLICY expenses_select_own_shop ON public.expenses
  FOR SELECT TO authenticated
  USING (public.is_shop_owner(shop_id));

DROP POLICY IF EXISTS expenses_insert_own_shop ON public.expenses;
CREATE POLICY expenses_insert_own_shop ON public.expenses
  FOR INSERT TO authenticated
  WITH CHECK (public.is_shop_owner(shop_id));

DROP POLICY IF EXISTS expenses_update_own_shop ON public.expenses;
CREATE POLICY expenses_update_own_shop ON public.expenses
  FOR UPDATE TO authenticated
  USING (public.is_shop_owner(shop_id))
  WITH CHECK (public.is_shop_owner(shop_id));

DROP POLICY IF EXISTS expenses_delete_own_shop ON public.expenses;
CREATE POLICY expenses_delete_own_shop ON public.expenses
  FOR DELETE TO authenticated
  USING (public.is_shop_owner(shop_id));

-- ----------------------------------------------------------------------------
-- I. voice_commands policies
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS voice_commands_select_own_shop ON public.voice_commands;
CREATE POLICY voice_commands_select_own_shop ON public.voice_commands
  FOR SELECT TO authenticated
  USING (public.is_shop_owner(shop_id) AND user_id = auth.uid());

DROP POLICY IF EXISTS voice_commands_insert_own_shop ON public.voice_commands;
CREATE POLICY voice_commands_insert_own_shop ON public.voice_commands
  FOR INSERT TO authenticated
  WITH CHECK (public.is_shop_owner(shop_id) AND user_id = auth.uid());

-- ----------------------------------------------------------------------------
-- J. idempotency_keys policies
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS idempotency_select_own_shop ON public.idempotency_keys;
CREATE POLICY idempotency_select_own_shop ON public.idempotency_keys
  FOR SELECT TO authenticated
  USING (public.is_shop_owner(shop_id) AND user_id = auth.uid());

DROP POLICY IF EXISTS idempotency_insert_own_shop ON public.idempotency_keys;
CREATE POLICY idempotency_insert_own_shop ON public.idempotency_keys
  FOR INSERT TO authenticated
  WITH CHECK (public.is_shop_owner(shop_id) AND user_id = auth.uid());
