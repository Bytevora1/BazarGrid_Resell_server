import { z } from 'zod';
import { bdPhone } from '../../lib/security.js';
import { paginationSchema } from '../../lib/pagination.js';

const customerAddress = {
  customerName: z.string().trim().min(2).max(120),
  customerPhone: z.string().regex(bdPhone, 'Enter a valid Bangladesh mobile number (01XXXXXXXXX)'),
  address: z.string().trim().min(8).max(500),
  district: z.string().trim().min(2).max(100),
  area: z.enum(['INSIDE_DHAKA', 'OUTSIDE_DHAKA']),
  note: z.string().trim().max(1000).optional(),
};
const item = z.object({
  productId: z.string().min(1),
  variant: z.string().trim().max(100).optional(),
  quantity: z.number().int().min(1).max(100),
});
export const resellerOrderSchema = z.object({
  ...customerAddress,
  items: z.array(item.extend({ sellingPricePaisa: z.number().int().positive().optional() })).min(1).max(50),
  stockPurchase: z.boolean().default(false),
});
export const checkoutSchema = z.object({
  ...customerAddress,
  items: z.array(item).min(1).max(50),
  referralCode: z.string().max(30).optional(),
});
export const cartCheckoutSchema = z.object({
  ...customerAddress,
  referralCode: z.string().max(30).optional(),
});
export const statusSchema = z.object({
  status: z.enum(['CONFIRMED', 'PROCESSING', 'SHIPPED', 'DELIVERED', 'CANCELLED', 'RETURNED']),
  note: z.string().trim().max(500).optional(),
  courierName: z.string().trim().max(100).optional(),
  trackingId: z.string().trim().max(150).optional(),
});
export const orderListSchema = paginationSchema.extend({
  status: z.enum(['PENDING', 'CONFIRMED', 'PROCESSING', 'SHIPPED', 'DELIVERED', 'CANCELLED', 'RETURNED']).optional(),
  kind: z.enum(['RESELLER', 'CUSTOMER', 'STOCK_PURCHASE']).optional(),
  activeOnly: z.enum(['true', 'false']).transform((value) => value === 'true').optional(),
});
const providerCustomer = z.object({
  customer_name: z.string().trim().min(2),
  customer_address: z.string().trim().min(8),
});
const providerReseller = z.object({
  reseller_name: z.string().trim().min(1),
  reseller_phone: z.string().regex(bdPhone),
  reseller_address: z.string().trim(),
  reseller_logo: z.string().trim(),
});
const providerItem = z.object({
  product_code: z.number().int().positive(),
  quantity: z.number().int().positive(),
  price: z.number().positive(),
  variant_id: z.number().int().positive().optional(),
});
export const providerOrderSchema = z.object({
  orders: z.array(z.object({
    reseller_id: z.number().int().positive(),
    invoice_no: z.string().trim().min(1),
    customer_phone: z.string().regex(bdPhone),
    city_id: z.number().int().positive(),
    sub_city_id: z.number().int().positive(),
    shipping_cost: z.number().nonnegative(),
    regular_shipping_cost: z.number().nonnegative(),
    total: z.number().positive(),
    discount: z.number().nonnegative(),
    paid: z.number().nonnegative(),
    note: z.string(),
    is_exchanged: z.number().int().min(0).max(1),
    customer: providerCustomer,
    reseller: providerReseller,
    order_items: z.array(providerItem).min(1),
  })).min(1).max(50),
});
export type OrderListQuery = z.infer<typeof orderListSchema>;
