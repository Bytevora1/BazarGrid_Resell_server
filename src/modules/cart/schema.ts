import { z } from 'zod';
const cartItem = z.object({
  productId: z.string().min(1),
  quantity: z.number().int().min(1).max(100),
  variant: z.string().trim().max(100).optional(),
});
export const addCartItemSchema = cartItem;
export const quoteSchema = z.object({
  items: z.array(cartItem).min(1).max(50),
  referralCode: z.string().max(30).optional(),
});
