-- ============================================================================
-- DukaanMitra Safe Demo Seed Script
-- Run manually AFTER creating a test user in Supabase Auth (or via local `supabase db reset`).
-- Replace '00000000-0000-0000-0000-000000000001' with an actual auth.users UUID.
-- This script is idempotent and never drops tables or deletes existing data.
-- ============================================================================

DO $$
DECLARE
  v_owner_id UUID;
  v_shop_id UUID;
  v_prod_rice UUID;
  v_prod_maggi UUID;
  v_prod_milk UUID;
  v_prod_sugar UUID;
  v_prod_oil UUID;
  v_prod_salt UUID;
  v_prod_tea UUID;
  v_prod_atta UUID;
  v_prod_biscuits UUID;
  v_prod_soap UUID;
  v_cust_ramesh UUID;
  v_cust_suresh UUID;
  v_cust_amit UUID;
  v_cust_priya UUID;
BEGIN
  -- Pick the earliest existing auth user if present; exit safely if none exists yet.
  SELECT id INTO v_owner_id FROM auth.users ORDER BY created_at ASC LIMIT 1;
  IF v_owner_id IS NULL THEN
    RAISE NOTICE 'No auth.users found yet. Create a user via Supabase Auth Signup first, then re-run seed.sql.';
    RETURN;
  END IF;

  INSERT INTO public.profiles (id, full_name, phone, email)
  SELECT id, COALESCE(NULLIF(raw_user_meta_data ->> 'full_name', ''), 'Rahul Sharma'), '9876543210', email
  FROM auth.users WHERE id = v_owner_id
  ON CONFLICT (id) DO NOTHING;

  SELECT id INTO v_shop_id FROM public.shops WHERE owner_id = v_owner_id LIMIT 1;
  IF v_shop_id IS NULL THEN
    INSERT INTO public.shops (owner_id, shop_name, address, phone, preferred_language, currency)
    VALUES (v_owner_id, 'Rahul Kirana Store', 'Shop 12, Sector 61, Noida 201301', '9876543210', 'Hinglish', 'INR')
    RETURNING id INTO v_shop_id;
  END IF;

  -- Seed products (skip duplicates by shop_id + SKU)
  INSERT INTO public.products (shop_id, name, category, sku, purchase_price, selling_price, stock_quantity, low_stock_threshold, unit)
  VALUES
    (v_shop_id, 'Maggi Noodles', 'Snacks', 'SN-001', 11.00, 14.00, 8, 20, 'pkt'),
    (v_shop_id, 'Basmati Rice', 'Grocery', 'GR-002', 78.00, 92.00, 25, 30, 'kg'),
    (v_shop_id, 'Wheat Flour (Atta)', 'Grocery', 'GR-003', 38.00, 45.00, 60, 25, 'kg'),
    (v_shop_id, 'Sugar', 'Grocery', 'GR-004', 40.00, 46.00, 6, 15, 'kg'),
    (v_shop_id, 'Milk 500 ml', 'Dairy', 'DA-005', 26.00, 30.00, 42, 20, 'pkt'),
    (v_shop_id, 'Parle-G Biscuits', 'Snacks', 'SN-006', 8.00, 10.00, 70, 30, 'pkt'),
    (v_shop_id, 'Cooking Oil', 'Grocery', 'GR-007', 128.00, 145.00, 0, 10, 'L'),
    (v_shop_id, 'Salt', 'Grocery', 'GR-008', 18.00, 24.00, 0, 8, 'kg'),
    (v_shop_id, 'Tea 250 g', 'Grocery', 'GR-009', 92.00, 110.00, 34, 15, 'box'),
    (v_shop_id, 'Lux Soap', 'Household', 'HH-010', 28.00, 35.00, 48, 20, 'piece')
  ON CONFLICT DO NOTHING;

  -- Seed customers if none exist for this shop
  IF NOT EXISTS (SELECT 1 FROM public.customers WHERE shop_id = v_shop_id) THEN
    INSERT INTO public.customers (shop_id, name, phone, address)
    VALUES (v_shop_id, 'Ramesh', '9810122334', 'Block B, Sector 61') RETURNING id INTO v_cust_ramesh;

    INSERT INTO public.customers (shop_id, name, phone, address)
    VALUES (v_shop_id, 'Suresh', '9911067788', 'Block C, Sector 61') RETURNING id INTO v_cust_suresh;

    INSERT INTO public.customers (shop_id, name, phone, address)
    VALUES (v_shop_id, 'Amit', '9873345120', 'Near Main Market') RETURNING id INTO v_cust_amit;

    INSERT INTO public.customers (shop_id, name, phone, address)
    VALUES (v_shop_id, 'Priya', '9899011223', 'Block A, Sector 61') RETURNING id INTO v_cust_priya;

    -- Immutable Khata entries (Ramesh net ₹1,200, Suresh net ₹1,100, Amit net ₹800)
    INSERT INTO public.khata_transactions (shop_id, customer_id, transaction_type, amount, description)
    VALUES
      (v_shop_id, v_cust_ramesh, 'CREDIT', 1900.00, 'Monthly & weekly ration'),
      (v_shop_id, v_cust_ramesh, 'PAYMENT', 1200.00, 'Cash wapsi'),
      (v_shop_id, v_cust_ramesh, 'CREDIT', 500.00, 'Udhaar (voice)'),
      (v_shop_id, v_cust_suresh, 'CREDIT', 1500.00, 'Grocery supplies'),
      (v_shop_id, v_cust_suresh, 'PAYMENT', 400.00, 'UPI payment'),
      (v_shop_id, v_cust_amit, 'CREDIT', 800.00, 'Household items');

    -- Sample shop expenses
    INSERT INTO public.expenses (shop_id, title, category, amount, description, expense_date)
    VALUES
      (v_shop_id, 'Shop Electricity Bill', 'Utilities', 1450.00, 'Monthly commercial meter', CURRENT_DATE - 2),
      (v_shop_id, 'Wholesale Transport', 'Logistics', 420.00, 'Tempo delivery from mandi', CURRENT_DATE);
  END IF;

  RAISE NOTICE 'DukaanMitra demo seed completed for shop_id %', v_shop_id;
END $$;
