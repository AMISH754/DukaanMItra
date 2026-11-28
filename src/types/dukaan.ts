export type PreferredLanguage = 'Hindi' | 'English' | 'Hinglish';
export type PaymentMethod = 'cash' | 'UPI' | 'card' | 'credit' | 'other';
export type PaymentStatus = 'paid' | 'partially_paid' | 'unpaid';
export type KhataTransactionType = 'CREDIT' | 'PAYMENT';
export type VoiceExecutionStatus =
  | 'pending'
  | 'clarification_needed'
  | 'confirmation_required'
  | 'executed'
  | 'failed'
  | 'duplicate';

export interface Profile {
  id: string;
  full_name: string;
  phone: string | null;
  email: string | null;
  created_at: string;
  updated_at: string;
}

export interface Shop {
  id: string;
  owner_id: string;
  shop_name: string;
  address: string;
  phone: string;
  preferred_language: PreferredLanguage;
  currency: string;
  created_at: string;
  updated_at: string;
}

export interface Product {
  id: string;
  shop_id: string;
  name: string;
  description: string;
  category: string;
  sku: string | null;
  barcode: string | null;
  purchase_price: number | null;
  selling_price: number;
  stock_quantity: number;
  low_stock_threshold: number;
  unit: string;
  created_at: string;
  updated_at: string;
}

export interface Customer {
  id: string;
  shop_id: string;
  name: string;
  phone: string | null;
  address: string;
  created_at: string;
  updated_at: string;
}

export interface CustomerKhataSummary extends Customer {
  total_credit: number;
  total_payments: number;
  outstanding_balance: number;
  last_transaction_at: string | null;
  transaction_count: number;
}

export interface SaleItem {
  id: string;
  sale_id: string;
  shop_id: string;
  product_id: string;
  product_name_snapshot: string;
  unit?: string;
  quantity: number;
  unit_price: number;
  purchase_price_snapshot: number | null;
  subtotal: number;
  created_at: string;
}

export interface Sale {
  id: string;
  shop_id: string;
  customer_id: string | null;
  customer_name?: string | null;
  sale_number: string;
  total_amount: number;
  discount: number;
  payment_method: PaymentMethod;
  payment_status: PaymentStatus;
  notes: string;
  created_at: string;
  items: SaleItem[];
}

export interface KhataTransaction {
  id: string;
  shop_id: string;
  customer_id: string;
  transaction_type: KhataTransactionType;
  amount: number;
  description: string;
  reference_sale_id: string | null;
  created_at: string;
  running_balance?: number;
}

export interface Expense {
  id: string;
  shop_id: string;
  title: string;
  category: string;
  amount: number;
  description: string;
  expense_date: string;
  created_at: string;
  updated_at: string;
}

export interface VoiceCommandRecord {
  id: string;
  shop_id: string;
  user_id: string;
  original_text: string;
  detected_language: string;
  interpreted_intent: string;
  extracted_entities: Record<string, unknown>;
  execution_status: VoiceExecutionStatus;
  execution_result: Record<string, unknown>;
  error_message: string | null;
  created_at: string;
}

export interface DashboardSummary {
  today_sales: number;
  today_transactions: number;
  period_sales: number;
  period_transactions: number;
  cash_collected: number;
  credit_sales: number;
  total_expenses: number;
  outstanding_khata: number;
  pending_customers_count: number;
  estimated_gross_profit: number | null;
  total_inventory_value: number;
  low_stock_count: number;
  out_of_stock_count: number;
}

export interface SalesChartPoint {
  date: string;
  label: string;
  revenue: number;
  transactions: number;
}

export interface TopProductMetric {
  product_id: string;
  name: string;
  unit: string;
  quantity_sold: number;
  revenue: number;
}

export interface RestockSuggestion {
  product_id: string;
  name: string;
  unit: string;
  current_stock: number;
  low_stock_threshold: number;
  suggested_order_qty: number;
}
