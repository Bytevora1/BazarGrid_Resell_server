import { z } from 'zod';
import { paginationSchema } from '../../lib/pagination.js';

const queryBoolean = z.preprocess(
  (value) => value === 'true' ? true : value === 'false' ? false : value,
  z.boolean(),
);

export const productListSchema = paginationSchema.extend({
  search: z.string().max(100).optional(),
  category: z.string().max(80).optional(),
  minPrice: z.coerce.number().int().nonnegative().optional(),
  maxPrice: z.coerce.number().int().nonnegative().optional(),
  inStock: queryBoolean.optional(),
  hasVideo: queryBoolean.optional(),
  ref: z.string().max(30).optional(),
});

export const productIdSchema = z.object({ id: z.string().min(1) });
export const slugSchema = z.object({ slug: z.string().min(1) });
export const referralSchema = z.object({ code: z.string().min(3).max(30) });
export const saveShopProductSchema = z.object({
  productId: z.string().min(1),
  sellingPricePaisa: z.number().int().positive(),
});
export const productOverrideSchema = z.object({
  basePricePaisa: z.number().int().nonnegative().optional(),
  retailPricePaisa: z.number().int().nonnegative().optional(),
  minPricePaisa: z.number().int().nonnegative().optional(),
  active: z.boolean().optional(),
}).refine((value) => Object.keys(value).length > 0);

export type ProductListQuery = z.infer<typeof productListSchema>;
