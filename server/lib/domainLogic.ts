/**
 * Pure, decoupled financial, inventory, Khata, and voice safety logic.
 * Uses integer paise arithmetic to avoid IEEE-754 floating-point drift.
 */

export interface PricedSaleLineInput {
  product_id: string;
  product_name: string;
  quantity: number;
  unit_price: number;
  available_stock: number;
  purchase_price?: number | null;
}

export interface CalculatedSaleLine {
  product_id: string;
  product_name: string;
  quantity: number;
  unit_price: number;
  purchase_price_snapshot: number | null;
  subtotal: number;
}

export interface CalculatedSaleResult {
  items: CalculatedSaleLine[];
  gross_total: number;
  discount: number;
  total_amount: number;
  estimated_gross_profit: number | null;
}

export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function roundQty(value: number): number {
  return Math.round((value + Number.EPSILON) * 1000) / 1000;
}

/**
 * Validates stock and calculates authoritative sale subtotals & final total
 * strictly from server-fetched unit prices.
 */
export function calculateAuthoritativeSale(
  lines: PricedSaleLineInput[],
  discountInput = 0,
): CalculatedSaleResult {
  if (!Array.isArray(lines) || lines.length === 0) {
    throw new Error('At least one sale item is required.');
  }

  const discount = roundMoney(discountInput);
  if (!Number.isFinite(discount) || discount < 0) {
    throw new Error('Discount cannot be negative.');
  }

  // Merge duplicate product lines before checking stock
  const merged = new Map<string, PricedSaleLineInput>();
  for (const line of lines) {
    if (!Number.isFinite(line.quantity) || line.quantity <= 0) {
      throw new Error(`Invalid quantity for ${line.product_name}: must be greater than zero.`);
    }
    if (!Number.isFinite(line.unit_price) || line.unit_price < 0) {
      throw new Error(`Invalid selling price for ${line.product_name}.`);
    }
    const existing = merged.get(line.product_id);
    if (existing) {
      existing.quantity = roundQty(existing.quantity + line.quantity);
    } else {
      merged.set(line.product_id, { ...line, quantity: roundQty(line.quantity) });
    }
  }

  const items: CalculatedSaleLine[] = [];
  let grossPaise = 0;
  let profitPaise = 0;
  let hasProfitData = false;

  for (const line of merged.values()) {
    if (line.available_stock < line.quantity) {
      throw new Error(
        `Insufficient stock for ${line.product_name}: available ${line.available_stock}, requested ${line.quantity}.`,
      );
    }

    const subtotal = roundMoney(line.unit_price * line.quantity);
    grossPaise += Math.round(subtotal * 100);

    if (line.purchase_price !== undefined && line.purchase_price !== null) {
      hasProfitData = true;
      const lineProfit = roundMoney((line.unit_price - line.purchase_price) * line.quantity);
      profitPaise += Math.round(lineProfit * 100);
    }

    items.push({
      product_id: line.product_id,
      product_name: line.product_name,
      quantity: line.quantity,
      unit_price: roundMoney(line.unit_price),
      purchase_price_snapshot:
        line.purchase_price !== undefined && line.purchase_price !== null
          ? roundMoney(line.purchase_price)
          : null,
      subtotal,
    });
  }

  const grossTotal = grossPaise / 100;
  if (discount > grossTotal) {
    throw new Error('Discount cannot exceed gross sale total.');
  }

  const finalTotal = (grossPaise - Math.round(discount * 100)) / 100;

  return {
    items,
    gross_total: roundMoney(grossTotal),
    discount,
    total_amount: roundMoney(finalTotal),
    estimated_gross_profit: hasProfitData ? roundMoney(profitPaise / 100) : null,
  };
}

export interface LedgerEntryLike {
  transaction_type: 'CREDIT' | 'PAYMENT';
  amount: number;
  created_at: string;
}

export interface KhataTotals {
  total_credit: number;
  total_payments: number;
  outstanding_balance: number;
}

