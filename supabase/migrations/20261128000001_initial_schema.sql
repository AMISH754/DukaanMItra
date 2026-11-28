-- ============================================================================
-- Migration 001: DukaanMitra Core Schema, Constraints, Indexes & Triggers
-- Safe & repeatable (idempotent DDL using IF NOT EXISTS / CREATE OR REPLACE)
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- Shared trigger function: automatically maintain updated_at timestamps
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at := timezone('utc', now());
  RETURN NEW;
END;
$$;

-- ----------------------------------------------------------------------------
-- A. profiles (linked 1:1 with auth.users)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL DEFAULT '',
  phone TEXT,
  email TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

DROP TRIGGER IF EXISTS trg_profiles_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- Automatically provision a profile row whenever a new user signs up in Supabase Auth
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, full_name, phone, email)
  VALUES (
    NEW.id,
    COALESCE(NULLIF(btrim(NEW.raw_user_meta_data ->> 'full_name'), ''), split_part(COALESCE(NEW.email, ''), '@', 1)),
    NULLIF(btrim(NEW.raw_user_meta_data ->> 'phone'), ''),
    NEW.email
  )
  ON CONFLICT (id) DO UPDATE
  SET
    email = COALESCE(EXCLUDED.email, public.profiles.email),
    updated_at = timezone('utc', now());

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();

