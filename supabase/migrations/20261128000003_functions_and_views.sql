-- ============================================================================
-- Migration 003: Atomic PostgreSQL Functions, Views & Business Insights
-- All financial totals, stock deductions, and Khata balances execute atomically
-- inside PostgreSQL transactions with row-level locking and idempotency.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- View: customer_khata_balances (RLS-enforced via security_invoker = true)
-- Computes authoritative credit, payments, and outstanding balance from ledger
-- ----------------------------------------------------------------------------
CREATE OR REPLACE VIEW public.customer_khata_balances
WITH (security_invoker = true)
AS
SELECT
  c.id AS customer_id,
  c.shop_id,
  c.name,
  c.phone,
  c.address,
  COALESCE(SUM(CASE WHEN kt.transaction_type = 'CREDIT' THEN kt.amount ELSE 0 END), 0)::NUMERIC(12, 2) AS total_credit,
  COALESCE(SUM(CASE WHEN kt.transaction_type = 'PAYMENT' THEN kt.amount ELSE 0 END), 0)::NUMERIC(12, 2) AS total_payments,
  (
    COALESCE(SUM(CASE WHEN kt.transaction_type = 'CREDIT' THEN kt.amount ELSE 0 END), 0)
    - COALESCE(SUM(CASE WHEN kt.transaction_type = 'PAYMENT' THEN kt.amount ELSE 0 END), 0)
  )::NUMERIC(12, 2) AS outstanding_balance,
  MAX(kt.created_at) AS last_transaction_at,
  COUNT(kt.id)::INTEGER AS transaction_count
FROM public.customers c
LEFT JOIN public.khata_transactions kt
  ON kt.customer_id = c.id AND kt.shop_id = c.shop_id
GROUP BY c.id, c.shop_id, c.name, c.phone, c.address;