/**
 * Computes authoritative Khata totals strictly from immutable ledger rows.
 * CREDIT increases outstanding balance; PAYMENT reduces outstanding balance.
 */
export function computeKhataTotals(entries: LedgerEntryLike[]): KhataTotals {
  let creditPaise = 0;
  let paymentPaise = 0;

  for (const entry of entries) {
    if (!Number.isFinite(entry.amount) || entry.amount <= 0) {
      throw new Error('Khata transaction amount must be positive.');
    }
    const paise = Math.round(roundMoney(entry.amount) * 100);
    if (entry.transaction_type === 'CREDIT') {
      creditPaise += paise;
    } else if (entry.transaction_type === 'PAYMENT') {
      paymentPaise += paise;
    } else {
      throw new Error(`Invalid Khata transaction type: ${String(entry.transaction_type)}`);
    }
  }

  return {
    total_credit: creditPaise / 100,
    total_payments: paymentPaise / 100,
    outstanding_balance: (creditPaise - paymentPaise) / 100,
  };
}

/**
 * Appends chronological running_balance to Khata history and returns newest-first.
 */
export function attachRunningBalances<T extends LedgerEntryLike>(
  entries: T[],
): Array<T & { running_balance: number }> {
  const chronological = [...entries].sort(
    (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime(),
  );

  let balancePaise = 0;
  const enriched = chronological.map((entry) => {
    const paise = Math.round(roundMoney(entry.amount) * 100);
    balancePaise += entry.transaction_type === 'CREDIT' ? paise : -paise;
    return {
      ...entry,
      running_balance: balancePaise / 100,
    };
  });

  return enriched.reverse();
}

export type StockStatus = 'in_stock' | 'low_stock' | 'out_of_stock';

export function getStockStatus(stockQuantity: number, lowStockThreshold: number): StockStatus {
  if (stockQuantity <= 0) return 'out_of_stock';
  if (stockQuantity <= lowStockThreshold) return 'low_stock';
  return 'in_stock';
}

export function validateStockAdjustment(currentStock: number, delta: number): number {
  if (!Number.isFinite(delta) || delta === 0) {
    throw new Error('Stock adjustment must be a non-zero number.');
  }
  const next = roundQty(currentStock + delta);
  if (next < 0) {
    throw new Error(
      `Insufficient stock: cannot reduce by ${Math.abs(delta)} when current stock is ${currentStock}.`,
    );
  }
  return next;
}

export interface ProductForRestock {
  id: string;
  name: string;
  unit: string;
  stock_quantity: number;
  low_stock_threshold: number;
}

export function computeRestockOrderQty(
  product: ProductForRestock,
  sevenDayUnitsSold: number,
): number {
  const gap = Math.max(0, product.low_stock_threshold - product.stock_quantity);
  const buffer = Math.ceil(Math.max(sevenDayUnitsSold, product.low_stock_threshold * 0.5));
  return Math.max(1, Math.ceil(gap + buffer));
}

export const ALLOWLISTED_VOICE_INTENTS = [
  'CREATE_SALE',
  'ADD_STOCK',
  'CHECK_STOCK',
  'ADD_KHATA_CREDIT',
  'RECORD_KHATA_PAYMENT',
  'GET_TODAY_SALES',
  'GET_LOW_STOCK',
  'GET_KHATA_SUMMARY',
  'UNKNOWN',
] as const;

export type AllowedVoiceIntent = (typeof ALLOWLISTED_VOICE_INTENTS)[number];

export interface ParsedVoiceIntent {
  intent: AllowedVoiceIntent;
  detected_language: 'Hindi' | 'Hinglish' | 'English';
  product_query?: string | null;
  customer_query?: string | null;
  quantity?: number | null;
  amount?: number | null;
  payment_method?: 'cash' | 'UPI' | 'card' | 'credit' | 'other' | null;
  notes?: string | null;
  confidence: number;
}

export interface VoiceValidationResult {
  action: 'execute' | 'clarify' | 'confirm' | 'reject';
  reason?: string;
  clarification_question?: string;
  matched_product_id?: string;
  matched_customer_id?: string;
  estimated_impact_amount?: number;
}

export const HIGH_IMPACT_CONFIRMATION_THRESHOLD_INR = 2000;

/**
 * Matches a fuzzy voice query (e.g. "chawal", "maggi", "chini") against actual shop inventory.
 */
export function matchShopEntities<T extends { id: string; name: string }>(
  query: string | null | undefined,
  entities: T[],
): T[] {
  if (!query || !query.trim()) return [];
  const raw = query.trim().toLowerCase();

  // Common Hindi/Hinglish kirana synonyms mapped to English product stems
  const synonymMap: Record<string, string[]> = {
    chawal: ['rice', 'basmati'],
    chaawal: ['rice', 'basmati'],
    chini: ['sugar'],
    cheeni: ['sugar'],
    shakkar: ['sugar'],
    aata: ['atta', 'flour', 'wheat'],
    atta: ['atta', 'flour', 'wheat'],
    doodh: ['milk'],
    dudh: ['milk'],
    tel: ['oil', 'cooking oil'],
    namak: ['salt'],
    chai: ['tea'],
    sabun: ['soap'],
    biskut: ['biscuit', 'parle'],
    biscuit: ['biscuit', 'parle'],
    maggi: ['maggi', 'noodle'],
  };

  const searchTerms = new Set<string>([raw]);
  for (const [key, expansions] of Object.entries(synonymMap)) {
    if (raw.includes(key)) {
      expansions.forEach((term) => searchTerms.add(term));
    }
  }

  // Exact match check first
  const exact = entities.filter((e) => e.name.toLowerCase() === raw);
  if (exact.length === 1) return exact;

  return entities.filter((e) => {
    const nameLower = e.name.toLowerCase();
    for (const term of searchTerms) {
      if (nameLower.includes(term) || term.includes(nameLower)) {
        return true;
      }
    }
    return false;
  });
}

/**
 * Deterministic safety gate before ANY voice command touches PostgreSQL.
 * Enforces allowlist, resolves ambiguity, and requires explicit user confirmation
 * for high-impact financial operations.
 */
export function evaluateVoiceSafetyGate(
  parsed: ParsedVoiceIntent,
  context: {
    products: Array<{ id: string; name: string; selling_price: number; stock_quantity: number; unit: string }>;
    customers: Array<{ id: string; name: string }>;
    confirmed?: boolean;
  },
): VoiceValidationResult {
  if (!ALLOWLISTED_VOICE_INTENTS.includes(parsed.intent)) {
    return { action: 'reject', reason: 'Intent is not on the backend allowlist.' };
  }

  if (parsed.intent === 'UNKNOWN') {
    return {
      action: 'clarify',
      clarification_question:
        'Mujhe command clear nahi hui. Kya aap sale, stock, ya Khata entry ke baare mein bolna chahte hain?',
    };
  }

  if (
    parsed.intent === 'GET_TODAY_SALES' ||
    parsed.intent === 'GET_LOW_STOCK' ||
    parsed.intent === 'GET_KHATA_SUMMARY'
  ) {
    return { action: 'execute' };
  }

  if (
    parsed.intent === 'CREATE_SALE' ||
    parsed.intent === 'ADD_STOCK' ||
    parsed.intent === 'CHECK_STOCK'
  ) {
    const matches = matchShopEntities(parsed.product_query, context.products);
    if (matches.length === 0) {
      return {
        action: 'clarify',
        clarification_question: parsed.product_query
          ? `"${parsed.product_query}" inventory mein nahi mila. Kripya sahi product naam batayein.`
          : 'Kaun sa product? Kripya product ka naam batayein.',
      };
    }
    if (matches.length > 1) {
      const options = matches.map((m) => m.name).join(' ya ');
      return {
        action: 'clarify',
        clarification_question: `Kaun sa product? ${options}?`,
      };
    }

    const product = matches[0];
    if (parsed.intent === 'CHECK_STOCK') {
      return { action: 'execute', matched_product_id: product.id };
    }

    if (!parsed.quantity || !Number.isFinite(parsed.quantity) || parsed.quantity <= 0) {
      return {
        action: 'clarify',
        clarification_question: `${product.name} ki kitni quantity (${product.unit})?`,
      };
    }

    if (parsed.intent === 'CREATE_SALE') {
      const impact = roundMoney(product.selling_price * parsed.quantity);
      let matchedCustomerId: string | undefined;
      if (parsed.customer_query) {
        const custMatches = matchShopEntities(parsed.customer_query, context.customers);
        if (custMatches.length === 1) {
          matchedCustomerId = custMatches[0].id;
        }
      }

      if (parsed.payment_method === 'credit' && !matchedCustomerId) {
        return {
          action: 'clarify',
          clarification_question: 'Khata sale ke liye customer ka naam batayein.',
        };
      }

      if (impact >= HIGH_IMPACT_CONFIRMATION_THRESHOLD_INR && !context.confirmed) {
        return {
          action: 'confirm',
          matched_product_id: product.id,
          matched_customer_id: matchedCustomerId,
          estimated_impact_amount: impact,
          reason: `Confirm sale of ${parsed.quantity} ${product.unit} ${product.name} for ₹${impact.toLocaleString('en-IN')}?`,
        };
      }

      return {
        action: 'execute',
        matched_product_id: product.id,
        matched_customer_id: matchedCustomerId,
        estimated_impact_amount: impact,
      };
    }

    // ADD_STOCK
    if (parsed.quantity >= 500 && !context.confirmed) {
      return {
        action: 'confirm',
        matched_product_id: product.id,
        reason: `Confirm adding ${parsed.quantity} ${product.unit} to ${product.name} stock?`,
      };
    }

    return { action: 'execute', matched_product_id: product.id };
  }

  // Khata CREDIT / PAYMENT
  if (parsed.intent === 'ADD_KHATA_CREDIT' || parsed.intent === 'RECORD_KHATA_PAYMENT') {
    const custMatches = matchShopEntities(parsed.customer_query, context.customers);
    if (custMatches.length === 0) {
      return {
        action: 'clarify',
        clarification_question: parsed.customer_query
          ? `"${parsed.customer_query}" naam ka customer nahi mila. Pehle customer add karein ya sahi naam bolein.`
          : 'Kis customer ke Khata mein entry karni hai?',
      };
    }
    if (custMatches.length > 1) {
      const options = custMatches.map((c) => c.name).join(' ya ');
      return {
        action: 'clarify',
        clarification_question: `Kaun se customer? ${options}?`,
      };
    }

    const customer = custMatches[0];
    if (!parsed.amount || !Number.isFinite(parsed.amount) || parsed.amount <= 0) {
      return {
        action: 'clarify',
        clarification_question: `${customer.name} ke liye kitne rupaye ki entry karni hai?`,
      };
    }

    const amount = roundMoney(parsed.amount);
    if (amount >= HIGH_IMPACT_CONFIRMATION_THRESHOLD_INR && !context.confirmed) {
      const verb = parsed.intent === 'ADD_KHATA_CREDIT' ? 'credit (udhaar)' : 'payment';
      return {
        action: 'confirm',
        matched_customer_id: customer.id,
        estimated_impact_amount: amount,
        reason: `Confirm ₹${amount.toLocaleString('en-IN')} ${verb} entry for ${customer.name}?`,
      };
    }

    return {
      action: 'execute',
      matched_customer_id: customer.id,
      estimated_impact_amount: amount,
    };
  }

  return { action: 'reject', reason: 'Unsupported voice command.' };
}
