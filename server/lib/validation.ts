import { z } from 'zod';

export const uuidSchema = z.string().uuid('Invalid UUID identifier');

export const profileUpdateSchema = z.object({
  full_name: z.string().trim().min(1, 'Full name is required').max(120),
  phone: z.string().trim().max(25).optional().nullable(),
});

export const shopCreateSchema = z.object({
  shop_name: z.string().trim().min(2, 'Shop name must be at least 2 characters').max(120),
  address: z.string().trim().max(300).optional().default(''),
  phone: z.string().trim().max(25).optional().default(''),
  preferred_language: z.enum(['Hindi', 'English', 'Hinglish']).optional().default('Hinglish'),
  currency: z.string().trim().min(3).max(10).optional().default('INR'),
});

export const shopUpdateSchema = shopCreateSchema.partial().refine(
  (data) => Object.keys(data).length > 0,
  'At least one field must be provided to update the shop',
);

export const productCreateSchema = z.object({
  name: z.string().trim().min(1, 'Product name is required').max(150),
  description: z.string().trim().max(500).optional().default(''),
  category: z.string().trim().min(1).max(80).optional().default('Grocery'),
  sku: z
    .string()
    .trim()
    .max(64)
    .optional()
    .nullable()
    .transform((v) => (v && v.length > 0 ? v : null)),
  barcode: z
    .string()
    .trim()
    .max(64)
    .optional()
    .nullable()
    .transform((v) => (v && v.length > 0 ? v : null)),
  purchase_price: z.coerce
    .number()
    .min(0, 'Purchase price cannot be negative')
    .nullable()
    .optional()
    .default(null),
  selling_price: z.coerce.number().min(0, 'Selling price cannot be negative'),
  stock_quantity: z.coerce.number().min(0, 'Stock quantity cannot be negative').default(0),
  low_stock_threshold: z.coerce
    .number()
    .min(0, 'Low stock threshold cannot be negative')
    .default(10),
  unit: z.string().trim().min(1, 'Unit is required').max(30).default('piece'),
});

export const productUpdateSchema = productCreateSchema.partial().refine(
  (data) => Object.keys(data).length > 0,
  'At least one field must be provided to update the product',
);

export const stockAdjustSchema = z.object({
  delta: z.coerce
    .number()
    .refine((v) => Number.isFinite(v) && v !== 0, 'Delta must be a non-zero number'),
  idempotency_key: z.string().trim().max(128).optional(),
});

export const customerCreateSchema = z.object({
  name: z.string().trim().min(1, 'Customer name is required').max(120),
  phone: z
    .string()
    .trim()
    .max(25)
    .optional()
    .nullable()
    .transform((v) => (v && v.length > 0 ? v : null)),
  address: z.string().trim().max(300).optional().default(''),
});

export const customerUpdateSchema = customerCreateSchema.partial().refine(
  (data) => Object.keys(data).length > 0,
  'At least one field must be provided to update the customer',
);

export const saleCreateSchema = z
  .object({
    customer_id: z.string().uuid('Invalid customer ID').nullable().optional().default(null),
    items: z
      .array(
        z.object({
          product_id: z.string().uuid('Invalid product ID'),
          quantity: z.coerce.number().positive('Quantity must be greater than zero'),
        }),
      )
      .min(1, 'At least one item is required for a sale'),
    discount: z.coerce.number().min(0, 'Discount cannot be negative').optional().default(0),
    payment_method: z.enum(['cash', 'UPI', 'card', 'credit', 'other']).default('cash'),
    payment_status: z.enum(['paid', 'partially_paid', 'unpaid']).default('paid'),
    notes: z.string().trim().max(500).optional().default(''),
    idempotency_key: z.string().trim().max(128).optional(),
  })
  .refine(
    (data) => !(data.payment_method === 'credit' && !data.customer_id),
    { message: 'Customer is required when recording a credit (Khata) sale', path: ['customer_id'] },
  );

export const khataEntrySchema = z.object({
  customer_id: z.string().uuid('Invalid customer ID'),
  amount: z.coerce.number().positive('Amount must be greater than zero'),
  description: z.string().trim().max(300).optional().default(''),
  reference_sale_id: z.string().uuid().nullable().optional().default(null),
  idempotency_key: z.string().trim().max(128).optional(),
});

export const expenseCreateSchema = z.object({
  title: z.string().trim().min(1, 'Expense title is required').max(150),
  category: z.string().trim().min(1).max(80).default('General'),
  amount: z.coerce.number().positive('Expense amount must be greater than zero'),
  description: z.string().trim().max(500).optional().default(''),
  expense_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD')
    .optional(),
});

export const expenseUpdateSchema = expenseCreateSchema.partial().refine(
  (data) => Object.keys(data).length > 0,
  'At least one field must be provided to update the expense',
);

export const voiceCommandSchema = z.object({
  text: z.string().trim().min(1, 'Voice command text cannot be empty').max(600),
  language: z.enum(['Hindi', 'English', 'Hinglish']).optional().default('Hinglish'),
  idempotency_key: z.string().trim().max(128).optional(),
  confirmed: z.boolean().optional().default(false),
});