-- ----------------------------------------------------------------------------
-- Function A: create_sale_atomic
-- Atomically validates ownership, checks idempotency, locks products FOR UPDATE,
-- validates stock, computes server-side prices & totals, creates sale + items,
-- deducts stock, and records Khata credit when applicable.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_sale_atomic(
  p_shop_id UUID,
  p_items JSONB,
  p_customer_id UUID DEFAULT NULL,
  p_discount NUMERIC DEFAULT 0,
  p_payment_method TEXT DEFAULT 'cash',
  p_payment_status TEXT DEFAULT 'paid',
  p_notes TEXT DEFAULT '',
  p_idempotency_key TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_existing_response JSONB;
  v_item RECORD;
  v_product RECORD;
  v_subtotal NUMERIC(12, 2);
  v_gross_total NUMERIC(12, 2) := 0;
  v_final_total NUMERIC(12, 2) := 0;
  v_sale_id UUID;
  v_sale_number TEXT;
  v_created_at TIMESTAMPTZ := timezone('utc', now());
  v_sale_items_json JSONB := '[]'::jsonb;
  v_khata_id UUID;
  v_response JSONB;
  v_item_count INTEGER;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  IF NOT public.is_shop_owner(p_shop_id) THEN
    RAISE EXCEPTION 'Forbidden: you do not own this shop' USING ERRCODE = '42501';
  END IF;

  IF p_idempotency_key IS NOT NULL AND btrim(p_idempotency_key) <> '' THEN
    SELECT response_payload INTO v_existing_response
    FROM public.idempotency_keys
    WHERE shop_id = p_shop_id
      AND operation = 'create_sale'
      AND idempotency_key = btrim(p_idempotency_key);

    IF v_existing_response IS NOT NULL THEN
      RETURN jsonb_set(v_existing_response, '{duplicate}', 'true'::jsonb);
    END IF;
  END IF;

  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'At least one sale item is required' USING ERRCODE = '22023';
  END IF;

  IF p_discount IS NULL OR p_discount < 0 THEN
    RAISE EXCEPTION 'Discount cannot be negative' USING ERRCODE = '22023';
  END IF;

  IF p_payment_method NOT IN ('cash', 'UPI', 'card', 'credit', 'other') THEN
    RAISE EXCEPTION 'Invalid payment method' USING ERRCODE = '22023';
  END IF;

  IF p_payment_status NOT IN ('paid', 'partially_paid', 'unpaid') THEN
    RAISE EXCEPTION 'Invalid payment status' USING ERRCODE = '22023';
  END IF;

  IF p_payment_method = 'credit' AND p_customer_id IS NULL THEN
    RAISE EXCEPTION 'Customer is required for credit (Khata) sales' USING ERRCODE = '22023';
  END IF;

  IF p_customer_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.customers
      WHERE id = p_customer_id AND shop_id = p_shop_id
    ) THEN
      RAISE EXCEPTION 'Customer not found in this shop' USING ERRCODE = '23503';
    END IF;
  END IF;

  -- Aggregate duplicate product_ids in the same payload & lock products in UUID order to avoid deadlocks
  v_item_count := 0;
  FOR v_item IN
    SELECT
      (elem ->> 'product_id')::UUID AS product_id,
      SUM((elem ->> 'quantity')::NUMERIC(12, 3)) AS quantity
    FROM jsonb_array_elements(p_items) AS elem
    GROUP BY (elem ->> 'product_id')::UUID
    ORDER BY (elem ->> 'product_id')::UUID
  LOOP
    v_item_count := v_item_count + 1;

    IF v_item.quantity IS NULL OR v_item.quantity <= 0 THEN
      RAISE EXCEPTION 'Item quantity must be greater than zero' USING ERRCODE = '22023';
    END IF;

    SELECT * INTO v_product
    FROM public.products
    WHERE id = v_item.product_id AND shop_id = p_shop_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Product % not found in this shop', v_item.product_id USING ERRCODE = '23503';
    END IF;

    IF v_product.stock_quantity < v_item.quantity THEN
      RAISE EXCEPTION 'Insufficient stock for %: available %, requested %',
        v_product.name, v_product.stock_quantity, v_item.quantity
        USING ERRCODE = 'P0001';
    END IF;

    v_subtotal := ROUND((v_product.selling_price * v_item.quantity)::NUMERIC, 2);
    v_gross_total := v_gross_total + v_subtotal;
  END LOOP;

  IF v_item_count = 0 THEN
    RAISE EXCEPTION 'At least one valid sale item is required' USING ERRCODE = '22023';
  END IF;

  IF p_discount > v_gross_total THEN
    RAISE EXCEPTION 'Discount cannot exceed gross sale subtotal' USING ERRCODE = '22023';
  END IF;

  v_final_total := ROUND((v_gross_total - p_discount)::NUMERIC, 2);

  -- Generate readable sale number
  SELECT 'S-' || (1000 + COUNT(*) + 1)::TEXT INTO v_sale_number
  FROM public.sales
  WHERE shop_id = p_shop_id;

  -- Insert sale record
  INSERT INTO public.sales (
    shop_id,
    customer_id,
    sale_number,
    total_amount,
    discount,
    payment_method,
    payment_status,
    notes,
    idempotency_key,
    created_at
  )
  VALUES (
    p_shop_id,
    p_customer_id,
    v_sale_number,
    v_final_total,
    ROUND(p_discount::NUMERIC, 2),
    p_payment_method,
    p_payment_status,
    COALESCE(p_notes, ''),
    NULLIF(btrim(COALESCE(p_idempotency_key, '')), ''),
    v_created_at
  )
  RETURNING id INTO v_sale_id;

  -- Insert sale_items and deduct product stock atomically
  FOR v_item IN
    SELECT
      (elem ->> 'product_id')::UUID AS product_id,
      SUM((elem ->> 'quantity')::NUMERIC(12, 3)) AS quantity
    FROM jsonb_array_elements(p_items) AS elem
    GROUP BY (elem ->> 'product_id')::UUID
    ORDER BY (elem ->> 'product_id')::UUID
  LOOP
    SELECT * INTO v_product
    FROM public.products
    WHERE id = v_item.product_id AND shop_id = p_shop_id;

    v_subtotal := ROUND((v_product.selling_price * v_item.quantity)::NUMERIC, 2);

    INSERT INTO public.sale_items (
      sale_id,
      shop_id,
      product_id,
      product_name_snapshot,
      quantity,
      unit_price,
      purchase_price_snapshot,
      subtotal,
      created_at
    )
    VALUES (
      v_sale_id,
      p_shop_id,
      v_product.id,
      v_product.name,
      v_item.quantity,
      v_product.selling_price,
      v_product.purchase_price,
      v_subtotal,
      v_created_at
    );

    UPDATE public.products
    SET stock_quantity = stock_quantity - v_item.quantity
    WHERE id = v_product.id AND shop_id = p_shop_id;

    v_sale_items_json := v_sale_items_json || jsonb_build_object(
      'product_id', v_product.id,
      'product_name', v_product.name,
      'unit', v_product.unit,
      'quantity', v_item.quantity,
      'unit_price', v_product.selling_price,
      'subtotal', v_subtotal
    );
  END LOOP;

  -- If credit sale or unpaid sale tied to a customer, append an immutable CREDIT Khata entry
  IF p_customer_id IS NOT NULL AND (p_payment_method = 'credit' OR p_payment_status = 'unpaid') AND v_final_total > 0 THEN
    INSERT INTO public.khata_transactions (
      shop_id,
      customer_id,
      transaction_type,
      amount,
      description,
      reference_sale_id,
      idempotency_key,
      created_at
    )
    VALUES (
      p_shop_id,
      p_customer_id,
      'CREDIT',
      v_final_total,
      'Sale #' || v_sale_number,
      v_sale_id,
      CASE
        WHEN p_idempotency_key IS NOT NULL AND btrim(p_idempotency_key) <> ''
        THEN 'sale-khata:' || btrim(p_idempotency_key)
        ELSE NULL
      END,
      v_created_at
    )
    RETURNING id INTO v_khata_id;
  END IF;

  v_response := jsonb_build_object(
    'id', v_sale_id,
    'shop_id', p_shop_id,
    'customer_id', p_customer_id,
    'sale_number', v_sale_number,
    'total_amount', v_final_total,
    'discount', ROUND(p_discount::NUMERIC, 2),
    'payment_method', p_payment_method,
    'payment_status', p_payment_status,
    'notes', COALESCE(p_notes, ''),
    'created_at', v_created_at,
    'items', v_sale_items_json,
    'khata_transaction_id', v_khata_id,
    'duplicate', false
  );

  IF p_idempotency_key IS NOT NULL AND btrim(p_idempotency_key) <> '' THEN
    INSERT INTO public.idempotency_keys (shop_id, user_id, idempotency_key, operation, response_payload)
    VALUES (p_shop_id, v_user_id, btrim(p_idempotency_key), 'create_sale', v_response);
  END IF;

  RETURN v_response;
