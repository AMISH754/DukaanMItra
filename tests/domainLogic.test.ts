import test from 'node:test';
import assert from 'node:assert/strict';
import {
  attachRunningBalances,
  calculateAuthoritativeSale,
  computeKhataTotals,
  computeRestockOrderQty,
  evaluateVoiceSafetyGate,
  getStockStatus,
  matchShopEntities,
  validateStockAdjustment,
} from '../server/lib/domainLogic';

test('calculateAuthoritativeSale computes exact paise totals and merges duplicate products', () => {
  const result = calculateAuthoritativeSale(
    [
      { product_id: 'p1', product_name: 'Basmati Rice', quantity: 1.5, unit_price: 92, available_stock: 10, purchase_price: 78 },
      { product_id: 'p1', product_name: 'Basmati Rice', quantity: 0.5, unit_price: 92, available_stock: 10, purchase_price: 78 },
      { product_id: 'p2', product_name: 'Maggi', quantity: 3, unit_price: 14, available_stock: 8, purchase_price: 11 },
    ],
    10,
  );

  assert.equal(result.items.length, 2);
  assert.equal(result.gross_total, 226); // 2*92 (184) + 3*14 (42)
  assert.equal(result.discount, 10);
  assert.equal(result.total_amount, 216);
  assert.equal(result.estimated_gross_profit, 37); // 2*(92-78)=28 + 3*(14-11)=9
});

test('calculateAuthoritativeSale rejects insufficient stock, negative discount, and excessive discount', () => {
  assert.throws(
    () =>
      calculateAuthoritativeSale([
        { product_id: 'p1', product_name: 'Maggi', quantity: 12, unit_price: 14, available_stock: 8 },
      ]),
    /Insufficient stock/,
  );

  assert.throws(
    () =>
      calculateAuthoritativeSale(
        [{ product_id: 'p1', product_name: 'Maggi', quantity: 2, unit_price: 14, available_stock: 8 }],
        -5,
      ),
    /Discount cannot be negative/,
  );

  assert.throws(
    () =>
      calculateAuthoritativeSale(
        [{ product_id: 'p1', product_name: 'Maggi', quantity: 2, unit_price: 14, available_stock: 8 }],
        50,
      ),
    /Discount cannot exceed/,
  );
});

test('validateStockAdjustment prevents negative stock and zero deltas', () => {
  assert.equal(validateStockAdjustment(10, 5), 15);
  assert.equal(validateStockAdjustment(10, -10), 0);
  assert.throws(() => validateStockAdjustment(10, -11), /Insufficient stock/);
  assert.throws(() => validateStockAdjustment(10, 0), /non-zero/);
});

test('computeKhataTotals and attachRunningBalances enforce CREDIT(+) and PAYMENT(-)', () => {
  const entries = [
    { id: '1', transaction_type: 'CREDIT' as const, amount: 500, created_at: '2026-11-01T10:00:00Z' },
    { id: '2', transaction_type: 'CREDIT' as const, amount: 700, created_at: '2026-11-02T10:00:00Z' },
    { id: '3', transaction_type: 'PAYMENT' as const, amount: 200, created_at: '2026-11-03T10:00:00Z' },
  ];

  const totals = computeKhataTotals(entries);
  assert.equal(totals.total_credit, 1200);
  assert.equal(totals.total_payments, 200);
  assert.equal(totals.outstanding_balance, 1000);

  const withRunning = attachRunningBalances(entries);
  // Newest first
  assert.equal(withRunning[0].id, '3');
  assert.equal(withRunning[0].running_balance, 1000);
  assert.equal(withRunning[1].running_balance, 1200);
  assert.equal(withRunning[2].running_balance, 500);
});

test('getStockStatus and computeRestockOrderQty identify low/out-of-stock accurately', () => {
  assert.equal(getStockStatus(0, 10), 'out_of_stock');
  assert.equal(getStockStatus(8, 20), 'low_stock');
  assert.equal(getStockStatus(25, 20), 'in_stock');

  const qty = computeRestockOrderQty(
    { id: 'p1', name: 'Maggi', unit: 'pkt', stock_quantity: 8, low_stock_threshold: 20 },
    28,
  );
  assert.equal(qty, 40);
});

test('voice safety gate resolves Hindi/Hinglish synonyms, flags ambiguity, and enforces high-impact confirmation', () => {
  const products = [
    { id: 'p-rice', name: 'Basmati Rice', selling_price: 92, stock_quantity: 25, unit: 'kg' },
    { id: 'p-sugar-1', name: 'Sugar Loose', selling_price: 44, stock_quantity: 10, unit: 'kg' },
    { id: 'p-sugar-2', name: 'Sugar Packed', selling_price: 48, stock_quantity: 12, unit: 'kg' },
  ];
  const customers = [{ id: 'c-ramesh', name: 'Ramesh' }];

  // Synonym match ("chawal" -> Basmati Rice)
  assert.equal(matchShopEntities('chawal', products)[0]?.id, 'p-rice');

  // Ambiguous match ("chini" matches both Sugar Loose and Sugar Packed)
  const ambiguous = evaluateVoiceSafetyGate(
    { intent: 'CHECK_STOCK', detected_language: 'Hinglish', product_query: 'chini', confidence: 0.9 },
    { products, customers },
  );
  assert.equal(ambiguous.action, 'clarify');
  assert.match(ambiguous.clarification_question || '', /Sugar Loose.*Sugar Packed/);

  // High-impact Khata credit (>= ₹2,000) requires confirmation first
  const highImpact = evaluateVoiceSafetyGate(
    { intent: 'ADD_KHATA_CREDIT', detected_language: 'Hinglish', customer_query: 'Ramesh', amount: 2500, confidence: 0.95 },
    { products, customers, confirmed: false },
  );
  assert.equal(highImpact.action, 'confirm');

  // Same command with confirmed=true executes
  const confirmed = evaluateVoiceSafetyGate(
    { intent: 'ADD_KHATA_CREDIT', detected_language: 'Hinglish', customer_query: 'Ramesh', amount: 2500, confidence: 0.95 },
    { products, customers, confirmed: true },
  );
  assert.equal(confirmed.action, 'execute');
  assert.equal(confirmed.matched_customer_id, 'c-ramesh');
});
