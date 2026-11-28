-- ============================================================================
-- Migration 004: Explicit Role Privileges (GRANTs) for Supabase API Roles
-- Required because PostgreSQL checks table/view/function privileges BEFORE
-- evaluating Row Level Security (RLS) policies.
-- ============================================================================

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;

-- Revoke direct table/view access from anonymous users
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon;

-- Least-privilege table grants matching Migration 002 RLS policies
GRANT SELECT, INSERT, UPDATE ON public.profiles TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.shops TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.products TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.customers TO authenticated;
GRANT SELECT, INSERT ON public.sales TO authenticated;
GRANT SELECT, INSERT ON public.sale_items TO authenticated;
GRANT SELECT, INSERT ON public.khata_transactions TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.expenses TO authenticated;
GRANT SELECT, INSERT ON public.voice_commands TO authenticated;
GRANT SELECT, INSERT ON public.idempotency_keys TO authenticated;

-- RLS-invoking view (security_invoker = true)
GRANT SELECT ON public.customer_khata_balances TO authenticated;

-- Atomic RPC functions (SECURITY INVOKER)
REVOKE ALL ON FUNCTION public.create_sale_atomic(UUID, JSONB, UUID, NUMERIC, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_sale_atomic(UUID, JSONB, UUID, NUMERIC, TEXT, TEXT, TEXT, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.adjust_product_stock_atomic(UUID, UUID, NUMERIC, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.adjust_product_stock_atomic(UUID, UUID, NUMERIC, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.record_khata_transaction_atomic(UUID, UUID, TEXT, NUMERIC, TEXT, UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.record_khata_transaction_atomic(UUID, UUID, TEXT, NUMERIC, TEXT, UUID, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.get_dashboard_insights(UUID, TIMESTAMPTZ, TIMESTAMPTZ) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_dashboard_insights(UUID, TIMESTAMPTZ, TIMESTAMPTZ) TO authenticated;

-- Full privileges for backend service_role
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;
GRANT ALL ON ALL FUNCTIONS IN SCHEMA public TO service_role;