END;
$$;

-- ----------------------------------------------------------------------------
-- Function B: adjust_product_stock_atomic
-- Safely increments or decrements product stock with idempotency & non-negative guard
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.adjust_product_stock_atomic(
  p_shop_id UUID,
  p_product_id UUID,
  p_delta NUMERIC,
  p_idempotency_key TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_existing_response JSONB;
  v_product RECORD;
  v_new_qty NUMERIC(12, 3);
  v_response JSONB;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  IF NOT public.is_shop_owner(p_shop_id) THEN
    RAISE EXCEPTION 'Forbidden: you do not own this shop' USING ERRCODE = '42501';
  END IF;

  IF p_delta IS NULL OR p_delta = 0 THEN
    RAISE EXCEPTION 'Stock adjustment delta must be non-zero' USING ERRCODE = '22023';
  END IF;

  IF p_idempotency_key IS NOT NULL AND btrim(p_idempotency_key) <> '' THEN
    SELECT response_payload INTO v_existing_response
    FROM public.idempotency_keys
    WHERE shop_id = p_shop_id
      AND operation = 'adjust_stock'
      AND idempotency_key = btrim(p_idempotency_key);

    IF v_existing_response IS NOT NULL THEN
      RETURN jsonb_set(v_existing_response, '{duplicate}', 'true'::jsonb);
    END IF;
  END IF;

  SELECT * INTO v_product
  FROM public.products
  WHERE id = p_product_id AND shop_id = p_shop_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Product not found in this shop' USING ERRCODE = '23503';
  END IF;

  v_new_qty := v_product.stock_quantity + p_delta;
  IF v_new_qty < 0 THEN
    RAISE EXCEPTION 'Insufficient stock for %: cannot reduce below 0 (current: %)',
      v_product.name, v_product.stock_quantity
      USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.products
  SET stock_quantity = v_new_qty
  WHERE id = p_product_id AND shop_id = p_shop_id
  RETURNING * INTO v_product;

  v_response := jsonb_build_object(
    'product', to_jsonb(v_product),
    'delta', p_delta,
    'duplicate', false
  );

  IF p_idempotency_key IS NOT NULL AND btrim(p_idempotency_key) <> '' THEN
    INSERT INTO public.idempotency_keys (shop_id, user_id, idempotency_key, operation, response_payload)
    VALUES (p_shop_id, v_user_id, btrim(p_idempotency_key), 'adjust_stock', v_response);
  END IF;

  RETURN v_response;
END;
$$;

-- ----------------------------------------------------------------------------
-- Function C: record_khata_transaction_atomic
-- Appends immutable CREDIT or PAYMENT entry and returns live recalculated balance
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.record_khata_transaction_atomic(
  p_shop_id UUID,
  p_customer_id UUID,
  p_transaction_type TEXT,
  p_amount NUMERIC,
  p_description TEXT DEFAULT '',
  p_reference_sale_id UUID DEFAULT NULL,
  p_idempotency_key TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_existing_response JSONB;
  v_txn RECORD;
  v_balance RECORD;
  v_response JSONB;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  IF NOT public.is_shop_owner(p_shop_id) THEN
    RAISE EXCEPTION 'Forbidden: you do not own this shop' USING ERRCODE = '42501';
  END IF;

  IF p_transaction_type NOT IN ('CREDIT', 'PAYMENT') THEN
    RAISE EXCEPTION 'Transaction type must be CREDIT or PAYMENT' USING ERRCODE = '22023';
  END IF;

  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'Transaction amount must be greater than zero' USING ERRCODE = '22023';
  END IF;

  IF p_idempotency_key IS NOT NULL AND btrim(p_idempotency_key) <> '' THEN
    SELECT response_payload INTO v_existing_response
    FROM public.idempotency_keys
    WHERE shop_id = p_shop_id
      AND operation = 'khata_' || lower(p_transaction_type)
      AND idempotency_key = btrim(p_idempotency_key);

    IF v_existing_response IS NOT NULL THEN
      RETURN jsonb_set(v_existing_response, '{duplicate}', 'true'::jsonb);
    END IF;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.customers
    WHERE id = p_customer_id AND shop_id = p_shop_id
  ) THEN
    RAISE EXCEPTION 'Customer not found in this shop' USING ERRCODE = '23503';
  END IF;

  INSERT INTO public.khata_transactions (
    shop_id,
    customer_id,
    transaction_type,
    amount,
    description,
    reference_sale_id,
    idempotency_key
  )
  VALUES (
    p_shop_id,
    p_customer_id,
    p_transaction_type,
    ROUND(p_amount::NUMERIC, 2),
    COALESCE(p_description, ''),
    p_reference_sale_id,
    NULLIF(btrim(COALESCE(p_idempotency_key, '')), '')
  )
  RETURNING * INTO v_txn;

  SELECT total_credit, total_payments, outstanding_balance
  INTO v_balance
  FROM public.customer_khata_balances
  WHERE shop_id = p_shop_id AND customer_id = p_customer_id;

  v_response := jsonb_build_object(
    'transaction', to_jsonb(v_txn),
    'total_credit', COALESCE(v_balance.total_credit, 0),
    'total_payments', COALESCE(v_balance.total_payments, 0),
    'outstanding_balance', COALESCE(v_balance.outstanding_balance, 0),
    'duplicate', false
  );

  IF p_idempotency_key IS NOT NULL AND btrim(p_idempotency_key) <> '' THEN
    INSERT INTO public.idempotency_keys (shop_id, user_id, idempotency_key, operation, response_payload)
    VALUES (p_shop_id, v_user_id, btrim(p_idempotency_key), 'khata_' || lower(p_transaction_type), v_response);
  END IF;

  RETURN v_response;
END;
$$;

-- ----------------------------------------------------------------------------
-- Function D: get_dashboard_insights
-- Computes authoritative financial KPIs directly from PostgreSQL tables
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_dashboard_insights(
  p_shop_id UUID,
  p_start_date TIMESTAMPTZ DEFAULT date_trunc('day', timezone('utc', now())),
  p_end_date TIMESTAMPTZ DEFAULT timezone('utc', now())
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_today_start TIMESTAMPTZ := date_trunc('day', timezone('utc', now()));
  v_today_sales NUMERIC(12, 2);
  v_today_transactions INTEGER;
  v_period_sales NUMERIC(12, 2);
  v_period_transactions INTEGER;
  v_cash_collected NUMERIC(12, 2);
  v_credit_sales NUMERIC(12, 2);
  v_total_expenses NUMERIC(12, 2);
  v_outstanding_khata NUMERIC(12, 2);
  v_pending_customers INTEGER;
  v_estimated_profit NUMERIC(12, 2);
  v_profit_items_count INTEGER;
  v_inventory_value NUMERIC(12, 2);
  v_low_stock_count INTEGER;
  v_out_of_stock_count INTEGER;
BEGIN
  IF NOT public.is_shop_owner(p_shop_id) THEN
    RAISE EXCEPTION 'Forbidden: you do not own this shop' USING ERRCODE = '42501';
  END IF;

  SELECT COALESCE(SUM(total_amount), 0), COUNT(*)::INTEGER
  INTO v_today_sales, v_today_transactions
  FROM public.sales
  WHERE shop_id = p_shop_id AND created_at >= v_today_start;

  SELECT
    COALESCE(SUM(total_amount), 0),
    COUNT(*)::INTEGER,
    COALESCE(SUM(CASE WHEN payment_method IN ('cash', 'UPI', 'card', 'other') AND payment_status = 'paid' THEN total_amount ELSE 0 END), 0),
    COALESCE(SUM(CASE WHEN payment_method = 'credit' OR payment_status = 'unpaid' THEN total_amount ELSE 0 END), 0)
  INTO v_period_sales, v_period_transactions, v_cash_collected, v_credit_sales
  FROM public.sales
  WHERE shop_id = p_shop_id AND created_at >= p_start_date AND created_at <= p_end_date;

  SELECT COALESCE(SUM(amount), 0)
  INTO v_total_expenses
  FROM public.expenses
  WHERE shop_id = p_shop_id
    AND expense_date >= p_start_date::DATE
    AND expense_date <= p_end_date::DATE;

  SELECT
    COALESCE(SUM(CASE WHEN outstanding_balance > 0 THEN outstanding_balance ELSE 0 END), 0),
    COUNT(*) FILTER (WHERE outstanding_balance > 0)::INTEGER
  INTO v_outstanding_khata, v_pending_customers
  FROM public.customer_khata_balances
  WHERE shop_id = p_shop_id;

  -- Estimate gross profit ONLY from sale items that have recorded purchase cost data
  SELECT
    COALESCE(SUM((si.unit_price - si.purchase_price_snapshot) * si.quantity), 0),
    COUNT(*)::INTEGER
  INTO v_estimated_profit, v_profit_items_count
  FROM public.sale_items si
  WHERE si.shop_id = p_shop_id
    AND si.created_at >= p_start_date
    AND si.created_at <= p_end_date
    AND si.purchase_price_snapshot IS NOT NULL;

  SELECT
    COALESCE(SUM(stock_quantity * COALESCE(purchase_price, selling_price)), 0),
    COUNT(*) FILTER (WHERE stock_quantity <= low_stock_threshold)::INTEGER,
    COUNT(*) FILTER (WHERE stock_quantity = 0)::INTEGER
  INTO v_inventory_value, v_low_stock_count, v_out_of_stock_count
  FROM public.products
  WHERE shop_id = p_shop_id;

  RETURN jsonb_build_object(
    'today_sales', v_today_sales,
    'today_transactions', v_today_transactions,
    'period_sales', v_period_sales,
    'period_transactions', v_period_transactions,
    'cash_collected', v_cash_collected,
    'credit_sales', v_credit_sales,
    'total_expenses', v_total_expenses,
    'outstanding_khata', v_outstanding_khata,
    'pending_customers_count', v_pending_customers,
    'estimated_gross_profit', CASE WHEN v_profit_items_count > 0 THEN ROUND(v_estimated_profit, 2) ELSE NULL END,
    'total_inventory_value', ROUND(v_inventory_value, 2),
    'low_stock_count', v_low_stock_count,
    'out_of_stock_count', v_out_of_stock_count
  );
END;
$$;