-- ----------------------------------------------------------------------------
-- B. shops
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.shops (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  shop_name TEXT NOT NULL CHECK (char_length(btrim(shop_name)) >= 2),
  address TEXT DEFAULT '',
  phone TEXT DEFAULT '',
  preferred_language TEXT NOT NULL DEFAULT 'Hinglish'
    CHECK (preferred_language IN ('Hindi', 'English', 'Hinglish')),
  currency TEXT NOT NULL DEFAULT 'INR'
    CHECK (char_length(btrim(currency)) BETWEEN 3 AND 10),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_shops_owner_id ON public.shops(owner_id);

DROP TRIGGER IF EXISTS trg_shops_updated_at ON public.shops;
CREATE TRIGGER trg_shops_updated_at
  BEFORE UPDATE ON public.shops
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- C. products
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE RESTRICT,
  name TEXT NOT NULL CHECK (char_length(btrim(name)) >= 1),
  description TEXT DEFAULT '',
  category TEXT NOT NULL DEFAULT 'Grocery',
  sku TEXT,
  barcode TEXT,
  purchase_price NUMERIC(12, 2) CHECK (purchase_price IS NULL OR purchase_price >= 0),
  selling_price NUMERIC(12, 2) NOT NULL CHECK (selling_price >= 0),
  stock_quantity NUMERIC(12, 3) NOT NULL DEFAULT 0 CHECK (stock_quantity >= 0),
  low_stock_threshold NUMERIC(12, 3) NOT NULL DEFAULT 10 CHECK (low_stock_threshold >= 0),
  unit TEXT NOT NULL DEFAULT 'piece' CHECK (char_length(btrim(unit)) >= 1),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_products_shop_id ON public.products(shop_id);
CREATE INDEX IF NOT EXISTS idx_products_shop_name ON public.products(shop_id, lower(name));
CREATE INDEX IF NOT EXISTS idx_products_shop_category ON public.products(shop_id, category);
CREATE INDEX IF NOT EXISTS idx_products_low_stock
  ON public.products(shop_id, stock_quantity)
  WHERE stock_quantity <= low_stock_threshold;

-- Avoid duplicate SKUs within the same shop when SKU is provided
CREATE UNIQUE INDEX IF NOT EXISTS uq_products_shop_sku
  ON public.products(shop_id, lower(btrim(sku)))
  WHERE sku IS NOT NULL AND btrim(sku) <> '';

DROP TRIGGER IF EXISTS trg_products_updated_at ON public.products;
CREATE TRIGGER trg_products_updated_at
  BEFORE UPDATE ON public.products
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- D. customers
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.customers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE RESTRICT,
  name TEXT NOT NULL CHECK (char_length(btrim(name)) >= 1),
  phone TEXT,
  address TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_customers_shop_id ON public.customers(shop_id);
CREATE INDEX IF NOT EXISTS idx_customers_shop_phone ON public.customers(shop_id, phone);
CREATE INDEX IF NOT EXISTS idx_customers_shop_name ON public.customers(shop_id, lower(name));

DROP TRIGGER IF EXISTS trg_customers_updated_at ON public.customers;
CREATE TRIGGER trg_customers_updated_at
  BEFORE UPDATE ON public.customers
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- E. sales
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.sales (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE RESTRICT,
  customer_id UUID REFERENCES public.customers(id) ON DELETE RESTRICT,
  sale_number TEXT,
  total_amount NUMERIC(12, 2) NOT NULL CHECK (total_amount >= 0),
  discount NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (discount >= 0),
  payment_method TEXT NOT NULL DEFAULT 'cash'
    CHECK (payment_method IN ('cash', 'UPI', 'card', 'credit', 'other')),
  payment_status TEXT NOT NULL DEFAULT 'paid'
    CHECK (payment_status IN ('paid', 'partially_paid', 'unpaid')),
  notes TEXT DEFAULT '',
  idempotency_key TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_sales_shop_created_at ON public.sales(shop_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_sales_customer_id ON public.sales(customer_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_sales_shop_idempotency
  ON public.sales(shop_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL AND btrim(idempotency_key) <> '';

-- ----------------------------------------------------------------------------
-- F. sale_items
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.sale_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sale_id UUID NOT NULL REFERENCES public.sales(id) ON DELETE RESTRICT,
  shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE RESTRICT,
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  product_name_snapshot TEXT NOT NULL,
  quantity NUMERIC(12, 3) NOT NULL CHECK (quantity > 0),
  unit_price NUMERIC(12, 2) NOT NULL CHECK (unit_price >= 0),
  purchase_price_snapshot NUMERIC(12, 2) CHECK (purchase_price_snapshot IS NULL OR purchase_price_snapshot >= 0),
  subtotal NUMERIC(12, 2) NOT NULL CHECK (subtotal >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_sale_items_sale_id ON public.sale_items(sale_id);
CREATE INDEX IF NOT EXISTS idx_sale_items_product_id ON public.sale_items(product_id);
CREATE INDEX IF NOT EXISTS idx_sale_items_shop_created_at ON public.sale_items(shop_id, created_at DESC);

-- ----------------------------------------------------------------------------
-- G. khata_transactions (append-only immutable ledger)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.khata_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE RESTRICT,
  customer_id UUID NOT NULL REFERENCES public.customers(id) ON DELETE RESTRICT,
  transaction_type TEXT NOT NULL CHECK (transaction_type IN ('CREDIT', 'PAYMENT')),
  amount NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
  description TEXT DEFAULT '',
  reference_sale_id UUID REFERENCES public.sales(id) ON DELETE RESTRICT,
  idempotency_key TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_khata_shop_customer_created
  ON public.khata_transactions(shop_id, customer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_khata_shop_created
  ON public.khata_transactions(shop_id, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS uq_khata_shop_idempotency
  ON public.khata_transactions(shop_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL AND btrim(idempotency_key) <> '';

-- ----------------------------------------------------------------------------
-- H. expenses
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.expenses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE RESTRICT,
  title TEXT NOT NULL CHECK (char_length(btrim(title)) >= 1),
  category TEXT NOT NULL DEFAULT 'General',
  amount NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
  description TEXT DEFAULT '',
  expense_date DATE NOT NULL DEFAULT CURRENT_DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_expenses_shop_date ON public.expenses(shop_id, expense_date DESC);
CREATE INDEX IF NOT EXISTS idx_expenses_shop_category ON public.expenses(shop_id, category);

DROP TRIGGER IF EXISTS trg_expenses_updated_at ON public.expenses;
CREATE TRIGGER trg_expenses_updated_at
  BEFORE UPDATE ON public.expenses
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- I. voice_commands
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.voice_commands (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE RESTRICT,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  original_text TEXT NOT NULL CHECK (char_length(btrim(original_text)) >= 1),
  detected_language TEXT NOT NULL DEFAULT 'Hinglish',
  interpreted_intent TEXT NOT NULL DEFAULT 'UNKNOWN',
  extracted_entities JSONB NOT NULL DEFAULT '{}'::jsonb,
  execution_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (execution_status IN (
      'pending',
      'clarification_needed',
      'confirmation_required',
      'executed',
      'failed',
      'duplicate'
    )),
  execution_result JSONB NOT NULL DEFAULT '{}'::jsonb,
  error_message TEXT,
  idempotency_key TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_voice_commands_shop_created
  ON public.voice_commands(shop_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_voice_commands_user_id ON public.voice_commands(user_id);

-- ----------------------------------------------------------------------------
-- J. idempotency_keys (duplicate protection across financial & stock mutations)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.idempotency_keys (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE RESTRICT,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  idempotency_key TEXT NOT NULL CHECK (char_length(btrim(idempotency_key)) >= 1),
  operation TEXT NOT NULL CHECK (char_length(btrim(operation)) >= 1),
  response_payload JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (shop_id, operation, idempotency_key)
);

CREATE INDEX IF NOT EXISTS idx_idempotency_shop_created
  ON public.idempotency_keys(shop_id, created_at DESC);

-- ----------------------------------------------------------------------------
-- Data Integrity Triggers:
-- 1) Prevent cross-shop foreign key mismatches
-- 2) Prevent modification or deletion of immutable financial history
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.enforce_same_shop_sale()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.customer_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.customers c
      WHERE c.id = NEW.customer_id AND c.shop_id = NEW.shop_id
    ) THEN
      RAISE EXCEPTION 'Customer does not belong to this shop' USING ERRCODE = '23503';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sales_same_shop ON public.sales;
CREATE TRIGGER trg_sales_same_shop
  BEFORE INSERT ON public.sales
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_same_shop_sale();

CREATE OR REPLACE FUNCTION public.enforce_same_shop_sale_item()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  v_sale_shop_id UUID;
  v_product_shop_id UUID;
BEGIN
  SELECT shop_id INTO v_sale_shop_id FROM public.sales WHERE id = NEW.sale_id;
  SELECT shop_id INTO v_product_shop_id FROM public.products WHERE id = NEW.product_id;

  IF v_sale_shop_id IS NULL OR v_product_shop_id IS NULL THEN
    RAISE EXCEPTION 'Referenced sale or product does not exist' USING ERRCODE = '23503';
  END IF;

  IF NEW.shop_id <> v_sale_shop_id OR NEW.shop_id <> v_product_shop_id THEN
    RAISE EXCEPTION 'Sale item, sale, and product must belong to the same shop' USING ERRCODE = '23503';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sale_items_same_shop ON public.sale_items;
CREATE TRIGGER trg_sale_items_same_shop
  BEFORE INSERT ON public.sale_items
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_same_shop_sale_item();

CREATE OR REPLACE FUNCTION public.enforce_same_shop_khata()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.customers c
    WHERE c.id = NEW.customer_id AND c.shop_id = NEW.shop_id
  ) THEN
    RAISE EXCEPTION 'Customer does not belong to this shop' USING ERRCODE = '23503';
  END IF;

  IF NEW.reference_sale_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.sales s
      WHERE s.id = NEW.reference_sale_id AND s.shop_id = NEW.shop_id
    ) THEN
      RAISE EXCEPTION 'Referenced sale does not belong to this shop' USING ERRCODE = '23503';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_khata_same_shop ON public.khata_transactions;
CREATE TRIGGER trg_khata_same_shop
  BEFORE INSERT ON public.khata_transactions
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_same_shop_khata();

CREATE OR REPLACE FUNCTION public.prevent_immutable_ledger_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Financial ledger records in % are immutable and cannot be %d', TG_TABLE_NAME, lower(TG_OP)
    USING ERRCODE = '42501';
END;
$$;

DROP TRIGGER IF EXISTS trg_khata_immutable ON public.khata_transactions;
CREATE TRIGGER trg_khata_immutable
  BEFORE UPDATE OR DELETE ON public.khata_transactions
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_immutable_ledger_mutation();

DROP TRIGGER IF EXISTS trg_sales_immutable ON public.sales;
CREATE TRIGGER trg_sales_immutable
  BEFORE UPDATE OR DELETE ON public.sales
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_immutable_ledger_mutation();

DROP TRIGGER IF EXISTS trg_sale_items_immutable ON public.sale_items;
CREATE TRIGGER trg_sale_items_immutable
  BEFORE UPDATE OR DELETE ON public.sale_items
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_immutable_ledger_mutation();
